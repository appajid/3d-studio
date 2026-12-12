import { Box3, ShapeUtils, Vector2, Vector3 } from "three";
import { edgeKey, toTrianglePositions, topology, type EdgeUse, type Face,
  type MeshReport, type Topology } from "./topology";
import type { Vec3 } from "../create/design";

export interface RepairChanges {
  removed: number;
  reversed: number;
  closedHoles: number;
}
export interface MeshRepair {
  positions: Float32Array;
  centerShiftMm: Vec3;
  changes: RepairChanges;
  before: MeshReport;
  after: MeshReport;
}

function point(points: Float32Array, index: number) {
  return new Vector3().fromArray(points, index * 3);
}
function opposite([a, b, c]: Face): Face { return [a, c, b]; }

function orient(data: Topology) {
  if (data.report.nonManifoldEdges) return { faces: data.faces, changed: 0 };
  const decisions = new Int8Array(data.faces.length);
  for (let i = 0; i < data.faces.length; i++) {
    if (decisions[i]) continue;
    const component = [i];
    decisions[i] = 1;
    let reverse = 0;
    for (let cursor = 0; cursor < component.length; cursor++) {
      const face = component[cursor];
      const vertices = data.faces[face];
      for (let side = 0; side < 3; side++) {
        const from = vertices[side], to = vertices[(side + 1) % 3];
        const uses = data.edges.get(edgeKey(from, to))!.uses;
        if (uses.length !== 2) continue;
        const adjacent = uses[0].face === face ? uses[1] : uses[0];
        const expected = adjacent.from === from ? -decisions[face] : decisions[face];
        if (decisions[adjacent.face] === -expected) return { faces: data.faces, changed: 0 };
        if (!decisions[adjacent.face]) {
          decisions[adjacent.face] = expected;
          if (expected === -1) reverse++;
          component.push(adjacent.face);
        }
      }
    }
    if (reverse * 2 > component.length) {
      for (const face of component) decisions[face] *= -1;
    }
  }
  return {
    faces: data.faces.map((face, index) => decisions[index] === -1 ? opposite(face) : face),
    changed: decisions.reduce((total, item) => total + Number(item === -1), 0),
  };
}

const determinant = (a: Vector2, b: Vector2, c: Vector2) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function intersects(a: Vector2, b: Vector2, c: Vector2, d: Vector2) {
  if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
      Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) return false;
  return determinant(a, b, c) * determinant(a, b, d) <= 0 &&
    determinant(c, d, a) * determinant(c, d, b) <= 0;
}

function boundaryLoops(data: Topology, extended: boolean): number[][] {
  const maxEdges = extended ? 1024 : 48;
  if (data.report.windingConflicts || data.report.nonManifoldEdges ||
      data.report.boundaryEdges < 3 || data.report.boundaryEdges > maxEdges) return [];
  const edges = [...data.edges.values()].filter(edge => edge.uses.length === 1).map(edge => edge.uses[0]);
  const from = new Map<number, EdgeUse>();
  const ends = new Set<number>();
  for (const edge of edges) {
    if (from.has(edge.from) || ends.has(edge.to)) return [];
    from.set(edge.from, edge);
    ends.add(edge.to);
  }
  const loops: number[][] = [];
  const visited = new Set<number>();
  for (const start of from.keys()) {
    if (visited.has(start)) continue;
    const loop: number[] = [];
    let next = start;
    while (!visited.has(next)) {
      const edge = from.get(next);
      if (!edge) return [];
      visited.add(next);
      loop.push(next);
      next = edge.to;
    }
    if (next !== start || loop.length < 3 || loop.length > (extended ? 256 : 48)) return [];
    loops.push(loop);
    if (loops.length > (extended ? 8 : 1)) return [];
  }
  return loops;
}

