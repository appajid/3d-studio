import { Box3, Ray, Vector3 } from "three";
import type { ObjectNode, Vec3 } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "./mesh";
import { solidStatus } from "./solid";
import { inspectionTriangleLimit, topology } from "./topology";

export type SectionAxis = 0 | 1 | 2;
export type DesignMeasurements = {
  min: Vec3; max: Vec3; areaMm2: number; volumeMm3?: number; centerOfMassMm?: Vec3;
  volumeStatus: "verified" | "open-or-invalid" | "limited";
};
export type SectionMeasurement = {
  lines: Float32Array; lengthMm: number; areaMm2?: number; loops?: number;
};

export async function measureDesignObject(object: ObjectNode, mesh?: MeshData): Promise<DesignMeasurements> {
  const positions = trianglePositions(object, mesh);
  const matrix = objectMatrix(object.transform), bounds = new Box3();
  const scale = new Vector3(...object.transform.scale);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), world = new Vector3();
  // Work in local space with a nearby origin. The signed tetrahedra account for cavities.
  const origin = positions.length ? new Vector3().fromArray(positions) : new Vector3();
  const firstMoment = new Vector3(), sum = new Vector3();
  let twiceArea = 0, sixVolume = 0;
  for (let i = 0; i < positions.length; i += 9) {
    a.fromArray(positions, i);
    b.fromArray(positions, i + 3);
    c.fromArray(positions, i + 6);
    for (const point of [a, b, c]) bounds.expandByPoint(world.copy(point).applyMatrix4(matrix));
    a.sub(origin); b.sub(origin); c.sub(origin);
    const tetrahedron = a.dot(world.crossVectors(b, c));
    sixVolume += tetrahedron;
    firstMoment.addScaledVector(sum.copy(a).add(b).add(c), tetrahedron);
    twiceArea += world.crossVectors(b.sub(a).multiply(scale), c.sub(a).multiply(scale)).length();
  }
  const limited = positions.length / 9 > inspectionTriangleLimit;
  const volumeMm3 = sixVolume * scale.x * scale.y * scale.z / 6;
  const verified = !limited && volumeMm3 > 0 && await solidStatus(topology(positions)) === "solid";
  // Each tetrahedron centroid is the mean of its four vertices, including the local origin.
  const centerOfMassMm = verified && object.role !== "hole"
    ? firstMoment.multiplyScalar(1 / (4 * sixVolume)).add(origin).applyMatrix4(matrix).toArray()
    : undefined;
  return {
    min: bounds.min.toArray(), max: bounds.max.toArray(), areaMm2: twiceArea / 2,
    ...(verified ? { volumeMm3 } : {}),
    ...(centerOfMassMm ? { centerOfMassMm } : {}),
    volumeStatus: verified ? "verified" : limited ? "limited" : "open-or-invalid",
  };
}

export type WallThickness = { entry: Vec3; exit: Vec3; distanceMm: number };

export async function measureWallThickness(object: ObjectNode, entry: Vec3, outward: Vec3, mesh?: MeshData): Promise<WallThickness> {
  const normal = new Vector3(...outward);
  if (object.role === "hole" || ![...entry, ...outward].every(Number.isFinite) || normal.lengthSq() < 1e-12) {
    throw new Error("Choose a visible face on a solid object.");
  }
  const positions = trianglePositions(object, mesh);
  if (positions.length / 9 > inspectionTriangleLimit || await solidStatus(topology(positions)) !== "solid") {
    throw new Error("Wall thickness requires a verified closed mesh of up to 350,000 triangles.");
  }
  const matrix = objectMatrix(object.transform);
  const point = new Vector3(...entry), inward = normal.normalize().negate();
  const epsilon = 0.000001;
  const ray = new Ray(point.clone().addScaledVector(inward, -epsilon), inward);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), direction = new Vector3(), hit = new Vector3();
  let foundEntry = false, nearest = Infinity, exits = false, enters = false;
  for (let i = 0; i < positions.length; i += 9) {
    a.fromArray(positions, i).applyMatrix4(matrix);
    b.fromArray(positions, i + 3).applyMatrix4(matrix);
    c.fromArray(positions, i + 6).applyMatrix4(matrix);
    if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
    const distance = hit.sub(point).dot(inward);
    direction.crossVectors(b.sub(a), c.sub(a)).normalize();
    const dot = direction.dot(inward);
    if (Math.abs(distance) <= epsilon) {
      if (dot < -0.99999) foundEntry = true;
    } else if (distance > epsilon && Math.abs(dot) > 1e-9 && distance <= nearest + epsilon) {
      if (distance < nearest - epsilon) {
        exits = false;
        enters = false;
      }
      nearest = Math.min(distance, nearest);
      if (dot > 0) exits = true;
      else enters = true;
    }
  }
  if (!foundEntry || !exits || enters) {
    throw new Error("No clear wall thickness at that point. Try closer to the middle of the face.");
  }
  return { entry, exit: point.addScaledVector(inward, nearest).toArray(), distanceMm: nearest };
}

