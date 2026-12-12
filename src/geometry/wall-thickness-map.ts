import { Box3, Vector3 } from "three";
import type { ObjectNode } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "./mesh";
import { closedSolidForInspection } from "./solid";
import { inspectionTriangleLimit, topology } from "./topology";

export type WallThicknessMap = {
  positions: Float32Array<ArrayBuffer>;
  distancesMm: Float32Array<ArrayBuffer>;
  minMm?: number;
  maxMm?: number;
  unmeasured: number;
};

const subdivisionBudget = 80_000;
const desiredPatchEdgeMm = 3;
const rayEpsilonMm = 0.00001;

/** Sample the first material exit along each patch's inward world-space normal. */
export async function measureWallThicknessMap(object: ObjectNode, mesh?: MeshData): Promise<WallThicknessMap> {
  if (object.role === "hole") throw new Error("Choose a visible solid to map wall thickness.");
  const triangles = trianglePositions(object, mesh);
  const faces = triangles.length / 9;
  const error = "Wall thickness maps require a verified closed mesh of up to 350,000 triangles.";
  if (faces > inspectionTriangleLimit) throw new Error(error);
  const verified = await closedSolidForInspection(topology(triangles));
  if (verified.status !== "solid") throw new Error(error);

  const { solid } = verified;
  try {
    const matrix = objectMatrix(object.transform);
    const inverse = matrix.clone().invert();
    const bounds = new Box3();
    const point = new Vector3();
    for (let i = 0; i < triangles.length; i += 3) {
      bounds.expandByPoint(point.fromArray(triangles, i).applyMatrix4(matrix));
    }
    const rayLength = bounds.getSize(point).length() + 1;
    const depth = Math.max(0, Math.min(4, Math.floor(Math.log(subdivisionBudget / faces) / Math.log(4))));
    const capacity = faces * 4 ** depth;
    const positions = new Float32Array(capacity * 9);
    const distancesMm = new Float32Array(capacity);
    const middle = new Vector3(), origin = new Vector3(), end = new Vector3(), direction = new Vector3();
    const inward = new Vector3(), edge = new Vector3(), surface = new Vector3(), hitNormal = new Vector3();
    let count = 0, unmeasured = 0, minMm = Infinity, maxMm = -Infinity;

    function sample(a: Vector3, b: Vector3, c: Vector3, remaining: number) {
      if (remaining > 0 && Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)) > desiredPatchEdgeMm ** 2) {
        const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5);
        sample(a, ab, ca, remaining - 1);
        sample(ab, b, bc, remaining - 1);
        sample(ca, bc, c, remaining - 1);
        sample(ab, bc, ca, remaining - 1);
        return;
      }

      middle.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      origin.copy(middle).addScaledVector(inward, -rayEpsilonMm).applyMatrix4(inverse);
      end.copy(middle).addScaledVector(inward, rayLength).applyMatrix4(inverse);
      direction.subVectors(end, origin).normalize();
      let hasEntry = false, nearest = Infinity, exits = false, enters = false;
      for (const hit of solid.rayCast(origin.toArray(), end.toArray())) {
        const distance = surface.fromArray(hit.position).applyMatrix4(matrix).sub(middle).dot(inward);
        const dot = hitNormal.fromArray(hit.normal).dot(direction);
        if (Math.abs(distance) <= rayEpsilonMm && dot < -1e-9) {
          hasEntry = true;
        } else if (distance > rayEpsilonMm && Math.abs(dot) > 1e-9) {
          if (distance > nearest + rayEpsilonMm) break;
          nearest = Math.min(distance, nearest);
          if (dot > 0) exits = true;
          else enters = true;
        }
      }
      const reading = hasEntry && exits && !enters ? nearest : NaN;
      if (Number.isFinite(reading)) {
        minMm = Math.min(minMm, reading);
        maxMm = Math.max(maxMm, reading);
      } else {
        unmeasured++;
      }
      a.toArray(positions, count * 9);
      b.toArray(positions, count * 9 + 3);
      c.toArray(positions, count * 9 + 6);
      distancesMm[count++] = reading;
    }

    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let i = 0; i < triangles.length; i += 9) {
      a.fromArray(triangles, i).applyMatrix4(matrix);
      b.fromArray(triangles, i + 3).applyMatrix4(matrix);
      c.fromArray(triangles, i + 6).applyMatrix4(matrix);
      inward.subVectors(c, a).cross(edge.subVectors(b, a)).normalize();
      sample(a, b, c, depth);
    }
    return { positions: positions.subarray(0, count * 9), distancesMm: distancesMm.subarray(0, count), unmeasured,
      ...(unmeasured < count ? { minMm, maxMm } : {}) };
  } finally {
    solid.delete();
  }
}