function planarCap(data: Topology, loop: number[], maxSize: number): { faces: Face[]; box: Box3 } | null {
  const points = loop.map(index => point(data.points, index));
  const normal = new Vector3();
  for (let i = 0; i < points.length; i++) normal.add(points[i].clone().cross(points[(i + 1) % points.length]));
  if (normal.lengthSq() < 1e-12) return null;
  normal.normalize();
  const planeOrigin = points[0];
  const axis = points[1].clone().sub(planeOrigin).normalize();
  const other = normal.clone().cross(axis);
  const box = new Box3().setFromPoints(points);
  if (box.getSize(new Vector3()).length() > maxSize) return null;
  const outline = points.map(vertex => {
    const relative = vertex.clone().sub(planeOrigin);
    return { point: new Vector2(relative.dot(axis), relative.dot(other)), distance: Math.abs(relative.dot(normal)) };
  });
  if (outline.some(item => item.distance > 0.0001)) return null;
  const polygon = outline.map(item => item.point);
  for (let i = 0; i < loop.length; i++) {
    for (let j = i + 2; j < loop.length; j++) {
      if (i === 0 && j === loop.length - 1) continue;
      if (intersects(polygon[i], polygon[i + 1], polygon[j], polygon[(j + 1) % loop.length])) return null;
    }
  }
  const tris = ShapeUtils.triangulateShape(polygon, []);
  if (tris.length !== loop.length - 2) return null;
  const winding = Math.sign(ShapeUtils.area(polygon));
  const faces = tris.map(([a, b, c]) => {
    const vertices: Face = [loop[a], loop[b], loop[c]];
    return Math.sign(determinant(polygon[a], polygon[b], polygon[c])) === winding ? opposite(vertices) : vertices;
  });
  return { faces, box };
}
function hasInwardWinding(data: Topology) {
  if (data.report.shells !== 1 || data.report.boundaryEdges ||
      data.report.nonManifoldEdges || data.report.windingConflicts) return false;
  const reference = point(data.points, data.faces[0][0]);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let scaledVolume = 0;
  for (const [i, j, k] of data.faces) {
    a.fromArray(data.points, i * 3).sub(reference);
    b.fromArray(data.points, j * 3).sub(reference);
    c.fromArray(data.points, k * 3).sub(reference);
    scaledVolume += a.dot(b.cross(c));
  }
  return scaledVolume < -1e-8;
}

export function proposeRepair(positions: Float32Array, extended = false): MeshRepair | null {
  const original = topology(positions);
  if (!original.faces.length || original.report.limited) return null;
  const cleaned = orient(original);
  let after = cleaned.changed ? topology(toTrianglePositions(original.points, cleaned.faces)) :
    { ...original, report: { ...original.report, triangles: original.faces.length, duplicateFaces: 0, degenerateFaces: 0 } };
  let closedHoles = 0;
  const loops = boundaryLoops(after, extended);
  const caps = loops.map(loop => planarCap(after, loop, extended ? 250 : 30));
  const verified = caps.filter(cap => cap !== null);
  // Reject nested, touching, or ambiguous openings rather than creating intersecting patches.
  if (verified.length && verified.length === loops.length &&
      !verified.some((cap, i) => verified.slice(0, i).some(other => other.box.intersectsBox(cap.box)))) {
    const capped = topology(toTrianglePositions(after.points, [...after.faces, ...verified.flatMap(cap => cap.faces)]));
    if (capped.report.boundaryEdges === 0 && !capped.report.nonManifoldEdges &&
        !capped.report.windingConflicts && !capped.report.degenerateFaces && !capped.report.duplicateFaces) {
      after = capped;
      closedHoles = verified.length;
    }
  }
  const inward = hasInwardWinding(after);
  const output = toTrianglePositions(after.points, inward ? after.faces.map(opposite) : after.faces);
  const removed = original.report.degenerateFaces + original.report.duplicateFaces;
  const reversed = inward ? cleaned.faces.length - cleaned.changed : cleaned.changed;
  if (!removed && !reversed && !closedHoles) return null;
  const bounds = new Box3();
  const vector = new Vector3();
  for (let i = 0; i < output.length; i += 3) bounds.expandByPoint(vector.fromArray(output, i));
  const size = bounds.getSize(vector);
  if (Math.min(size.x, size.y, size.z) < 0.001) return null;
  return {
    positions: output, centerShiftMm: bounds.getCenter(vector).toArray(),
    changes: { removed, reversed, closedHoles },
    before: original.report, after: after.report,
  };
}
