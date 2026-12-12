import type { ObjectNode, Vec3 } from "./design";
import { memberOnPlate } from "./groups";
import type { FitReport } from "../prepare/plate";

export type ExplosionAxis = 0 | 1 | 2;
export type ExplosionBounds = { min: Vec3; max: Vec3 };
type PartBounds = Pick<FitReport, "id" | "min" | "max">;

export function explodedPartCount(objects: readonly ObjectNode[]): number {
  return objects.reduce((count, object) => count + (object.hidden || object.role === "hole" ? 0 :
    object.group ? explodedPartCount(object.group.members) : 1), 0);
}

export function explodedSources(objects: readonly ObjectNode[], path = ""): ObjectNode[] {
  return objects.flatMap(object => {
    if (object.hidden || object.role === "hole") return [];
    const id = path ? `${path}/${object.id}` : object.id;
    return object.group ? explodedSources(object.group.members.map(member => memberOnPlate(object, member)), id) :
      [path ? { ...object, id } : object];
  });
}

export function explosionLayout(bounds: readonly PartBounds[], axis: ExplosionAxis) {
  const min = [0, 1, 2].map(axis => Math.min(...bounds.map(part => part.min[axis]))) as Vec3;
  const max = [0, 1, 2].map(axis => Math.max(...bounds.map(part => part.max[axis]))) as Vec3;
  const gap = Math.max(3, Math.max(...max.map((value, axis) => value - min[axis])) * 0.08);
  const ordered = [...bounds].sort((a, b) => (a.min[axis] + a.max[axis]) - (b.min[axis] + b.max[axis]));
  const raw = new Map<string, number>();
  let end = -Infinity, offset = 0, left = Infinity;
  for (const part of ordered) {
    if (Number.isFinite(end)) offset = Math.max(offset, end - part.min[axis]) + gap;
    raw.set(part.id, offset);
    left = Math.min(left, part.min[axis] + offset);
    end = part.max[axis] + offset;
  }
  const shift = (min[axis] + max[axis] - left - end) / 2;
  const frame: ExplosionBounds = { min: [...min], max: [...max] };
  frame.min[axis] = Math.min(left + shift, min[axis]);
  frame.max[axis] = Math.max(end + shift, max[axis]);
  return { offsets: new Map([...raw].map(([id, offset]) => [id, offset + shift])), frame };
}

export function explodeObjects(assembled: ObjectNode[], parts: ObjectNode[], offsets: ReadonlyMap<string, number>,
  axis: ExplosionAxis, spread: number) {
  if (spread <= 0) return assembled;
  const fraction = Math.min(spread / 100, 1);
  return parts.map(object => {
    const translationMm: Vec3 = [...object.transform.translationMm];
    translationMm[axis] += (offsets.get(object.id) ?? 0) * fraction;
    return { ...object, transform: { ...object.transform, translationMm } };
  });
}
