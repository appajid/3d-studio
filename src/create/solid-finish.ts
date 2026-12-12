import { Matrix4 } from "three";
import type { Mat4 } from "manifold-3d";

export const finishEdges = ["all", "upper", "top", "bottom", "sides"] as const;
export const maxFinishSteps = 120;
export const priorFinishSteps = 12;
export const maxOutsideRound = 1000;
export const maxInsideFillet = 5;

export type SolidFinish = {
  frame: Mat4;
  edges: typeof finishEdges[number];
  style: "round" | "bevel";
  outsideMm: number;
  insideMm: number;
  steps: number;
};

export function validSolidFinish(value: unknown): value is SolidFinish {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as SolidFinish;
  const { frame, edges, style, outsideMm, insideMm, steps } = data;
  return Object.keys(data).every(key => ["frame", "edges", "style", "outsideMm", "insideMm", "steps"].includes(key)) &&
    Array.isArray(frame) && frame.length === 16 &&
    frame.every(entry => typeof entry === "number" && Number.isFinite(entry) && Math.abs(entry) <= 20000) &&
    frame[3] === 0 && frame[7] === 0 && frame[11] === 0 && frame[15] === 1 &&
    Math.abs(new Matrix4().fromArray(frame).determinant()) > 1e-12 &&
    finishEdges.includes(edges) && (style === "round" || style === "bevel") &&
    Number.isFinite(outsideMm) && outsideMm >= 0 && outsideMm <= maxOutsideRound &&
    Number.isFinite(insideMm) && insideMm >= 0 && insideMm <= maxInsideFillet &&
    Number.isInteger(steps) && steps >= 1 && steps <= maxFinishSteps;
}
