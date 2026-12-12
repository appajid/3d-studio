import { Quaternion } from "three";
import { reidentifyDesignObject, localDimensions, maxTranslationMm, type ObjectNode, type Transform, type Vec3 } from "./design";
import type { FitReport } from "../prepare/plate";

const minScale = 0.001;
const maxScale = 100;

export function dimensionRange(object: ObjectNode, axis: number, proportional: boolean) {
  const scale = object.transform.scale;
  const sourceLength = localDimensions(object)[axis];
  const current = sourceLength * scale[axis];
  return {
    min: proportional ? current * (minScale / Math.min(...scale)) : sourceLength * minScale,
    max: proportional ? current * (maxScale / Math.max(...scale)) : sourceLength * maxScale,
  };
}

export function resizeObject(object: ObjectNode, axis: number, millimetres: number, proportional: boolean): ObjectNode {
  const { min, max } = dimensionRange(object, axis, proportional);
  if (!Number.isFinite(millimetres) || millimetres < min || millimetres > max) {
    throw new Error("Enter a size within the supported range.");
  }
  const sourceLength = localDimensions(object)[axis];
  const initial = object.transform.scale;
  const next = millimetres / sourceLength;
  const scale: Vec3 = [...initial];
  const factor = next / initial[axis];
  for (let index = 0; index < 3; index++) {
    if (proportional || index === axis) {
      const value = index === axis ? next : initial[index] * factor;
      // Keep floating-point values at the exact limit accepted by the project format.
      scale[index] = Math.max(minScale, Math.min(maxScale, value));
    }
  }
  return { ...object, transform: { ...object.transform, scale } };
}

export function moveObjectBy(object: ObjectNode, offset: Vec3): ObjectNode {
  const translationMm: Vec3 = [
    object.transform.translationMm[0] + offset[0],
    object.transform.translationMm[1] + offset[1],
    object.transform.translationMm[2] + offset[2],
  ];
  if (translationMm.some(value => !Number.isFinite(value) || Math.abs(value) > maxTranslationMm)) {
    throw new Error("That move takes the object outside the supported coordinate range.");
  }
  return { ...object, transform: { ...object.transform, translationMm } };
}

export function pasteDesignObjects(objects: readonly ObjectNode[], plateId: string, offset: Vec3,
  nextId: () => string): ObjectNode[] {
  return objects.map(object => {
    const copy = structuredClone(moveObjectBy(object, offset));
    // Only the root receives the offset. Descendants keep their group-relative transforms.
    reidentifyDesignObject(copy, plateId, nextId);
    return copy;
  });
}

export function repeatedDuplicateTransform(reference: Transform, current: Transform): Transform | undefined {
  const offset = current.translationMm.map((value, axis) => value - reference.translationMm[axis]);
  const factors = current.scale.map((value, axis) => value / reference.scale[axis]);
  const rotation = new Quaternion(...current.rotation);
  const delta = rotation.clone().multiply(new Quaternion(...reference.rotation).invert()).normalize();
  if (offset.every(value => Math.abs(value) < 1e-8) && factors.every(value => Math.abs(value - 1) < 1e-8) &&
      Math.hypot(delta.x, delta.y, delta.z) < 1e-8) return undefined;
  const translationMm = current.translationMm.map((value, axis) => value + offset[axis]) as Vec3;
  const scale = current.scale.map((value, axis) => value * factors[axis]) as Vec3;
  if (translationMm.some(value => !Number.isFinite(value) || Math.abs(value) > maxTranslationMm)) {
    throw new Error("Repeating this move would exceed the supported coordinate range.");
  }
  if (scale.some(value => !Number.isFinite(value) || value < minScale - 1e-10 || value > maxScale + 1e-10)) {
    throw new Error("Repeating this resize would exceed the supported scale range.");
  }
  const fittedScale = scale.map(value => Math.max(minScale, Math.min(maxScale, value))) as Vec3;
  return { ...current, translationMm, scale: fittedScale, rotation: delta.multiply(rotation).normalize().toArray() };
}

export function duplicateObject(object: ObjectNode, id: string, plate: Vec3, fits: FitReport[]): ObjectNode {
  const original = fits.find(report => report.id === object.id);
  if (!original || original.outside.some(Boolean)) {
    throw new Error("Move the original inside the build space before duplicating it.");
  }
  const gap = 5;
  const candidates: Vec3[] = [
    [original.size[0] + gap, 0, 0], [0, original.size[1] + gap, 0],
    [-original.size[0] - gap, 0, 0], [0, -original.size[1] - gap, 0],
  ];
  const offset = candidates.find(shift =>
    original.min.every((value, axis) => value + shift[axis] >= -0.005 && original.max[axis] + shift[axis] <= plate[axis] + 0.005) &&
    fits.every(other => shift.some((step, axis) =>
      original.max[axis] + step <= other.min[axis] || original.min[axis] + step >= other.max[axis])));
  if (!offset) throw new Error("No room beside this object. Move nearby objects or choose a larger build space.");
  const copy = moveObjectBy(object, offset);
  return { ...copy, id, name: `${object.name.slice(0, 75).trimEnd()} copy` };
}
