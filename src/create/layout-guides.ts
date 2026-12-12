import { Vector3 } from "three";
import { designMatrix } from "./affine";
import type { ObjectNode, Vec3 } from "./design";
import type { FaceWorkplane } from "./face-workplane";
import type { Point2 } from "./sketch";

export type LayoutGuide = { kind: "point"; point: Vec3 } | { kind: "line"; point: Vec3; along: Vec3 };
export type FaceGuide = { kind: "point"; point: Point2 } | { kind: "line"; point: Point2; along: Point2 };
export const maxLayoutGuides = 64;

export function guidesOnFace(object: ObjectNode, plane: FaceWorkplane): FaceGuide[] {
  const transform = designMatrix(object.transform);
  const origin = new Vector3(...plane.origin), outward = new Vector3(...plane.outward);
  const u = new Vector3(...plane.u), v = new Vector3(...plane.v);
  return (object.layoutGuides ?? []).flatMap((guide): FaceGuide[] => {
    const point = new Vector3(...guide.point).applyMatrix4(transform).sub(origin);
    if (Math.abs(point.dot(outward)) > 0.001) return [];
    const projected: Point2 = [point.dot(u), point.dot(v)];
    if (guide.kind === "point") return [{ kind: "point", point: projected }];
    const along = new Vector3(...guide.along).transformDirection(transform);
    if (Math.abs(along.dot(outward)) > 0.00001) return [];
    return [{ kind: "line", point: projected, along: [along.dot(u), along.dot(v)] }];
  });
}

export function guideInObject(object: ObjectNode, plane: FaceWorkplane, guide: FaceGuide): LayoutGuide {
  const inverse = designMatrix(object.transform).invert();
  const { u, v, origin } = plane;
  const point = new Vector3(...origin).addScaledVector(new Vector3(...u), guide.point[0])
    .addScaledVector(new Vector3(...v), guide.point[1]).applyMatrix4(inverse).toArray();
  if (guide.kind === "point") return { kind: "point", point };
  const along = new Vector3(...u).multiplyScalar(guide.along[0]).addScaledVector(new Vector3(...v), guide.along[1])
    .transformDirection(inverse).toArray();
  return { kind: "line", point, along };
}

export function rebaseGuides(from: ObjectNode, to: ObjectNode): LayoutGuide[] | undefined {
  const matrix = designMatrix(to.transform).invert().multiply(designMatrix(from.transform));
  return from.layoutGuides?.map(guide => {
    const point = new Vector3(...guide.point).applyMatrix4(matrix).toArray();
    return guide.kind === "point" ? { kind: "point", point }
      : { kind: "line", point, along: new Vector3(...guide.along).transformDirection(matrix).toArray() };
  });
}
