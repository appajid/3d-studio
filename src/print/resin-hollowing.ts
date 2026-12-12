import type { Source, Vec3 } from "../create/design";

export const hollowWall = { min: 1, max: 10, initial: 1.6 };
export const drainDiameter = { min: 1.5, max: 20, initial: 3 };
export const drainDepth = { min: 1, max: 30, initial: 5 };
export const maxResinDrains = 24;

export type DrainOpening = { point: Vec3; inward: Vec3; diameterMm: number; depthMm: number };
export type ResinDrain = DrainOpening & { part: number };
export type ResinHollowing = { wallMm: number; drains: ResinDrain[] };

export type PlacedDrain = Pick<DrainOpening, "point" | "diameterMm" | "depthMm"> & {
  id: string; objectId: string; sourceKey: string; outward: Vec3;
};
export type HollowDraft = { active: boolean; wallMm: number; drains: PlacedDrain[] };
export const defaultHollowDraft: HollowDraft = { active: false, wallMm: hollowWall.initial, drains: [] };

export function resinSourceKey(source: Source): string {
  if (source.kind === "mesh") return source.assetPath;
  if (source.kind === "primitive") return [source.primitive, source.parameters.widthMm,
    source.parameters.depthMm, source.parameters.heightMm, ...(source.edgeTreatment ? [
      source.parameters.borePercent ?? "", source.edgeTreatment.mode, source.edgeTreatment.sizeMm, source.edgeTreatment.axis ?? "",
      source.edgeTreatment.edges.join(","),
    ] : [])].join("/");
  let parameters;
  switch (source.kind) {
    case "extrusion": parameters = source.sketch; break;
    case "part": parameters = source.part; break;
    case "revolve": parameters = source.revolve; break;
    case "sweep": parameters = source.sweep; break;
    case "loft": parameters = source.loft; break;
  }
  let hash = 14695981039346656037n;
  for (const char of JSON.stringify(parameters)) hash = BigInt.asUintN(64, (hash ^ BigInt(char.charCodeAt(0))) * 1099511628211n);
  return `${source.kind}/${hash.toString(16)}`;
}

const validNumber = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
const vector = (v: unknown, bound: number): v is Vec3 => Array.isArray(v) && v.length === 3 &&
  [v[0], v[1], v[2]].every(n => validNumber(n, -bound, bound));
const unitVector = (v: unknown): v is Vec3 => vector(v, 1.001) && Math.abs(Math.hypot(...v) - 1) <= 0.001;

export function validHollowDraft(value: unknown, objectIds: ReadonlySet<string>, localLimit: number) {
  if (!value || typeof value !== "object") return false;
  const draft = value as HollowDraft;
  if (typeof draft.active !== "boolean" || !validNumber(draft.wallMm, hollowWall.min, hollowWall.max) ||
      !Array.isArray(draft.drains) || draft.drains.length > maxResinDrains) return false;
  const ids = new Set<string>();
  for (const hole of draft.drains) {
    if (!hole || typeof hole.id !== "string" || !/^[0-9a-f-]{36}$/i.test(hole.id) || ids.has(hole.id) ||
        !objectIds.has(hole.objectId) || typeof hole.sourceKey !== "string" || !hole.sourceKey.length || hole.sourceKey.length > 180 ||
        !vector(hole.point, localLimit) || !unitVector(hole.outward) ||
        !validNumber(hole.diameterMm, drainDiameter.min, drainDiameter.max) ||
        !validNumber(hole.depthMm, drainDepth.min, drainDepth.max)) return false;
    ids.add(hole.id);
  }
  return true;
}

export function validateResinHollowing(value: unknown, count: number): ResinHollowing | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") throw new Error("Choose valid resin hollowing settings.");
  const { wallMm, drains } = value as ResinHollowing;
  if (!validNumber(wallMm, hollowWall.min, hollowWall.max) || !Array.isArray(drains) || drains.length > maxResinDrains) {
    throw new Error("Choose a supported resin wall thickness and number of drain holes.");
  }
  for (const drain of drains) {
    if (!drain || !Number.isInteger(drain.part) || drain.part < 0 || drain.part >= count ||
        !vector(drain.point, 1000) || !unitVector(drain.inward) ||
        !validNumber(drain.diameterMm, drainDiameter.min, drainDiameter.max) ||
        !validNumber(drain.depthMm, Math.max(drainDepth.min, wallMm + 0.25), drainDepth.max)) {
      throw new Error("Choose valid drain holes on this plate. Each hole must extend past the resin wall.");
    }
  }
  return { wallMm, drains };
}
