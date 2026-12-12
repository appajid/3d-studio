import { Vector3 } from "three";
import { designMatrix } from "./affine";
import type { ObjectNode, Vec3 } from "./design";

export type PatternAxis = 0 | 1 | 2;
export type MeshPatternSettings = {
  kind: "lattice" | "perforation";
  axis: PatternAxis;
  pitchMm: number;
  openingMm: number;
  marginMm: number;
};
export type MeshPattern = {
  sourcePath: string;
  centerMm: Vec3;
  settings: MeshPatternSettings;
};

export const defaultMeshPattern: MeshPatternSettings = {
  kind: "lattice", axis: 2, pitchMm: 12, openingMm: 8, marginMm: 2,
};

export function meshPatternIssue(settings: MeshPatternSettings) {
  const { kind, axis, pitchMm, openingMm, marginMm } = settings;
  if ((kind !== "lattice" && kind !== "perforation") || (axis !== 0 && axis !== 1 && axis !== 2) ||
      ![pitchMm, openingMm, marginMm].every(value => Number.isFinite(value) && value >= 0.25 && value <= 500)) {
    return "Enter a valid pattern and dimensions from 0.25 to 500 mm.";
  }
  if (pitchMm - openingMm < 0.1) return "Leave at least 0.1 mm of material between openings.";
  return undefined;
}

export function isMeshPatternSettings(value: unknown): value is MeshPatternSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const fields = ["kind", "axis", "pitchMm", "openingMm", "marginMm"];
  return Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key)) &&
    !meshPatternIssue(value as MeshPatternSettings);
}

export function patternCuts(settings: MeshPatternSettings, size: Vec3) {
  const issue = meshPatternIssue(settings);
  if (issue) throw new Error(issue);
  const { pitchMm, openingMm, marginMm } = settings;
  const axes: PatternAxis[] = settings.kind === "lattice" ? [0, 1, 2] : [settings.axis];
  const count = size.map(length => Math.max(0, Math.floor((length - 2 * marginMm - openingMm + 0.00000001) / pitchMm) + 1));
  const grids = axes.map(axis => ({
    axis, across: ((axis + 1) % 3) as PatternAxis, along: ((axis + 2) % 3) as PatternAxis,
  }));
  const total = grids.reduce((sum, { across, along }) => sum + count[across] * count[along], 0);
  if (grids.some(({ across, along }) => !count[across] || !count[along])) {
    throw new Error("The opening and edge margin do not fit all selected directions.");
  }
  if (total > 256 || (settings.kind === "lattice" && count.some(value => value > 12))) {
    throw new Error("The pattern is too dense. Increase pitch or use a smaller solid.");
  }

  const cuts: { axis: PatternAxis; centerMm: Vec3 }[] = [];
  for (const { axis, across, along } of grids) {
    for (let i = 0; i < count[across]; i++) {
      for (let j = 0; j < count[along]; j++) {
        const centerMm: Vec3 = [0, 0, 0];
        centerMm[across] = (i - (count[across] - 1) / 2) * pitchMm;
        centerMm[along] = (j - (count[along] - 1) / 2) * pitchMm;
        cuts.push({ axis, centerMm });
      }
    }
  }
  return cuts;
}

export function patternedObject(object: ObjectNode, assetPath: string, dimensionsMm: Vec3, pattern: MeshPattern,
  sourceCenterMm: Vec3): ObjectNode {
  const source = object.source.kind === "mesh" ? object.source : undefined;
  const previousCenter = source?.meshPattern?.centerMm ?? [0, 0, 0];
  const translationMm = new Vector3(...pattern.centerMm).add(new Vector3(...sourceCenterMm))
    .sub(new Vector3(...previousCenter)).applyMatrix4(designMatrix(object.transform)).toArray();
  return {
    ...object,
    source: { kind: "mesh", assetPath, dimensionsMm, meshPattern: pattern,
      ...(source?.repairInputs ? { repairInputs: source.repairInputs } : {}),
      ...(source?.constructionInputs ? { constructionInputs: source.constructionInputs } : {}),
    },
    transform: { ...object.transform, translationMm },
  };
}
