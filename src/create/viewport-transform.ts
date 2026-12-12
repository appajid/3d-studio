import { assetPatternSize, assetPatternSizeDirection, resizeAssetPattern, sweepAssetPattern, transformAssetPattern, type AssetPattern } from "./asset-pattern";
import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { localDimensions, maxTranslationMm, type Edit, type ObjectNode, type Transform, type Vec3 } from "./design";

export const transformLabels = { translate: "Move", scale: "Resize", rotate: "Rotate" } as const;
export type TransformTool = keyof typeof transformLabels;
export type ViewportTool = TransformTool | "pattern-size" | "pattern-sweep";

export function viewportTransform(object: ObjectNode, candidate: Transform, tool: TransformTool): ObjectNode {
  const original = object.transform;
  const next = { ...original };
  if (tool === "translate") {
    if (!candidate.translationMm.every(Number.isFinite)) return object;
    next.translationMm = candidate.translationMm.map(value =>
      MathUtils.clamp(value, -maxTranslationMm, maxTranslationMm)) as Vec3;
    if (next.translationMm.every((value, axis) => Math.abs(value - original.translationMm[axis]) < 1e-6)) return object;
  } else if (tool === "scale") {
    if (!candidate.scale.every(Number.isFinite)) return object;
    const scales = object.group
      ? original.scale.map(() => candidate.scale.reduce((best, value) =>
          Math.abs(value - original.scale[0]) > Math.abs(best - original.scale[0]) ? value : best, original.scale[0]))
      : candidate.scale;
    next.scale = scales.map(value => MathUtils.clamp(value, 0.001, 100)) as Vec3;
    if (next.scale.every((value, axis) => Math.abs(value - original.scale[axis]) < 1e-6)) return object;
  } else {
    if (!candidate.rotation.every(Number.isFinite) || Math.hypot(...candidate.rotation) < 1e-9) return object;
    const rotation = new Quaternion(...candidate.rotation).normalize();
    const previous = new Quaternion(...original.rotation);
    if (rotation.dot(previous) < 0) rotation.set(-rotation.x, -rotation.y, -rotation.z, -rotation.w);
    next.rotation = rotation.toArray();
    if (next.rotation.every((value, axis) => Math.abs(value - original.rotation[axis]) < 1e-8)) return object;
  }
  return { ...object, transform: next };
}

export function transformReadout(object: ObjectNode, tool: TransformTool): { label: string; values: Vec3; unit: string } {
  if (tool === "translate") return { label: "Position", values: object.transform.translationMm, unit: "mm" };
  if (tool === "scale") return { label: "Size",
    values: localDimensions(object).map((length, axis) => length * object.transform.scale[axis]) as Vec3, unit: "mm" };
  return { label: "Rotation", values: rotationDegrees(object.transform), unit: "°" };
}

function rotationDegrees(transform: Transform): Vec3 {
  const rotation = new Euler().setFromQuaternion(new Quaternion(...transform.rotation), "XYZ");
  return [rotation.x, rotation.y, rotation.z].map(MathUtils.radToDeg) as Vec3;
}

export type TransformReadout = { label: string; values: [number] | Vec3; unit: string };

export function groupViewportTransform(originals: readonly ObjectNode[], pivot: Vec3, candidate: Transform, tool: TransformTool) {
  const neutral: Transform = { translationMm: pivot, scale: [1, 1, 1], rotation: [0, 0, 0, 1] };
  const unchanged = { objects: originals, transform: neutral };
  if (!candidate.translationMm.every(Number.isFinite) || !candidate.scale.every(Number.isFinite) ||
      !candidate.rotation.every(Number.isFinite)) return unchanged;
  const translated: Vec3 = [...pivot];
  let factor = 1;
  const rotation = new Quaternion();
  if (tool === "translate") {
    for (let axis = 0; axis < 3; axis++) {
      const coordinates = originals.map(object => object.transform.translationMm[axis]);
      const offset = MathUtils.clamp(candidate.translationMm[axis] - pivot[axis],
        -maxTranslationMm - Math.min(...coordinates), maxTranslationMm - Math.max(...coordinates));
      translated[axis] += offset;
    }
  } else if (tool === "scale") {
    const scales = originals.flatMap(object => object.transform.scale);
    const proposed = candidate.scale.reduce((best, value) => Math.abs(value - 1) > Math.abs(best - 1) ? value : best, 1);
    let upper = 100 / Math.max(...scales);
    for (const object of originals) {
      object.transform.translationMm.forEach((coordinate, axis) => {
        const distance = coordinate - pivot[axis];
        if (distance) upper = Math.min(upper, (Math.sign(distance) * maxTranslationMm - pivot[axis]) / distance);
      });
    }
    factor = MathUtils.clamp(proposed, 0.001 / Math.min(...scales), upper);
  } else {
    if (Math.hypot(...candidate.rotation) < 1e-9) return unchanged;
    rotation.set(...candidate.rotation).normalize();
  }
  if (translated.every((value, axis) => Math.abs(value - pivot[axis]) < 1e-6) &&
      Math.abs(factor - 1) < 1e-6 && Math.hypot(rotation.x, rotation.y, rotation.z) < 1e-8) return unchanged;

  const origin = new Vector3(...pivot);
  const destination = new Vector3(...translated);
  const objects = originals.map(object => {
    const transform = object.transform;
    const position = new Vector3(...transform.translationMm).sub(origin).multiplyScalar(factor)
      .applyQuaternion(rotation).add(destination).toArray();
    return { ...object, transform: {
      ...transform,
      translationMm: position,
      scale: transform.scale.map(value => MathUtils.clamp(value * factor, 0.001, 100)) as Vec3,
      rotation: tool === "rotate" ? rotation.clone().multiply(new Quaternion(...transform.rotation)).normalize().toArray() : transform.rotation,
    } };
  });
  if (objects.some(object => object.transform.translationMm.some(value => Math.abs(value) > maxTranslationMm))) {
    return unchanged;
  }
  return { objects, transform: {
    translationMm: translated, scale: [factor, factor, factor] as Vec3, rotation: rotation.toArray(),
  } };
}

