import type { Primitive, Vec3 } from "./design";

export type RoundedPrimitive = { radiusMm: number; steps: number; basisMm: Vec3; chamfer?: true; sides?: number; phase?: number };
export const maxRoundSteps = 120;

export function isRoundedPrimitive(kind: Primitive, value: unknown): value is RoundedPrimitive {
  if (!value || typeof value !== "object") return false;
  const round = value as RoundedPrimitive;
  const { radiusMm, steps, basisMm, chamfer, sides, phase } = round;
  if (!Array.isArray(basisMm) || basisMm.length !== 3 ||
      !basisMm.every(value => Number.isFinite(value) && value >= 0.001 && value <= 20000) ||
      !Number.isFinite(radiusMm) || radiusMm < 0 || radiusMm > 1000 ||
      !Number.isInteger(steps) || steps < 1 || steps > maxRoundSteps ||
      (chamfer !== undefined && chamfer !== true) || Object.keys(round).some(key =>
        !["radiusMm", "steps", "basisMm", "chamfer", "sides", "phase"].includes(key))) return false;
  if (kind === "box") return sides === undefined && phase === undefined;
  return (kind === "cylinder" || kind === "prism") && Number.isInteger(sides) && sides! >= 3 && sides! <= 96 &&
    typeof phase === "number" && Number.isFinite(phase) && phase >= 0 && phase < 360;
}
