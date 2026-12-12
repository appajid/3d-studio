import { Vector3 } from "three";
import type { ObjectNode, Vec3 } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";
import { topology } from "../geometry/topology";

export type DrawingPoint = [number, number];
export type DrawingLine = [DrawingPoint, DrawingPoint];
type Interval = [number, number];
type Edge = { a: number; b: number; normals: Vec3[] };
type Face = [number, number, number];
const maxTriangles = 60_000;
const binsPerAxis = 48;
const tolerance = 1e-7;
const sharp = Math.cos(Math.PI / 6);

export function drawingGeometry(objects: ObjectNode[], meshes: Record<string, MeshData>) {
  const points: Vec3[] = [], faces: Face[] = [], edges: Edge[] = [];
  let triangles = 0;
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const point = new Vector3(), a = new Vector3(), u = new Vector3(), v = new Vector3();
  for (const object of objects) {
    if (object.role === "hole" || object.hidden) continue;
    const positions = trianglePositions(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
    triangles += positions.length / 9;
    if (triangles > maxTriangles) throw new Error("Drawing sheets support up to 60,000 triangles. Select fewer parts or simplify the mesh.");
    const mesh = topology(positions);
    const start = points.length, matrix = objectMatrix(object.transform);
    for (let i = 0; i < mesh.points.length; i += 3) {
      const vertex = point.fromArray(mesh.points, i).applyMatrix4(matrix).toArray();
      if (!vertex.every(Number.isFinite)) throw new Error("The drawing contains invalid coordinates.");
      vertex.forEach((value, axis) => {
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      });
      points.push(vertex);
    }
    const normals = mesh.faces.map(([i, j, k]) => {
      faces.push([start + i, start + j, start + k]);
      a.fromArray(points[start + i]);
      u.fromArray(points[start + j]).sub(a);
      v.fromArray(points[start + k]).sub(a);
      return u.cross(v).normalize().toArray();
    });
    for (const { uses, first, second } of mesh.edges.values()) {
      edges.push({ a: start + first, b: start + second, normals: uses.map(use => normals[use.face]) });
    }
  }
  if (!faces.length) throw new Error("Add a visible solid before exporting a drawing sheet.");
  return { points, faces, edges, min, max,
    size: max.map((value, axis) => value - min[axis]) as Vec3 };
}

type Geometry = ReturnType<typeof drawingGeometry>;
export const drawingViews = {
  top: { axis: [0, 1, 2], depthSign: 1 },
  front: { axis: [0, 2, 1], depthSign: -1 },
  right: { axis: [1, 2, 0], depthSign: 1 },
} as const;

function cross(ax: number, ay: number, bx: number, by: number) {
  return ax * by - ay * bx;
}

function occlusion(a: Vec3, b: Vec3, vertices: [Vec3, Vec3, Vec3], area: number): Interval | undefined {
  const [p, q, r] = vertices;
  const measure = (sample: Vec3) => {
    const x = sample[0] - p[0], y = sample[1] - p[1];
    const u = cross(x, y, r[0] - p[0], r[1] - p[1]) / area;
    const v = cross(q[0] - p[0], q[1] - p[1], x, y) / area;
    const w = 1 - u - v;
    return [w + 1e-9, u + 1e-9, v + 1e-9, w * p[2] + u * q[2] + v * r[2] - sample[2] - tolerance];
  };
  const left = measure(a), right = measure(b);
  let first = 0, last = 1;
  for (let i = 0; i < left.length; i++) {
    if (left[i] < 0 && right[i] < 0) return;
    if (left[i] < 0) first = Math.max(first, left[i] / (left[i] - right[i]));
    else if (right[i] < 0) last = Math.min(last, left[i] / (left[i] - right[i]));
  }
  return last - first > 1e-9 ? [first, last] : undefined;
}

export function projectDrawing(geometry: Geometry, view: keyof typeof drawingViews): DrawingLine[] {
  const { axis: [x, y, z], depthSign } = drawingViews[view];
  const points = geometry.points.map(point => [
    point[x] - geometry.min[x], point[y] - geometry.min[y], (point[z] - geometry.min[z]) * depthSign,
  ] as Vec3);
  const grid = new Map<number, number[]>();
  const faceGeometry: { vertices: [Vec3, Vec3, Vec3]; area: number; near: number }[] = [];
  const cell = (value: number, axis: number) => Math.min(binsPerAxis - 1,
    Math.max(0, Math.floor(value / Math.max(geometry.size[axis], tolerance) * binsPerAxis)));
  function cells(vertices: Vec3[], visit: (key: number) => void) {
    const u = vertices.map(point => point[0]), v = vertices.map(point => point[1]);
    const x0 = cell(Math.min(...u), x), x1 = cell(Math.max(...u), x);
    const y0 = cell(Math.min(...v), y), y1 = cell(Math.max(...v), y);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) visit(j * binsPerAxis + i);
  }
  let links = 0;
  for (const [i, j, k] of geometry.faces) {
    const a = points[i], b = points[j], c = points[k];
    const area = cross(b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]);
    if (Math.abs(area) <= tolerance * tolerance) continue;
    const index = faceGeometry.length;
    const vertices: [Vec3, Vec3, Vec3] = [a, b, c];
    faceGeometry.push({ vertices, area, near: Math.max(a[2], b[2], c[2]) });
    cells(vertices, key => {
      if (++links > 2_500_000) throw new Error("The projection is too dense for a drawing sheet. Select fewer parts or simplify the mesh.");
      const existing = grid.get(key);
      if (existing) existing.push(index);
      else grid.set(key, [index]);
    });
  }
  const projected: DrawingLine[] = [];
  const keys = new Set<string>();
  let checks = 0;
  for (const edge of geometry.edges) {
    if (edge.normals.length === 2) {
      const [a, b] = edge.normals;
      const silhouette = (a[z] > tolerance) !== (b[z] > tolerance) || (a[z] < -tolerance) !== (b[z] < -tolerance);
      if (!silhouette && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > sharp) continue;
    }
    const a = points[edge.a], b = points[edge.b];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < tolerance) continue;
    const candidates = new Set<number>();
    cells([a, b], key => {
      for (const index of grid.get(key) ?? []) {
        if (++checks > 12_000_000) throw new Error("The projection is too dense for a drawing sheet. Select fewer parts or simplify the mesh.");
        candidates.add(index);
      }
    });
    const hidden: Interval[] = [];
    for (const index of candidates) {
      const face = faceGeometry[index];
      if (face.near <= Math.min(a[2], b[2]) + tolerance) continue;
      const clipped = occlusion(a, b, face.vertices, face.area);
      if (clipped) hidden.push(clipped);
    }
    hidden.sort((u, v) => u[0] - v[0]);
    const pointAt = (t: number): DrawingPoint => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    const mark = (start: number, end: number) => {
      if (end - start < 1e-8) return;
      const line: DrawingLine = [pointAt(start), pointAt(end)];
      const key = line.map(p => p.map(n => Math.round(n * 1e6)).join(",")).sort().join("|");
      if (keys.has(key)) return;
      keys.add(key);
      projected.push(line);
    };
    let cursor = 0;
    for (const [start, end] of hidden) {
      if (start > cursor) mark(cursor, start);
      cursor = Math.max(cursor, end);
    }
    mark(cursor, 1);
  }
  return projected;
}
