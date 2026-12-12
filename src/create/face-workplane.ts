import { Matrix4, Quaternion, Vector3 } from "three";
import type { Quaternion as Rotation, Vec3 } from "./design";
import type { PlacementStep, PlacementTarget } from "./workplane";

export type FaceWorkplane = {
  origin: Vec3;
  outward: Vec3;
  u: Vec3;
  v: Vec3;
  rotation: Rotation;
  halfSpanMm: number;
};

export function makeFaceWorkplane(origin: Vec3, outward: Vec3, referenceX: Vec3, referenceY: Vec3,
  spanMm: number): FaceWorkplane | undefined {
  if (![...origin, ...outward, ...referenceX, ...referenceY, spanMm].every(Number.isFinite)) return undefined;
  const normal = new Vector3(...outward);
  if (normal.lengthSq() < 1e-12) return undefined;
  normal.normalize();
  const tangent = new Vector3(...referenceX).normalize();
  if (Math.abs(tangent.dot(normal)) > 0.98) tangent.set(...referenceY).normalize();
  tangent.addScaledVector(normal, -tangent.dot(normal));
  if (tangent.lengthSq() < 1e-12) return undefined;
  tangent.normalize();
  const second = new Vector3().crossVectors(normal, tangent);
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent, second, normal)).toArray();
  return { origin, outward: normal.toArray(), u: tangent.toArray(), v: second.toArray(), rotation,
    halfSpanMm: Math.max(40, Math.min(200, Math.ceil(spanMm / 10) * 10)) };
}

export function intersectFaceWorkplane(frame: FaceWorkplane, origin: Vec3, direction: Vec3,
  step: PlacementStep): Extract<PlacementTarget, { kind: "face-workplane" }> | undefined {
  if (![...origin, ...direction].every(Number.isFinite)) return undefined;
  const center = new Vector3(...frame.origin);
  const normal = new Vector3(...frame.outward);
  const rayOrigin = new Vector3(...origin);
  const rayDirection = new Vector3(...direction);
  const cosine = rayDirection.dot(normal);
  if (Math.abs(cosine) < 1e-8) return undefined;
  const t = center.clone().sub(rayOrigin).dot(normal) / cosine;
  if (t < 0 || !Number.isFinite(t)) return undefined;
  const hit = rayOrigin.addScaledVector(rayDirection, t).sub(center);
  const u = new Vector3(...frame.u), v = new Vector3(...frame.v);
  const x = hit.dot(u), y = hit.dot(v);
  const bound = frame.halfSpanMm;
  if (![x, y].every(Number.isFinite) || Math.abs(x) > bound + 1e-8 || Math.abs(y) > bound + 1e-8) return undefined;
  const snap = (value: number) => step
    ? Math.max(-bound, Math.min(bound, Number((Math.round(value / step) * step).toFixed(6)))) : value;
  return { kind: "face-workplane", point: center.addScaledVector(u, snap(x)).addScaledVector(v, snap(y)).toArray(),
    outward: frame.outward, rotation: frame.rotation };
}
