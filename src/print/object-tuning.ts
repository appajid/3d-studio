export type ObjectTuning = {
  walls?: number;
  infill?: number;
  band?: { from: number; to: number; infill: number };
};
export type ObjectTuningById = Record<string, ObjectTuning>;
export const printObjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input);
}
function within(value: unknown, min: number, max: number, integer = false): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isInteger(value));
}
export function validateObjectTuning(input: unknown): asserts input is ObjectTuningById {
  if (!record(input) || Object.keys(input).length > 500) throw new Error("Choose valid per-object slicing settings.");
  for (const [id, value] of Object.entries(input)) {
    if (!printObjectId.test(id) || !record(value) || Object.keys(value).some(key => !["walls", "infill", "band"].includes(key)) ||
        (value.walls !== undefined && !within(value.walls, 2, 6, true)) ||
        (value.infill !== undefined && !within(value.infill, 5, 50, true))) {
      throw new Error("Use 2–6 walls and 5–50% infill for an object override.");
    }
    const band = value.band;
    if (band !== undefined && (!record(band) || Object.keys(band).length !== 3 ||
        !within(band.from, 0, 499) || !within(band.to, 1, 500) ||
        band.to - band.from < 1 || !within(band.infill, 5, 50, true))) {
      throw new Error("A height-range modifier needs at least 1 mm of height and 5–50% infill.");
    }
  }
}
