import { Quaternion, Vector3 } from "three";
import type { DesignBundle, ObjectNode, Transform, Vec3 } from "../create/design";
import { packingUnits, type PackingSettings } from "../create/packing";
import type { MeshData } from "../geometry/mesh";
import { checkFit, requirePlacement } from "./plate";

type Rect = { left: number; bottom: number; right: number; top: number };
type Part = { members: ObjectNode[]; bounds: Rect };
type Placement = { part: Part; rect: Rect; turned: boolean };
const tolerance = 1e-8;
const width = (box: Rect) => box.right - box.left;
const height = (box: Rect) => box.top - box.bottom;

function removeSpace(space: Rect[], used: Rect) {
  const remaining = space.flatMap(box => {
    if (used.left >= box.right - tolerance || used.right <= box.left + tolerance ||
        used.bottom >= box.top - tolerance || used.top <= box.bottom + tolerance) return [box];
    // The four maximal remainders can overlap. Containment pruning keeps only the useful candidates.
    return [
      { ...box, right: used.left }, { ...box, left: used.right },
      { ...box, top: used.bottom }, { ...box, bottom: used.top },
    ].filter(candidate => width(candidate) > tolerance && height(candidate) > tolerance);
  });
  return remaining.filter((a, i) => !remaining.some((b, j) => i !== j &&
    a.left >= b.left && a.right <= b.right && a.bottom >= b.bottom && a.top <= b.top &&
    (j < i || a.left > b.left || a.right < b.right || a.bottom > b.bottom || a.top < b.top)));
}

function pack(parts: Part[], free: Rect[], settings: PackingSettings): Placement[] | undefined {
  const placements: Placement[] = [];
  for (const part of parts) {
    const w = width(part.bounds), h = height(part.bounds);
    const orientations = [{ w, h, turned: false }];
    if (settings.quarterTurns && Math.abs(w - h) > tolerance) orientations.push({ w: h, h: w, turned: true });
    let best: (Placement & { short: number; long: number }) | undefined;
    for (const area of free) {
      for (const option of orientations) {
        const usedWidth = option.w + settings.spacingMm, usedHeight = option.h + settings.spacingMm;
        const x = width(area) - usedWidth, y = height(area) - usedHeight;
        if (x < -tolerance || y < -tolerance) continue;
        const short = Math.min(x, y), long = Math.max(x, y);
        if (!best || short < best.short - tolerance || (Math.abs(short - best.short) <= tolerance &&
          (long < best.long - tolerance || (Math.abs(long - best.long) <= tolerance &&
            (area.bottom < best.rect.bottom || (area.bottom === best.rect.bottom && area.left < best.rect.left)))))) {
          best = { part, turned: option.turned, short, long,
            rect: { left: area.left, bottom: area.bottom, right: area.left + usedWidth, top: area.bottom + usedHeight } };
        }
      }
    }
    if (!best) return undefined;
    placements.push(best);
    free = removeSpace(free, best.rect);
  }
  return placements;
}

export function packDesignParts(objects: ObjectNode[], bundles: DesignBundle[], selected: string[] | undefined,
  plate: Vec3, settings: PackingSettings, meshes: Record<string, MeshData>, diameter?: number) {
  if (![settings.spacingMm, settings.marginMm].every(value => Number.isFinite(value) && value >= 0) ||
      !plate.every(value => Number.isFinite(value) && value > 0) ||
      (diameter !== undefined && !(Number.isFinite(diameter) && diameter > 0))) {
    throw new Error("Enter valid spacing and plate dimensions.");
  }

  const { moving, fixed } = packingUnits(objects, bundles, selected);
  if (!moving.length) throw new Error("Choose at least one visible, unlocked solid or bundle to pack.");
  function bounds(object: ObjectNode): Rect {
    const mesh = object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined;
    const { min, max } = checkFit(object, plate, mesh);
    if (![...min, ...max].every(Number.isFinite)) throw new Error(`${object.name} has no usable footprint.`);
    return { left: min[0], bottom: min[1], right: max[0], top: max[1] };
  }
  const parts = moving.map(members => ({
    members,
    bounds: members.map(bounds).reduce((a, b) => ({
      left: Math.min(a.left, b.left), bottom: Math.min(a.bottom, b.bottom),
      right: Math.max(a.right, b.right), top: Math.max(a.top, b.top),
    })),
  }));

  const pad = settings.spacingMm / 2;
  // On a round plate, use the largest centered square inside the requested radial margin.
  const center = (diameter ?? 0) / 2;
  const halfSquare = (center - settings.marginMm) * Math.SQRT1_2;
  const safeBox = diameter === undefined
    ? { left: settings.marginMm, bottom: settings.marginMm, right: plate[0] - settings.marginMm, top: plate[1] - settings.marginMm }
    : { left: center - halfSquare, bottom: center - halfSquare, right: center + halfSquare, top: center + halfSquare };
  if (width(safeBox) <= 0 || height(safeBox) <= 0) throw new Error("The edge margin leaves no room on the build plate.");
  const padded = (box: Rect) => ({ left: box.left - pad, bottom: box.bottom - pad, right: box.right + pad, top: box.top + pad });
  const free = fixed.reduce((space, object) => removeSpace(space, padded(bounds(object))), [padded(safeBox)]);
  const area = (part: Part) => width(part.bounds) * height(part.bounds);
  const longSide = (part: Part) => Math.max(width(part.bounds), height(part.bounds));
  const byArea = [...parts].sort((a, b) => area(b) - area(a) || longSide(b) - longSide(a));
  const placements = pack(byArea, free, settings) ??
    pack([...parts].sort((a, b) => longSide(b) - longSide(a) || area(b) - area(a)), free, settings);
  if (!placements) throw new Error("No layout found with these settings. Try less spacing or fewer parts.");

  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  return placements.flatMap(({ part, rect, turned }) => {
    const cx = (part.bounds.left + part.bounds.right) / 2, cy = (part.bounds.bottom + part.bounds.top) / 2;
    const targetX = rect.left + pad + (turned ? height(part.bounds) : width(part.bounds)) / 2;
    const targetY = rect.bottom + pad + (turned ? width(part.bounds) : height(part.bounds)) / 2;
    return part.members.map(object => {
      const [x, y, z] = object.transform.translationMm;
      const translationMm: Vec3 = [targetX + (turned ? cy - y : x - cx), targetY + (turned ? x - cx : y - cy), z];
      requirePlacement(translationMm);
      const transform: Transform = { ...object.transform, translationMm,
        rotation: turned ? new Quaternion(...object.transform.rotation).premultiply(turn).normalize().toArray() : object.transform.rotation };
      return { id: object.id, transform };
    });
  });
}
