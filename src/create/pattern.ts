import { Matrix4, Quaternion } from "three";
import { decomposeDesignMatrix, designMatrix } from "./affine";
import { maxTranslationMm, type ObjectNode, type Vec3 } from "./design";
import { moveObjectBy } from "./precision";

export type MirrorAxis = "X" | "Y" | "Z";
export type PatternAxis = "X" | "Y";
export const maxPatternInstances = 50;

export function mirrorObject(object: ObjectNode, axis: MirrorAxis): ObjectNode {
  const { mirroredX, ...transform } = object.transform;
  const world = new Matrix4().makeScale(axis === "X" ? -1 : 1, axis === "Y" ? -1 : 1, axis === "Z" ? -1 : 1);
  if (transform.shear) {
    world.multiply(designMatrix(object.transform)).setPosition(...transform.translationMm);
    return { ...object, transform: decomposeDesignMatrix(world) };
  }
  const local = new Matrix4().makeScale(-1, 1, 1);
  // A reflection is stored as a proper rotation followed by a local X reflection.
  const basis = world.multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion(...transform.rotation))).multiply(local);
  const rotation = new Quaternion().setFromRotationMatrix(basis).normalize().toArray();
  return { ...object, transform: { ...transform, rotation, ...(mirroredX ? {} : { mirroredX: true as const }) } };
}

export function linearPattern(object: ObjectNode, axis: PatternAxis, count: number, spacing: number,
  availableCopies: number, nextId: () => string): ObjectNode[] {
  if (!Number.isInteger(count) || count < 2 || count > maxPatternInstances) {
    throw new Error(`Enter 2 to ${maxPatternInstances} objects, including the original.`);
  }
  if (count - 1 > availableCopies) throw new Error("This pattern would exceed the project’s object limit.");
  if (!Number.isFinite(spacing) || Math.abs(spacing) < 0.001 || Math.abs(spacing) > maxTranslationMm) {
    throw new Error("Enter a nonzero center-to-center spacing within the supported range.");
  }
  return Array.from({ length: count - 1 }, (_, index) => {
    const distance = spacing * (index + 1);
    const offset: Vec3 = axis === "X" ? [distance, 0, 0] : [0, distance, 0];
    const copy = moveObjectBy(object, offset);
    return { ...copy, id: nextId(), name: `${object.name.slice(0, 67).trimEnd()} pattern ${index + 2}` };
  });
}
