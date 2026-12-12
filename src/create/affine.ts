import { Matrix4, Quaternion, Vector3 } from "three";
import type { Transform, Vec3 } from "./design";

export const maxShear = 100;

export function shearMatrix([xy, xz, yz]: Vec3) {
  return new Matrix4().set(1, xy, xz, 0, 0, 1, yz, 0, 0, 0, 1, 0, 0, 0, 0, 1);
}

export function designMatrix({ translationMm, rotation, scale, mirroredX, shear }: Transform) {
  const matrix = new Matrix4().compose(new Vector3(...translationMm), new Quaternion(...rotation), new Vector3(...scale));
  if (shear) matrix.multiply(shearMatrix(shear));
  if (mirroredX) matrix.multiply(new Matrix4().makeScale(-1, 1, 1));
  return matrix;
}

export function decomposeDesignMatrix(matrix: Matrix4): Transform {
  const a = new Vector3().setFromMatrixColumn(matrix, 0);
  const b = new Vector3().setFromMatrixColumn(matrix, 1);
  const c = new Vector3().setFromMatrixColumn(matrix, 2);
  const mirroredX = matrix.determinant() < 0;
  const x = a.clone().normalize().multiplyScalar(mirroredX ? -1 : 1);
  const y = b.clone().addScaledVector(x, -x.dot(b)).normalize();
  const z = x.clone().cross(y);
  const scale: Vec3 = [a.length(), y.dot(b), z.dot(c)];
  if (scale.some(value => !Number.isFinite(value) || value <= 1e-10)) throw new Error("This transform collapses an axis.");
  const shear: Vec3 = [x.dot(b) / scale[0], x.dot(c) / scale[0], y.dot(c) / scale[1]];
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)).normalize().toArray();
  return { translationMm: new Vector3().setFromMatrixPosition(matrix).toArray(), rotation, scale,
    ...(mirroredX ? { mirroredX: true } : {}),
    ...(shear.some(value => Math.abs(value) > 1e-10) ? { shear } : {}) };
}
