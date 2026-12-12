import type { ObjectNode, Vec3 } from "./design";

export type SculptSample = { point: Vec3; outward: Vec3 };
export type SculptBrush = { mode: "raise" | "lower"; radiusMm: number; strength: number };
export const sculptSampleLimit = 128;
export const sculptRadiusRange = { min: 1, max: 100 };
export const sculptStrengthRange = { min: 1, max: 100 };

export function sculptedObject(original: ObjectNode, assetPath: string, dimensionsMm: Vec3, translationMm: Vec3): ObjectNode {
  const source = original.source.kind === "mesh" ? original.source : undefined;
  return {
    ...original,
    source: { kind: "mesh", assetPath, dimensionsMm,
      ...(source?.repairInputs ? { repairInputs: source.repairInputs } : {}),
      ...(source?.constructionInputs ? { constructionInputs: source.constructionInputs } : {}),
    },
    transform: { ...original.transform, translationMm },
  };
}
