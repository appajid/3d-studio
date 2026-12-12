import { designMatrix } from "../create/affine";
import { Matrix3, Triangle, Vector3 } from "three";
import type { ObjectNode } from "../create/design";
import { shellTriangleLimit, type ShellOpeningAnchor } from "../create/mesh-shell";
import { objectMatrix, trianglePositions, type MeshData } from "./mesh";
import { edgeKey, topology, toTrianglePositions, type Face, type Topology } from "./topology";

const planeDistanceTolerance = 0.00003;
const planeNormalTolerance = 0.00000001;

export function facePlane(points: Float32Array, [a, b, c]: Face) {
  const origin = new Vector3().fromArray(points, a * 3);
  const ab = new Vector3().fromArray(points, b * 3).sub(origin);
  const ac = new Vector3().fromArray(points, c * 3).sub(origin);
  const normal = ab.cross(ac);
  const areaMm2 = normal.length() / 2;
  normal.normalize();
  return { normal, offset: origin.dot(normal), areaMm2 };
}

export function sameFacePlane(a: ReturnType<typeof facePlane>, b: ReturnType<typeof facePlane>) {
  return a.normal.dot(b.normal) > 1 - planeNormalTolerance && Math.abs(a.offset - b.offset) <= planeDistanceTolerance;
}

export function convexFacePlanes(data: Topology) {
  const unique: ReturnType<typeof facePlane>[] = [];
  for (const face of data.faces) {
    const plane = facePlane(data.points, face);
    if (!unique.some(other => sameFacePlane(plane, other))) {
      unique.push(plane);
      if (unique.length > 128) return undefined;
    }
  }
  const vertex = new Vector3();
  for (const plane of unique) {
    for (let i = 0; i < data.points.length; i += 3) {
      if (vertex.fromArray(data.points, i).dot(plane.normal) > plane.offset + planeDistanceTolerance) {
        return undefined;
      }
    }
  }
  return unique;
}

export function placedFaceTriangles(object: ObjectNode, mesh?: MeshData) {
  const positions = trianglePositions(object, mesh);
  if (positions.length / 9 > shellTriangleLimit) throw new Error("Simplify the mesh to 100,000 triangles or fewer first.");
  const matrix = objectMatrix(object.transform);
  const vertex = new Vector3();
  for (let index = 0; index < positions.length; index += 3) {
    vertex.fromArray(positions, index).applyMatrix4(matrix).toArray(positions, index);
  }
  return positions;
}

export function selectMeshFace(object: ObjectNode, mesh: MeshData | undefined, face: number) {
  const positions = placedFaceTriangles(object, mesh);
  const sourceFaces: number[] = [];
  const data = topology(positions, sourceFaces);
  const seed = sourceFaces.indexOf(face);
  if (seed < 0) throw new Error("Choose a face with measurable area.");
  const patch = coplanarFacePatch(data, seed);
  const canonical = patch.indices.reduce((lowest, index) => Math.min(lowest, sourceFaces[index]), face);
  return { positions: toTrianglePositions(data.points, patch.faces), areaMm2: patch.areaMm2,
    triangleCount: patch.faces.length, face: canonical };
}

export function coplanarFacePatch(data: Topology, seed: number) {
  const plane = facePlane(data.points, data.faces[seed]);
  const visited = new Set<number>([seed]);
  const pending = [seed];
  const faces: Face[] = [];
  const indices: number[] = [];
  let areaMm2 = 0;
  while (pending.length) {
    const index = pending.pop()!;
    const candidate = data.faces[index];
    const candidatePlane = facePlane(data.points, candidate);
    if (!sameFacePlane(plane, candidatePlane)) continue;
    faces.push(candidate);
    indices.push(index);
    areaMm2 += candidatePlane.areaMm2;
    for (let side = 0; side < 3; side++) {
      const edge = data.edges.get(edgeKey(candidate[side], candidate[(side + 1) % 3]));
      for (const { face: adjacent } of edge?.uses ?? []) {
        if (visited.has(adjacent)) continue;
        visited.add(adjacent);
        pending.push(adjacent);
      }
    }
  }
  return { plane, faces, indices, areaMm2 };
}


export function shellOpeningMarker(source: ObjectNode, mesh: MeshData, anchor: ShellOpeningAnchor, selected: boolean) {
  const offset = anchor.face * 9;
  if (offset + 9 > mesh.positions.length) return undefined;
  const a = new Vector3().fromArray(mesh.positions, offset);
  const b = new Vector3().fromArray(mesh.positions, offset + 3);
  const c = new Vector3().fromArray(mesh.positions, offset + 6);
  const matrix = designMatrix(source.transform);
  const point = new Vector3().addScaledVector(a, anchor.barycentric[0])
    .addScaledVector(b, anchor.barycentric[1]).addScaledVector(c, anchor.barycentric[2]).applyMatrix4(matrix);
  const inward = new Triangle(a, b, c).getNormal(new Vector3())
    .applyNormalMatrix(new Matrix3().getNormalMatrix(matrix)).negate();
  return { point: point.toArray(), inward: inward.toArray(), diameterMm: selected ? 4 : 2.5, selected };
}


export function shellBoundaryVolume(data: Topology, indices: number[]) {
  const origin = new Vector3().fromArray(data.points, data.faces[indices[0]][0] * 3);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let volume = 0;
  for (const index of indices) {
    const [i, j, k] = data.faces[index];
    a.fromArray(data.points, i * 3).sub(origin);
    b.fromArray(data.points, j * 3).sub(origin);
    c.fromArray(data.points, k * 3).sub(origin);
    volume += a.dot(b.cross(c));
  }
  return volume / 6;
}

export function hasNestedShellSurfaces(mesh: MeshData) {
  if (mesh.positions.length / 9 > shellTriangleLimit) return false;
  const data = topology(mesh.positions);
  return data.groups.some(indices => shellBoundaryVolume(data, indices) < -1e-8);
}
