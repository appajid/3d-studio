import { BufferGeometry, Float32BufferAttribute } from "three";
import { hingeBarrelRadius, type Part } from "../create/parts";
import { cutoutPoints, type Point2 } from "../create/sketch";
import type { Vec3 } from "../create/design";
import { profileGeometry } from "./extrusion";
import { revolveGeometry } from "./revolve";

export function hingeLeafGeometry(p: Part["values"], side: 0 | 1) {
  const radius = hingeBarrelRadius(p);
  const half = p.thickness / 2;
  const joint = radius + half;
  const tip = joint + p.leaf;
  const centerX = (tip - radius) / 2;
  const span = p.span;
  const pitch = (span + p.gap) / p.knuckles;
  const bands = Array.from({ length: p.knuckles }, (_, index) => ({
    start: index * pitch, end: index === p.knuckles - 1 ? span : (index + 1) * pitch - p.gap,
  })).filter((_, index) => index % 2 === side);
  const arcStart = Math.asin(half / radius);
  const arcEnd = 2 * Math.PI - arcStart;
  const root = Math.sqrt(radius ** 2 - half ** 2);
  const arc: Point2[] = Array.from({ length: 96 }, (_, index) => index * Math.PI / 48)
    .filter(angle => angle > arcStart + 1e-8 && angle < arcEnd - 1e-8)
    .map(angle => [radius * Math.cos(angle), radius * Math.sin(angle)]);
  const silhouette: Point2[] = [[joint, half], [root, half], ...arc, [root, -half], [joint, -half]];
  const bore = cutoutPoints({ kind: "circle", center: [0, 0], diameter: p.pin + 2 * p.clearance });
  const points: number[] = [];
  function append([x, y, z]: Vec3) { points.push(x - centerX, y, z - span / 2); }

  // A barrel meets the leaf on a rectangular tab. Each component contributes
  // only its exposed faces at the joint.
  for (const { start, end } of bands) {
    const patch = profileGeometry(silhouette, [bore], end - start, [0, 0], true);
    const vertices = patch.getAttribute("position");
    for (let i = 0; i < vertices.count; i += 3) {
      const indices = [i, i + 1, i + 2];
      if (indices.every(vertex => vertices.getX(vertex) === Math.fround(joint))) continue;
      for (const vertex of indices) {
        const x = vertices.getX(vertex) === Math.fround(joint) ? joint : vertices.getX(vertex);
        append([x, vertices.getY(vertex), vertices.getZ(vertex) < 0 ? start : end]);
      }
    }
    patch.dispose();
  }

  const cuts = [...new Set([0, span, ...bands.flatMap(({ start, end }) => [start, end])])].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i], end = cuts[i + 1];
    const coupled = bands.some(band => band.start === start && band.end === end);
    const corners: Vec3[] = [[joint, -half, start], [tip, -half, start], [tip, half, start], [joint, half, start],
      [joint, -half, end], [tip, -half, end], [tip, half, end], [joint, half, end]];
    const faces = [
      1, 2, 6, 1, 6, 5,
      0, 1, 5, 0, 5, 4,
      3, 7, 6, 3, 6, 2,
      ...(!coupled ? [0, 4, 7, 0, 7, 3] : []),
      ...(start === 0 ? [0, 2, 1, 0, 3, 2] : []),
      ...(end === span ? [4, 5, 6, 4, 6, 7] : []),
    ];
    faces.forEach(vertex => append(corners[vertex]));
  }
  const surface = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
  surface.computeVertexNormals();
  return surface;
}

export function hingePinGeometry({ pin, span, headDiameter, headHeight }: Part["values"]) {
  return revolveGeometry({ sweep: 360, profile: [[0, 0], [pin / 2, 0], [pin / 2, span],
    [headDiameter / 2, span], [headDiameter / 2, span + headHeight], [0, span + headHeight]] });
}
