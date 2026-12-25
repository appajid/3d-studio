import type { ObjectNode, Vec3 } from "./design";
import { memberOnPlate } from "./groups";

/** `cuts` are the holes that a joined design takes out of this shape. */
export type ShowPiece = { id: string; name: string; object: ObjectNode; cuts: ObjectNode[] };
export type PieceBounds = { id: string; min: Vec3; max: Vec3 };
/** `parts` print separately. `shapes` are the building blocks of one printed piece. */
export type ShowKind = "parts" | "shapes";
export const maxShowPieces = 60;

function separateParts(objects: readonly ObjectNode[], path = ""): ObjectNode[] {
  return objects.flatMap(object => {
    if (object.hidden || object.role === "hole") return [];
    const id = path ? `${path}/${object.id}` : object.id;
    return object.group?.operation === "bundle"
      ? separateParts(object.group.members.map(member => memberOnPlate(object, member)), id) : [{ ...object, id }];
  });
}

/** Separate parts first. A design that prints as one piece is shown as the shapes it was joined from. */
export function showPieces(objects: readonly ObjectNode[]): { kind: ShowKind; pieces: ShowPiece[] } {
  const parts = separateParts(objects);
  const only = parts.length === 1 ? parts[0] : undefined;
  if (only?.group && !only.group.operation) {
    const members = only.group.members.filter(member => !member.hidden).map(member => memberOnPlate(only, member));
    const cuts = members.filter(member => member.role === "hole");
    const shapes = members.filter(member => member.role !== "hole");
    if (shapes.length > 1) return { kind: "shapes", pieces: named(shapes.map(object => ({ object, cuts }))) };
  }
  return { kind: "parts", pieces: named(parts.map(object => ({ object, cuts: [] }))) };
}

function named(pieces: { object: ObjectNode; cuts: ObjectNode[] }[]): ShowPiece[] {
  const total = new Map<string, number>(), used = new Map<string, number>();
  for (const { object } of pieces) total.set(object.name, (total.get(object.name) ?? 0) + 1);
  return pieces.map(piece => {
    const { name, id } = piece.object, count = (used.get(name) ?? 0) + 1;
    used.set(name, count);
    return { ...piece, id, name: total.get(name)! > 1 ? `${name} ${count}` : name };
  });
}

const center = ({ min, max }: Pick<PieceBounds, "min" | "max">) => min.map((value, axis) => (value + max[axis]) / 2) as Vec3;
const volume = ({ min, max }: PieceBounds) => max.reduce((product, value, axis) => product * Math.max(value - min[axis], 0.01), 1);

/** Lowest first, and the larger of two pieces that start at the same height, so each one has something to rest on. */
export function assemblyOrder(bounds: readonly PieceBounds[]): string[] {
  return [...bounds].sort((a, b) => {
    // Whole millimetres, so tiny differences do not decide the order.
    return Math.round(a.min[2]) - Math.round(b.min[2]) || volume(b) - volume(a);
  }).map(({ id }) => id);
}

export function joinBounds(bounds: readonly Pick<PieceBounds, "min" | "max">[]) {
  return { min: [0, 1, 2].map(axis => Math.min(...bounds.map(item => item.min[axis]))) as Vec3,
    max: [0, 1, 2].map(axis => Math.max(...bounds.map(item => item.max[axis]))) as Vec3 };
}

/** How far each piece moves when the design is fully spread apart. No two pieces overlap at the end. */
export function spreadOffsets(bounds: readonly PieceBounds[]): Map<string, Vec3> {
  const whole = joinBounds(bounds), middle = center(whole);
  const gap = Math.max(3, Math.max(...whole.max.map((value, axis) => value - whole.min[axis])) * 0.06);
  const byId = new Map(bounds.map(item => [item.id, item]));
  const placed: { min: Vec3; max: Vec3 }[] = [];
  const offsets = new Map<string, Vec3>();
  for (const id of assemblyOrder(bounds)) {
    const piece = byId.get(id)!, at = center(piece);
    const offset: Vec3 = [(at[0] - middle[0]) * 0.8, (at[1] - middle[1]) * 0.8, 0];
    const box = () => ({ min: piece.min.map((value, axis) => value + offset[axis]) as Vec3, max: piece.max.map((value, axis) => value + offset[axis]) as Vec3 });
    // Lift until clear. Each pass rises above at least one placed piece, so this ends.
    for (let pass = 0; pass <= placed.length; pass++) {
      const now = box();
      const blocking = placed.filter(other => [0, 1, 2].every(axis => now.min[axis] < other.max[axis] + gap && now.max[axis] > other.min[axis] - gap));
      if (!blocking.length) break;
      offset[2] += Math.max(...blocking.map(other => other.max[2])) + gap * 1.01 - now.min[2];
    }
    placed.push(box());
    offsets.set(id, offset);
  }
  return offsets;
}

export const realSize = (mm: Vec3) => mm.map(value => value >= 100 ? `${Number((value / 10).toFixed(1))} cm` : `${Number(value.toFixed(1))} mm`).join(" × ");
