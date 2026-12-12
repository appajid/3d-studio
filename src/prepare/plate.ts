import { Box3, Quaternion, Vector3 } from "three";
import { maxTranslationMm, type ObjectNode, type Transform, type Vec3 } from "../create/design";
import { fitsRoundPlate } from "../print/model";
import { trianglePositions, type MeshData } from "../geometry/mesh";

const tolerance = 0.005;
export type Placement = "drop" | "center" | "lay-flat" | "turn-x" | "turn-y" | "turn-z";
export interface FitReport {
  id: string;
  min: Vec3;
  max: Vec3;
  size: Vec3;
  exceeds: [boolean, boolean, boolean];
  outside: [boolean, boolean, boolean];
  floatingMm: number;
}

function pointsOf(object: ObjectNode, mesh?: MeshData) {
  if (object.source.kind === "mesh" && !mesh) {
    throw new Error(`The original geometry for ${object.name} is unavailable.`);
  }
  return mesh && !object.transform.mirroredX && !object.transform.shear ? mesh.positions : trianglePositions(object, mesh);
}
function transformedBounds(positions: Float32Array, transform: Transform, onPoint?: (point: Vector3) => void) {
  const box = new Box3();
  const point = new Vector3();
  const scale = new Vector3(...transform.scale);
  const spin = new Quaternion(...transform.rotation);
  const translation = new Vector3(...transform.translationMm);
  for (let i = 0; i < positions.length; i += 3) {
    point.fromArray(positions, i).multiply(scale).applyQuaternion(spin).add(translation);
    box.expandByPoint(point);
    onPoint?.(point);
  }
  return box;
}
export function checkFit(object: ObjectNode, plate: Vec3, mesh?: MeshData, diameter?: number): FitReport {
  const positions = pointsOf(object, mesh);
  let outsideRoundBed = false;
  const bounds = transformedBounds(positions, object.transform, diameter === undefined ? undefined : point => {
    if (!outsideRoundBed && !fitsRoundPlate(point.x, point.y, diameter)) outsideRoundBed = true;
  });
  const min = bounds.min.toArray(), max = bounds.max.toArray(), size = bounds.getSize(new Vector3()).toArray();
  const [x, y, z] = plate;
  return {
    id: object.id, min, max, size,
    exceeds: [size[0] > x + tolerance, size[1] > y + tolerance, size[2] > z + tolerance],
    outside: [outsideRoundBed || min[0] < -tolerance || max[0] > x + tolerance,
      min[1] < -tolerance || max[1] > y + tolerance, min[2] < -tolerance || max[2] > z + tolerance],
    floatingMm: Math.max(0, min[2] > tolerance ? min[2] : 0),
  };
}

const localAxes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