export function groupTransformReadout(transform: Transform, size: Vec3, tool: TransformTool): TransformReadout {
  if (tool === "translate") return { label: "Selection center", values: transform.translationMm, unit: "mm" };
  if (tool === "scale") return { label: "Uniform size", values: size.map(value => value * transform.scale[0]) as Vec3, unit: "mm" };
  return { label: "Rotation change", values: rotationDegrees(transform), unit: "°" };
}

export type AssetPatternCanvasEdit = Extract<Edit, { op: "transform-asset-pattern" | "resize-asset-pattern" | "sweep-asset-pattern" }>;

export type ViewportTransformDraft = {
  objects: readonly ObjectNode[]; transform: Transform; patternEdit?: AssetPatternCanvasEdit;
};

export function assetPatternViewportTransform(pattern: AssetPattern, originals: readonly ObjectNode[], base: Transform,
  candidate: Transform, tool: "translate" | "rotate"): ViewportTransformDraft {
  const unchanged = { objects: originals, transform: base };
  const anchorId = pattern.memberIds[0];
  if (tool === "translate") {
    const moved = groupViewportTransform(originals, base.translationMm, candidate, tool);
    if (moved.objects === originals) return unchanged;
    const moveMm = new Vector3(...moved.transform.translationMm).sub(new Vector3(...base.translationMm)).toArray();
    return { ...moved, patternEdit: { op: "transform-asset-pattern", anchorId, moveMm, turnDeg: 0 } };
  }
  const turnDeg = viewportTurnAboutZ(candidate.rotation);
  if (!Number.isFinite(turnDeg) || Math.abs(turnDeg) < 1e-6) return unchanged;
  const moveMm: Vec3 = [0, 0, 0];
  try {
    const result = transformAssetPattern(pattern, originals, moveMm, turnDeg);
    return { objects: result.members, transform: { ...base,
      rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(turnDeg)).toArray(),
    }, patternEdit: { op: "transform-asset-pattern", anchorId, moveMm, turnDeg } };
  } catch {
    return unchanged;
  }
}

export function assetPatternSizeHandle(pattern: AssetPattern, anchor: ObjectNode): Transform {
  const { settings } = pattern;
  const direction = new Vector3(...assetPatternSizeDirection(pattern));
  const position = new Vector3(...anchor.transform.translationMm);
  if (settings.kind === "linear") position.addScaledVector(direction, (settings.count - 1) * assetPatternSize(settings));
  return { translationMm: position.toArray(), scale: [1, 1, 1],
    rotation: new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), direction).toArray() };
}

export function assetPatternViewportSize(pattern: AssetPattern, originals: readonly ObjectNode[], base: Transform,
  candidate: Transform): ViewportTransformDraft {
  const unchanged = { objects: originals, transform: base };
  const direction = new Vector3(...assetPatternSizeDirection(pattern));
  const stepCount = pattern.settings.kind === "linear" ? pattern.settings.count - 1 : 1;
  const delta = new Vector3(...candidate.translationMm).sub(new Vector3(...base.translationMm)).dot(direction);
  if (!Number.isFinite(delta)) return unchanged;
  const sizeMm = MathUtils.clamp(assetPatternSize(pattern.settings) + delta / stepCount, 0.001, maxTranslationMm);
  try {
    const result = resizeAssetPattern(pattern, originals, sizeMm);
    if (result.members === originals) return unchanged;
    return { objects: result.members, transform: assetPatternSizeHandle(result.pattern, result.members[0]),
      patternEdit: { op: "resize-asset-pattern", anchorId: pattern.memberIds[0], sizeMm } };
  } catch {
    return unchanged;
  }
}

export function viewportTurnAboutZ(rotation: Transform["rotation"]) {
  const radians = 2 * Math.atan2(rotation[2], rotation[3]);
  return MathUtils.radToDeg(Math.atan2(Math.sin(radians), Math.cos(radians)));
}

export function assetPatternViewportSweep(pattern: AssetPattern, originals: readonly ObjectNode[], base: Transform,
  turnDeg: number): ViewportTransformDraft {
  const unchanged = { objects: originals, transform: base };
  const { settings } = pattern;
  if (settings.kind !== "circular" || !Number.isFinite(turnDeg)) return unchanged;
  const direction = Math.sign(settings.sweep);
  const sweepDeg = direction * MathUtils.clamp(Math.abs(settings.sweep) + turnDeg * direction, 0.001, 360);
  try {
    const result = sweepAssetPattern(pattern, originals, sweepDeg);
    if (result.members === originals) return unchanged;
    return { objects: result.members, transform: { ...base,
      rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(sweepDeg - settings.sweep)).toArray(),
    }, patternEdit: { op: "sweep-asset-pattern", anchorId: pattern.memberIds[0], sweepDeg } };
  } catch {
    return unchanged;
  }
}
