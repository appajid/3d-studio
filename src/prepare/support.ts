import { Vector3 } from "three";
import type { ObjectNode } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";

export function overhangReport(object: ObjectNode, mesh?: MeshData, angle = 45) {
  if (!Number.isFinite(angle) || angle < 10 || angle > 80) throw new Error("Choose an angle from 10° to 80°.");
  const points = trianglePositions(object, mesh);
  const matrix = objectMatrix(object.transform);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3();
  const minNormal = -Math.cos(angle * Math.PI / 180);
  const maxOutlines = 1500;
  const outlines: number[] = [];
  let faces = 0, areaMm2 = 0;
  for (let i = 0; i < points.length; i += 9) {
    a.fromArray(points, i).applyMatrix4(matrix);
    b.fromArray(points, i + 3).applyMatrix4(matrix);
    c.fromArray(points, i + 6).applyMatrix4(matrix);
    if (Math.max(a.z, b.z, c.z) <= 0.05) continue;
    normal.subVectors(b, a).cross(c.sub(a));
    const length = normal.length();
    if (!length || normal.z / length > minNormal) continue;
    faces++;
    areaMm2 += length / 2;
    if (faces <= maxOutlines) {
      for (const [from, to] of [[0, 3], [3, 6], [6, 0]]) {
        outlines.push(...points.subarray(i + from, i + from + 3), ...points.subarray(i + to, i + to + 3));
      }
    }
  }
  return { faces, areaMm2, outlines: Float32Array.from(outlines), clipped: faces > maxOutlines };
}
