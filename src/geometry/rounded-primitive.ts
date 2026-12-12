import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Vec3 } from "../create/design";
import type { RoundedPrimitive } from "../create/rounded-primitive";

export function roundedPrimitiveGeometry(dimensions: Vec3, round: RoundedPrimitive) {
  const [width, depth, height] = round.basisMm;
  const radius = Math.max(0, Math.min(round.radiusMm, Math.min(width, depth, height) / 2 - 0.01));
  const geometry = round.sides === undefined
    ? roundedBox(round.basisMm, radius, round)
    : roundedColumn(round.basisMm, radius, round, round.sides);
  return geometry.scale(dimensions[0] / width, dimensions[1] / depth, dimensions[2] / height);
}

function roundedBox(size: Vec3, radius: number, { steps, chamfer }: RoundedPrimitive) {
  if (radius <= 0.01) return new BoxGeometry(...size);
  if (!chamfer) return new RoundedBoxGeometry(...size, steps, radius);
  const points: Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const corner = new Vector3(x * (size[0] / 2 - radius), y * (size[1] / 2 - radius), z * (size[2] / 2 - radius));
    [x, y, z].forEach((sign, axis) => points.push(corner.clone().setComponent(axis, corner.getComponent(axis) + sign * radius)));
  }
  return new ConvexGeometry(points);
}

function roundedColumn([width, depth, height]: Vec3, radius: number, { steps, phase = 0, chamfer }: RoundedPrimitive, sides: number) {
  const bevel = radius <= 0.001 ? 0 : radius;
  const section = bevel === 0 ? [[0, 0], [0, height]] : [];
  if (bevel) {
    const divisions = chamfer ? 1 : steps;
    for (let i = 0; i <= divisions; i++) {
      const angle = Math.PI * i / (2 * divisions);
      section.push([bevel * (1 - Math.sin(angle)), bevel * (1 - Math.cos(angle))]);
    }
    for (let i = divisions; i >= 0; i--) {
      const [inset, z] = section[i];
      section.push([inset, height - z]);
    }
  }
  const positions: number[] = [], indices: number[] = [];
  const angleAt = (index: number) => phase * Math.PI / 180 + index * 2 * Math.PI / sides;
  for (const [inset, z] of section) for (let side = 0; side < sides; side++) {
    const angle = angleAt(side);
    positions.push((width / 2 - inset) * Math.cos(angle), (depth / 2 - inset) * Math.sin(angle), z);
  }
  const topOffset = (section.length - 1) * sides;
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    for (let row = 0; row < section.length - 1; row++) {
      const a = row * sides + side, b = row * sides + next;
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
    if (side > 0 && side < sides - 1) indices.push(0, next, side, topOffset, topOffset + side, topOffset + next);
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
  geometry.computeBoundingBox();
  const center = geometry.boundingBox!.getCenter(new Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeVertexNormals();
  return geometry;
}
