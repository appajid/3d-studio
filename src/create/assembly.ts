import { Quaternion, Vector3 } from "three";
import type { ObjectNode, Quaternion as Rotation, Vec3 } from "./design";

/** Where a part belongs in the finished product. Parts lie side by side on the bed, so this is kept apart from their position. */
export type AssemblyPlace = { id: string; piece: string; at: Vec3; rotation: Rotation; centerMm?: Vec3 };
export type Bounds = { min: Vec3; max: Vec3 };
const finite = (value: unknown, count: number) => Array.isArray(value) && value.length === count &&
  value.every(item => typeof item === "number" && Number.isFinite(item) && Math.abs(item) <= 10_000);
export function validAssemblyPlace(value: unknown): value is AssemblyPlace {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { id, piece, at, rotation, centerMm } = value as Record<string, unknown>;
  return typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) && typeof piece === "string" && piece.length > 0 && piece.length <= 60 &&
    finite(at, 3) && finite(rotation, 4) && Math.abs(Math.hypot(...rotation as Rotation) - 1) < 0.00001 && (centerMm === undefined || finite(centerMm, 3));
}

export const inAssembly = (object: ObjectNode, id: string, piece: string): ObjectNode => ({ ...object, assembly: { id, piece,
  at: object.transform.translationMm, rotation: object.transform.rotation, ...(object.group ? { centerMm: object.group.centerMm } : {}) } });

/** Puts the parts of each product together again. Everything else stays where it is. */
export function assembleObjects(objects: readonly ObjectNode[]): ObjectNode[] {
  const sets = new Map<string, Map<string, ObjectNode>>();
  for (const object of objects) {
    if (!object.assembly || object.hidden) continue;
    const set = sets.get(object.assembly.id) ?? new Map<string, ObjectNode>();
    // A copy made for an extra print is not a second part of the same product.
    if (!set.has(object.assembly.piece)) set.set(object.assembly.piece, object);
    sets.set(object.assembly.id, set);
  }
  const placed = new Map<string, Vec3>();
  for (const set of sets.values()) {
    if (set.size < 2) continue;
    const homes = [...set.values()].map(object => ({ object, home: home(object) }));
    // The product stands in the middle of where its parts lie now.
    const shift = [0, 1].map(axis => homes.reduce((sum, { object, home }) => sum + object.transform.translationMm[axis] - home[axis], 0) / homes.length);
    for (const { object, home } of homes) placed.set(object.id, [home[0] + shift[0], home[1] + shift[1], home[2]]);
  }
  return objects.flatMap(object => {
    const translationMm = placed.get(object.id);
    if (translationMm) return [{ ...object, transform: { ...object.transform, translationMm, rotation: object.assembly!.rotation } }];
    return object.assembly && (sets.get(object.assembly.id)?.size ?? 0) > 1 && !object.hidden ? [] : [object];
  });
}
function home({ assembly, group, transform }: ObjectNode): Vec3 {
  const { at, rotation, centerMm } = assembly!;
  if (!group || !centerMm) return at;
  // Editing a shape inside the part moves the middle of the part, not the part.
  const moved = new Vector3(...group.centerMm).sub(new Vector3(...centerMm)).multiply(new Vector3(...transform.scale)).applyQuaternion(new Quaternion(...rotation));
  return [at[0] + moved.x, at[1] + moved.y, at[2] + moved.z];
}

const gap = 6;
/** Lays parts side by side in rows for printing, each standing on the bed, around the middle of the plate. */
export function layOutParts(parts: readonly { object: ObjectNode; bounds: Bounds; flip: boolean }[], plate: Vec3): ObjectNode[] {
  const boxes = parts.map(({ bounds: { min, max } }) => [max[0] - min[0], max[1] - min[1]] as const);
  const wide = Math.max(plate[0] - 10, ...boxes.map(([width]) => width));
  const spots: { x: number; y: number }[] = [];
  let x = 0, y = 0, row = 0, far = 0;
  for (const [width, depth] of boxes) {
    if (x > 0 && x + width > wide) { x = 0; y += row + gap; row = 0; }
    spots.push({ x, y });
    x += width + gap; row = Math.max(row, depth); far = Math.max(far, x - gap);
  }
  const deep = y + row;
  return parts.map(({ object, bounds: { min, max }, flip }, index) => {
    const [px, py, pz] = object.transform.translationMm;
    const { x, y } = spots[index];
    // Turning a part over about its left-to-right line swaps front with back and top with bottom.
    const front = flip ? max[1] - py : py - min[1], under = flip ? max[2] - pz : pz - min[2];
    return { ...object, transform: { ...object.transform,
      translationMm: [plate[0] / 2 - far / 2 + x + px - min[0], plate[1] / 2 - deep / 2 + y + front, under] as Vec3,
      ...(flip ? { rotation: new Quaternion(1, 0, 0, 0).multiply(new Quaternion(...object.transform.rotation)).normalize().toArray() as Rotation } : {}) } };
  });
}
