import { localDimensions, type ObjectNode, type Vec3 } from "./design";

export type BeamAxis = 0 | 1 | 2;
export type CantileverSection = { spanMm: number; widthMm: number; depthMm: number };
export type CantileverLoad = { forceN: number; modulusMPa: number; yieldMPa?: number };

export function rectangularBeamDimensions(object: ObjectNode): Vec3 | undefined {
  const { source, transform } = object;
  if (object.hidden || object.role === "hole" || object.group || source.kind !== "primitive" ||
      source.primitive !== "box" || source.rounding || source.edgeTreatment || transform.shear?.some(Boolean)) return;
  const dimensions = localDimensions(object).map((value, axis) => value * transform.scale[axis]) as Vec3;
  if (dimensions.every(value => Number.isFinite(value) && value > 0)) return dimensions;
}

export function cantileverSection(dimensions: Vec3, spanAxis: BeamAxis, loadAxis: BeamAxis): CantileverSection {
  return { spanMm: dimensions[spanAxis], widthMm: dimensions[3 - spanAxis - loadAxis], depthMm: dimensions[loadAxis] };
}

export function analyzeCantilever(section: CantileverSection, load: CantileverLoad) {
  const { spanMm, widthMm, depthMm } = section;
  const { forceN, modulusMPa, yieldMPa } = load;
  if (![spanMm, widthMm, depthMm, forceN, modulusMPa, yieldMPa ?? 1].every(value => Number.isFinite(value) && value > 0)) return;

  // N and mm give stress directly in N/mm² (MPa).
  const inertiaMm4 = widthMm * depthMm ** 3 / 12;
  const fixedMomentNmm = forceN * spanMm;
  const bendingMPa = fixedMomentNmm * (depthMm / 2) / inertiaMm4;
  const shearMPa = 1.5 * forceN / (widthMm * depthMm);
  const tipDeflectionMm = forceN * spanMm ** 3 / (3 * modulusMPa * inertiaMm4);
  const bendingYieldRatio = yieldMPa === undefined ? undefined : yieldMPa / bendingMPa;
  if ([inertiaMm4, fixedMomentNmm, bendingMPa, shearMPa, tipDeflectionMm, bendingYieldRatio ?? 1]
    .some(value => !Number.isFinite(value) || value <= 0)) return;
  return { inertiaMm4, fixedMomentNmm, bendingMPa, shearMPa, tipDeflectionMm, bendingYieldRatio };
}
