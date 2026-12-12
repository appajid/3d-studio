import type { ObjectNode } from "./design";

// Nominal densities in grams per cubic centimetre.
export const inspectionMaterials = {
  pla: { label: "PLA", density: 1.24, color: "#467ba3" },
  petg: { label: "PETG", density: 1.27, color: "#3a8a78" },
  aluminum6061: { label: "6061 aluminum", density: 2.7, color: "#a6b1bc" },
  stainless304: { label: "304 stainless steel", density: 7.9, color: "#828993" },
} as const;

export type DesignMaterial = keyof typeof inspectionMaterials;

export function isDesignMaterial(value: unknown): value is DesignMaterial {
  return typeof value === "string" && Object.hasOwn(inspectionMaterials, value);
}

export function applyDesignMaterial(object: ObjectNode, material: DesignMaterial): ObjectNode {
  if (object.role === "hole" || object.hidden || object.locked) return object;
  const color = inspectionMaterials[material].color;
  if (object.designMaterial === material && object.color === color && !object.colorMode) return object;
  const { colorMode: _, ...solid } = object;
  return { ...solid, designMaterial: material, color };
}

export function solidMassGrams(volumeMm3: number | undefined, densityGcm3: number): number | undefined {
  if (volumeMm3 === undefined || !Number.isFinite(volumeMm3) || volumeMm3 <= 0 ||
      !Number.isFinite(densityGcm3) || densityGcm3 <= 0) return undefined;
  const mass = (volumeMm3 / 1000) * densityGcm3;
  return Number.isFinite(mass) && mass > 0 ? mass : undefined;
}