function bestFlat(positions: Float32Array, transform: Transform, plate: Vec3) {
  const current = new Quaternion(...transform.rotation);
  const down = new Vector3(0, 0, -1);
  const scale = new Vector3(...transform.scale);
  const candidates = localAxes.map(axis => new Vector3(...axis).applyQuaternion(current));
  const normals = new Map<string, { normal: Vector3; area: number }>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  const sampleEvery = 9 * Math.max(1, Math.ceil(positions.length / 9 / 50_000));
  for (let i = 0; i < positions.length; i += sampleEvery) {
    a.fromArray(positions, i).multiply(scale);
    b.fromArray(positions, i + 3).multiply(scale).sub(a);
    c.fromArray(positions, i + 6).multiply(scale).sub(a);
    n.crossVectors(b, c);
    const area = n.length();
    if (area < 1e-8) continue;
    n.divideScalar(area);
    const key = n.toArray().map(value => Math.round(value * 50)).join(",");
    const group = normals.get(key);
    if (group) group.area += area;
    else normals.set(key, { normal: n.clone(), area });
  }
  for (const { normal } of [...normals.values()].sort((left, right) => right.area - left.area).slice(0, 8)) {
    candidates.push(normal.clone().applyQuaternion(current), normal.clone().negate().applyQuaternion(current));
  }
  const rotations = [current, ...candidates.map(axis => new Quaternion().setFromUnitVectors(axis, down).multiply(current))];
  const localTransform: Transform = { ...transform, translationMm: [0, 0, 0] };
  let best: { inside: boolean; contact: number; height: number; rotation: Quaternion } | undefined;
  for (const rotation of rotations) {
    const bounds = transformedBounds(positions, { ...localTransform, rotation: rotation.toArray() });
    const [width, depth, height] = bounds.getSize(n).toArray();
    const inside = width <= plate[0] + tolerance && depth <= plate[1] + tolerance && height <= plate[2] + tolerance;
    let contact = 0;
    for (let i = 0; i < positions.length; i += 9) {
      a.fromArray(positions, i).multiply(scale).applyQuaternion(rotation);
      b.fromArray(positions, i + 3).multiply(scale).applyQuaternion(rotation);
      c.fromArray(positions, i + 6).multiply(scale).applyQuaternion(rotation);
      if (Math.max(a.z, b.z, c.z) - bounds.min.z <= 0.01) {
        contact += Math.abs(b.sub(a).cross(c.sub(a)).z) * 0.5;
      }
    }
    if (!best || (inside && !best.inside) || (inside === best.inside &&
        (contact > best.contact + 0.01 || (Math.abs(contact - best.contact) <= 0.01 && height < best.height - 0.01)))) {
      best = { inside, contact, height, rotation };
    }
  }
  return best?.rotation ?? current;
}

export function placeObject(object: ObjectNode, plate: Vec3, placement: Placement, mesh?: MeshData): Transform {
  const points = pointsOf(object, mesh);
  const initial = object.transform;
  let rotation = new Quaternion(...initial.rotation);
  if (placement === "lay-flat") rotation = bestFlat(points, initial, plate);
  const turnAxis = placement === "turn-x" ? [1, 0, 0] : placement === "turn-y" ? [0, 1, 0] :
    placement === "turn-z" ? [0, 0, 1] : null;
  if (turnAxis) rotation.premultiply(new Quaternion().setFromAxisAngle(new Vector3(...turnAxis), Math.PI / 2));
  const candidate = { ...initial, rotation: rotation.normalize().toArray() };
  const bounds = transformedBounds(points, candidate);
  const translationMm: Vec3 = [...initial.translationMm];
  if (placement === "center") {
    const midpoint = bounds.getCenter(new Vector3());
    translationMm[0] += plate[0] / 2 - midpoint.x;
    translationMm[1] += plate[1] / 2 - midpoint.y;
  } else { translationMm[2] -= bounds.min.z; }
  requirePlacement(translationMm);
  return { ...candidate, translationMm };
}

export function placeObjectOnFace(object: ObjectNode, point: Vec3, outward: Vec3, mesh?: MeshData): Transform {
  const normal = new Vector3(...outward);
  if (object.role === "hole" || ![...point, ...outward].every(Number.isFinite) || normal.lengthSq() < 1e-12) {
    throw new Error("Choose a visible face on a solid object.");
  }
  const original = object.transform;
  const turn = new Quaternion().setFromUnitVectors(normal.normalize(), new Vector3(0, 0, -1));
  const rotation = turn.clone().multiply(new Quaternion(...original.rotation)).normalize().toArray();
  const transformed: Transform = { ...original, rotation };
  const pivot = new Vector3(...original.translationMm);
  const faceZ = new Vector3(...point).sub(pivot).applyQuaternion(turn).add(pivot).z;
  const bounds = transformedBounds(pointsOf(object, mesh), transformed);
  if (Math.abs(bounds.min.z - faceZ) > 0.0001) {
    throw new Error("This face cannot rest on the plate. Choose an outward face with the whole model above it.");
  }
  const translationMm: Vec3 = [...original.translationMm];
  translationMm[2] -= bounds.min.z;
  requirePlacement(translationMm);
  return { ...transformed, translationMm };
}

export function requirePlacement(translation: Vec3) {
  if (translation.some(value => !Number.isFinite(value) || Math.abs(value) > maxTranslationMm)) {
    throw new Error("The model is too large to move to this position. Reduce its size in Design and try again.");
  }
}
