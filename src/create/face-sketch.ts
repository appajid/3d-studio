import type { FaceGuide } from "./layout-guides";
import { Matrix4, Quaternion, Vector3 } from "three";
import type { FaceWorkplane } from "./face-workplane";
import { parseDesignQuantity } from "./design-quantity";
import { maxSketchSize, minSketchSize, sketchIssue, type Point2, type Sketch } from "./sketch";
import type { PlacementTarget } from "./workplane";

type Edge = [Point2, Point2];
type SnapKind = "Corner" | "Midpoint" | "Face center" | "Horizontal" | "Vertical" | "Guide point" | "Guide line" | "Guide intersection";
export type FaceSketchProfile = "rectangle" | "circle";
export type FaceSketchReference = { edges: Edge[]; center: Point2; min: Point2; max: Point2 };

export function faceSketchReference(plane: FaceWorkplane, positions: Float32Array): FaceSketchReference {
  const origin = new Vector3(...plane.origin);
  const u = new Vector3(...plane.u), v = new Vector3(...plane.v);
  const vertex = new Vector3();
  const min: Point2 = [Infinity, Infinity], max: Point2 = [-Infinity, -Infinity];
  const edges = new Map<string, Edge>();
  let area = 0, centerX = 0, centerY = 0;
  const key = (p: Point2) => p.map(value => Math.round(value * 10000)).join(",");
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const triangle = [i, i + 3, i + 6].map(offset => {
      vertex.fromArray(positions, offset).sub(origin);
      const p: Point2 = [vertex.dot(u), vertex.dot(v)].map(value => Number(value.toFixed(4))) as Point2;
      for (const axis of [0, 1]) {
        min[axis] = Math.min(min[axis], p[axis]);
        max[axis] = Math.max(max[axis], p[axis]);
      }
      return p;
    });
    const [a, b, c] = triangle;
    const weight = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    area += weight;
    centerX += weight * (a[0] + b[0] + c[0]) / 3;
    centerY += weight * (a[1] + b[1] + c[1]) / 3;
    for (let j = 0; j < 3; j++) {
      const p = triangle[j], q = triangle[(j + 1) % 3];
      const edgeKey = [key(p), key(q)].sort().join("|");
      if (!edges.delete(edgeKey)) edges.set(edgeKey, [p, q]);
    }
  }
  if (!area || !edges.size) throw new Error("Choose a planar face with a visible boundary.");
  return { edges: [...edges.values()], min, max, center: [centerX / area, centerY / area] };
}

export function snapFaceSketchPoint(reference: FaceSketchReference, raw: Point2, tolerance: number, anchor?: Point2, guides: readonly FaceGuide[] = []) {
  let nearest: { point: Point2; kind: SnapKind } | undefined;
  let distance = tolerance;
  function candidate(point: Point2, kind: SnapKind) {
    const next = Math.hypot(point[0] - raw[0], point[1] - raw[1]);
    if (next >= distance) return;
    nearest = { point, kind };
    distance = next;
  }
  for (const [a, b] of reference.edges) {
    candidate(a, "Corner");
    candidate(b, "Corner");
    candidate([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], "Midpoint");
  }
  candidate(reference.center, "Face center");
  for (const [index, guide] of guides.entries()) {
    if (guide.kind === "point") {
      candidate(guide.point, "Guide point");
      continue;
    }
    const [u, v] = guide.along;
    for (const other of guides.slice(index + 1)) {
      if (other.kind !== "line") continue;
      const det = u * other.along[1] - v * other.along[0];
      if (Math.abs(det) <= 1e-10) continue;
      const t = ((other.point[0] - guide.point[0]) * other.along[1] -
        (other.point[1] - guide.point[1]) * other.along[0]) / det;
      candidate([guide.point[0] + t * u, guide.point[1] + t * v], "Guide intersection");
    }
  }
  if (nearest) return nearest;
  for (const guide of guides) {
    if (guide.kind !== "line") continue;
    const [u, v] = guide.along;
    const t = (raw[0] - guide.point[0]) * u + (raw[1] - guide.point[1]) * v;
    candidate([guide.point[0] + t * u, guide.point[1] + t * v], "Guide line");
  }
  if (nearest) return nearest;
  if (anchor) {
    candidate([raw[0], anchor[1]], "Horizontal");
    candidate([anchor[0], raw[1]], "Vertical");
  }
  return nearest ?? { point: raw, kind: undefined };
}

export function faceSketchSize(input: string, profile: FaceSketchProfile): Point2 | undefined {
  const parts = input.split(",");
  if (parts.length !== (profile === "circle" ? 1 : 2)) return undefined;
  const values = parts.map(part => parseDesignQuantity(part, "length"));
  if (!values.every((value): value is number => value !== undefined && value >= minSketchSize && value <= maxSketchSize)) return undefined;
  return [values[0], values[1] ?? values[0]];
}

export function faceSketchPlacement(plane: FaceWorkplane, center: Point2, inward: boolean): PlacementTarget {
  const u = new Vector3(...plane.u), v = new Vector3(...plane.v), normal = new Vector3(...plane.outward);
  const point = new Vector3(...plane.origin).addScaledVector(u, center[0]).addScaledVector(v, center[1]).toArray();
  const rotation = inward ? new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(u, v.negate(), normal.negate())).toArray()
    : plane.rotation;
  return { kind: "face-workplane", point, outward: normal.toArray(), rotation };
}

export function faceSketchProfile(profile: FaceSketchProfile, size: Point2, depth: number, offset = 0, rim = 0): Sketch {
  const [width, length] = size.map(value => value + 2 * offset);
  const center: Point2 = [width / 2, length / 2];
  const sketch: Sketch = {
    outline: profile === "circle" ? { kind: "circle", diameter: width } : { kind: "rectangle", width, length },
    cutouts: rim ? [profile === "circle" ? { kind: "circle", center, diameter: width - 2 * rim }
      : { kind: "rectangle", center, width: width - 2 * rim, length: length - 2 * rim }] : [], depth,
  };
  const issue = sketchIssue(sketch);
  if (issue) throw new Error(issue);
  return sketch;
}