type Segment = readonly [Vec3, Vec3];
const sectionTolerance = 0.00001;
function pointKey(point: Vec3) {
  return point.map(v => Math.round(v / sectionTolerance)).join("/");
}

export function sectionDesignObject(object: ObjectNode, axis: SectionAxis, offset: number, mesh?: MeshData): SectionMeasurement {
  if ((axis !== 0 && axis !== 1 && axis !== 2) || !Number.isFinite(offset)) throw new Error("Choose a valid section plane.");
  const positions = trianglePositions(object, mesh);
  const matrix = objectMatrix(object.transform);
  const cursor = new Vector3();
  const found = new Map<string, Segment>();
  for (let i = 0; i < positions.length; i += 9) {
    const triangle = [0, 3, 6].map(step => cursor.fromArray(positions, i + step).applyMatrix4(matrix).toArray());
    const sides = triangle.map(point => {
      const delta = point[axis] - offset;
      return Math.abs(delta) <= sectionTolerance ? 0 : delta;
    });
    // A coplanar face contributes no diagonals. Adjacent faces contribute its perimeter.
    if (sides.every(side => side === 0) || sides.every(side => side > 0) || sides.every(side => side < 0)) continue;
    const points: Vec3[] = [];
    for (let n = 0; n < 3; n++) {
      const next = (n + 1) % 3;
      const [a, b] = [triangle[n], triangle[next]];
      const [from, to] = [sides[n], sides[next]];
      if (from === 0) points.push(a);
      if (from * to < 0) {
        const t = from / (from - to);
        points.push(a.map((value, j) => value + (b[j] - value) * t) as Vec3);
      }
    }
    if (points.length !== 2) continue;
    points.forEach(point => { point[axis] = offset; });
    const [a, b] = points.map(pointKey).sort();
    if (a !== b) found.set(`${a}|${b}`, [points[0], points[1]]);
  }
  const segments = [...found.values()];
  const lines = new Float32Array(segments.length * 6);
  let lengthMm = 0;
  segments.forEach(([a, b], i) => {
    lines.set(a, i * 6);
    lines.set(b, i * 6 + 3);
    lengthMm += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  });
  return { lines, lengthMm, ...closedSection(segments, axis) };
}

function closedSection(segments: Segment[], axis: SectionAxis) {
  if (!segments.length || segments.length > 24_000) return {};
  const nodes = new Map<string, { point: Vec3; neighbours: string[] }>();
  for (const [a, b] of segments) {
    const keyA = pointKey(a), keyB = pointKey(b);
    for (const [key, point, other] of [[keyA, a, keyB], [keyB, b, keyA]] as const) {
      const node = nodes.get(key) ?? { point, neighbours: [] };
      node.neighbours.push(other);
      nodes.set(key, node);
    }
  }
  if ([...nodes.values()].some(node => node.neighbours.length !== 2)) return {};
  const unused = new Set(nodes.keys());
  const loops: Vec3[][] = [];
  while (unused.size) {
    if (loops.length >= 128) return {};
    const start = unused.values().next().value!;
    const loop: Vec3[] = [];
    let current = start, previous = "";
    do {
      const node = nodes.get(current)!;
      loop.push(node.point);
      unused.delete(current);
      const next = node.neighbours[0] === previous ? node.neighbours[1] : node.neighbours[0];
      previous = current;
      current = next;
    } while (current !== start);
    if (loop.length < 3) return {};
    loops.push(loop);
  }
  const u = (axis + 1) % 3, v = (axis + 2) % 3;
  const areaMm2 = loops.reduce((sum, loop, i) => {
    const point = loop[0];
    const depth = loops.filter((other, j) => j !== i && contains(other, point, u, v)).length;
    const double = loop.reduce((area, a, j) => {
      const b = loop[(j + 1) % loop.length];
      return area + (a[u] - point[u]) * (b[v] - point[v]) - (b[u] - point[u]) * (a[v] - point[v]);
    }, 0);
    return sum + (depth % 2 ? -1 : 1) * Math.abs(double) / 2;
  }, 0);
  return { areaMm2: Math.max(0, areaMm2), loops: loops.length };
}

function contains(loop: Vec3[], point: Vec3, u: number, v: number) {
  let inside = false;
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length];
    if ((a[v] > point[v]) !== (b[v] > point[v]) &&
        point[u] < a[u] + (point[v] - a[v]) * (b[u] - a[u]) / (b[v] - a[v])) inside = !inside;
  });
  return inside;
}
