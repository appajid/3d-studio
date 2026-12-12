import { Triangle, Vector3 } from "three";
import { designMatrix } from "../create/affine";
import type { ObjectNode } from "../create/design";
import { meshFaceIndices, type MeshFaceBrushMode, type SurfaceBrushSample } from "../create/mesh-face-selection";
import { sculptRadiusRange, sculptSampleLimit } from "../create/sculpt";
import { placedFaceTriangles } from "./mesh-face";
import type { MeshData } from "./mesh";
import { edgeKey, topology } from "./topology";

export function paintMeshFaces(object: ObjectNode, mesh: MeshData, mode: MeshFaceBrushMode, radiusMm: number,
  samples: SurfaceBrushSample[]) {
  const picked = meshFaceIndices(object) ?? [];
  if (object.source.kind !== "mesh" || object.group || object.hidden || object.locked || object.role === "hole" ||
      (mode !== "select" && mode !== "deselect") || !(radiusMm >= sculptRadiusRange.min && radiusMm <= sculptRadiusRange.max) ||
      samples.length > sculptSampleLimit) throw new Error("Choose an unlocked mesh and a valid face brush.");
  const faces: number[] = [];
  const data = topology(placedFaceTriangles(object, mesh), faces);
  const seeds = new Map(faces.map((face, index) => [face, index]));
  const selected = new Set(picked.filter(face => seeds.has(face)));
  const normals = new Map<number, Vector3>();
  const triangle = new Triangle();
  const closest = new Vector3();
  const mouse = new Vector3();
  const normal = new Vector3();
  const outward = new Vector3();
  let changed = false;
  for (const sample of samples) {
    const seed = seeds.get(sample.face);
    if (seed === undefined || ![...sample.point, ...sample.outward].every(Number.isFinite)) continue;
    mouse.fromArray(sample.point);
    outward.fromArray(sample.outward).normalize();
    if (!outward.lengthSq()) continue;
    const visited = new Set([seed]);
    const pending = [seed];
    while (pending.length) {
      const index = pending.pop()!;
      const face = data.faces[index];
      triangle.a.fromArray(data.points, face[0] * 3);
      triangle.b.fromArray(data.points, face[1] * 3);
      triangle.c.fromArray(data.points, face[2] * 3);
      if (index !== seed) {
        let direction = normals.get(index);
        if (!direction) {
          direction = triangle.getNormal(normal).clone();
          normals.set(index, direction);
        }
        // Stop at reverse-facing surfaces and follow edge connections from the picked face.
        if (direction.dot(outward) <= 0.05 || triangle.closestPointToPoint(mouse, closest).distanceToSquared(mouse) > radiusMm ** 2) continue;
      }
      if (mode === "select") {
        if (!selected.has(faces[index])) { selected.add(faces[index]); changed = true; }
      } else if (selected.delete(faces[index])) changed = true;
      for (let side = 0; side < 3; side++) {
        const edge = data.edges.get(edgeKey(face[side], face[(side + 1) % 3]));
        for (const { face: adjacent } of edge?.uses ?? []) {
          if (visited.has(adjacent)) continue;
          visited.add(adjacent);
          pending.push(adjacent);
        }
      }
    }
  }
  return changed ? [...selected].sort((a, b) => a - b) : null;
}

export function meshFaceSelectionHighlight(object: ObjectNode, mesh: MeshData, indices: number[]) {
  const positions = new Float32Array(indices.length * 9);
  const matrix = designMatrix(object.transform);
  const point = new Vector3();
  let offset = 0;
  for (const index of indices) {
    if (index * 9 + 9 > mesh.positions.length) continue;
    for (let vertex = 0; vertex < 3; vertex++) {
      point.fromArray(mesh.positions, index * 9 + vertex * 3).applyMatrix4(matrix).toArray(positions, offset);
      offset += 3;
    }
  }
  return positions.subarray(0, offset);
}
