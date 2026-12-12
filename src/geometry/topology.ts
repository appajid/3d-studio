export const inspectionTriangleLimit = 350_000;
const weldFactor = 100_000;
export type Face = [number, number, number];
export type EdgeUse = { face: number; from: number; to: number };
export type Edge = { uses: EdgeUse[]; first: number; second: number };

export interface MeshReport {
  triangles: number;
  checkedTriangles: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  windingConflicts: number;
  degenerateFaces: number;
  duplicateFaces: number;
  shells: number;
  manifold: "solid" | "rejected" | "unchecked";
  limited: boolean;
}

export interface Topology {
  points: Float32Array;
  faces: Face[];
  edges: Map<number, Edge>;
  groups: number[][];
  report: MeshReport;
}

const edgeStride = 2 ** 22;
export const edgeKey = (a: number, b: number) => Math.min(a, b) * edgeStride + Math.max(a, b);
const positionsPerFace = 9;

function negligibleArea(positions: Float32Array, offset: number) {
  const x = positions[offset + 3] - positions[offset];
  const y = positions[offset + 4] - positions[offset + 1];
  const z = positions[offset + 5] - positions[offset + 2];
  const u = positions[offset + 6] - positions[offset];
  const v = positions[offset + 7] - positions[offset + 1];
  const w = positions[offset + 8] - positions[offset + 2];
  return (y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2 <= 1e-20;
}

export function summarize(positions: Float32Array): MeshReport {
  const triangles = positions.length / positionsPerFace;
  return {
    triangles, checkedTriangles: 0, boundaryEdges: 0, nonManifoldEdges: 0,
    windingConflicts: 0, degenerateFaces: 0, duplicateFaces: 0, shells: 0,
    manifold: "unchecked", limited: triangles > inspectionTriangleLimit,
  };
}

export function topology(positions: Float32Array, sourceFaces?: number[]): Topology {
  const report = summarize(positions);
  const points = new Float32Array(report.limited ? 0 : positions.length);
  const faces: Face[] = [];
  const edges = new Map<number, Edge>();
  const groups: number[][] = [];
  if (report.limited) return { points: points.subarray(0, 0), faces, edges, groups, report };
  const vertexIds = new Map<string, number>();
  const faceKeys = new Set<string>();
  let usedPoints = 0;

  function vertex(offset: number) {
    const x = Math.round(positions[offset] * weldFactor);
    const y = Math.round(positions[offset + 1] * weldFactor);
    const z = Math.round(positions[offset + 2] * weldFactor);
    const key = `${x},${y},${z}`;
    const existing = vertexIds.get(key);
    if (existing !== undefined) return existing;
    const id = usedPoints++;
    points.set(positions.subarray(offset, offset + 3), id * 3);
    vertexIds.set(key, id);
    return id;
  }
  for (let i = 0; i < positions.length; i += positionsPerFace) {
    if (negligibleArea(positions, i)) { report.degenerateFaces++; continue; }
    const face: Face = [vertex(i), vertex(i + 3), vertex(i + 6)];
    if (new Set(face).size < 3) { report.degenerateFaces++; continue; }
    const key = [...face].sort((a, b) => a - b).join(",");
    if (faceKeys.has(key)) { report.duplicateFaces++; continue; }
    faceKeys.add(key);
    const faceIndex = faces.length;
    faces.push(face);
    sourceFaces?.push(i / positionsPerFace);
    for (let side = 0; side < 3; side++) {
      const from = face[side], to = face[(side + 1) % 3];
      const key = edgeKey(from, to);
      const use = { face: faceIndex, from, to };
      const edge = edges.get(key);
      if (edge) edge.uses.push(use);
      else edges.set(key, { uses: [use], first: from, second: to });
    }
  }

  const parent = Int32Array.from({ length: faces.length }, (_, index) => index);
  function root(index: number) {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  }
  for (const { uses } of edges.values()) {
    if (uses.length === 1) report.boundaryEdges++;
    if (uses.length > 2) report.nonManifoldEdges++;
    if (uses.length === 2 && uses[0].from === uses[1].from) report.windingConflicts++;
    for (let i = 1; i < uses.length; i++) parent[root(uses[i].face)] = root(uses[0].face);
  }
  const byRoot = new Map<number, number[]>();
  for (let i = 0; i < faces.length; i++) {
    const group = root(i);
    const list = byRoot.get(group);
    if (list) list.push(i);
    else byRoot.set(group, [i]);
  }
  for (const group of byRoot.values()) groups.push(group);
  report.shells = groups.length;
  report.checkedTriangles = faces.length;
  return { points: points.subarray(0, usedPoints * 3), faces, edges, groups, report };
}

export function toTrianglePositions(points: Float32Array, faces: Face[]) {
  const result = new Float32Array(faces.length * 9);
  let offset = 0;
  for (const face of faces) {
    for (const id of face) {
      result.set(points.subarray(id * 3, id * 3 + 3), offset);
      offset += 3;
    }
  }
  return result;
}

const edgePreviewLimit = 8000;
export type IssueEdge = "opening" | "shared" | "winding";
export interface MeshInspection {
  report: MeshReport;
  issueEdges: Record<IssueEdge, Float32Array>;
  clipped: boolean;
}
export function inspectEdges(data: Topology): Omit<MeshInspection, "report"> {
  const lines: Record<IssueEdge, number[]> = { opening: [], shared: [], winding: [] };
  let clipped = false;
  for (const { uses, first, second } of data.edges.values()) {
    const issue = uses.length === 1 ? "opening" : uses.length > 2 ? "shared" :
      uses[0].from === uses[1].from ? "winding" : null;
    if (!issue) continue;
    if (lines[issue].length >= edgePreviewLimit * 6) { clipped = true; continue; }
    lines[issue].push(...data.points.subarray(first * 3, first * 3 + 3),
      ...data.points.subarray(second * 3, second * 3 + 3));
  }
  return {
    issueEdges: { opening: Float32Array.from(lines.opening), shared: Float32Array.from(lines.shared),
      winding: Float32Array.from(lines.winding) }, clipped,
  };
}
