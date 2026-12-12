import type { Vec3 } from "./design";

export type RulerPoint = { point: Vec3; kind: "vertex" | "surface" | "grid" | "workplane" };
export type RulerPoints = { start?: RulerPoint; end?: RulerPoint };
export type ScreenPoint = { x: number; y: number };

export function recordRulerPoint(points: RulerPoints, point: RulerPoint, keepStart: boolean): RulerPoints {
  if (!points.start || (points.end && !keepStart)) return { start: point };
  return { start: points.start, end: point };
}

export function rulerMeasurement(start: Vec3, end: Vec3) {
  const delta: Vec3 = [end[0] - start[0], end[1] - start[1], end[2] - start[2]];
  return { delta, distance: Math.hypot(...delta) };
}

export function closestRulerVertex(cursor: ScreenPoint, vertices: { point: Vec3; screen: ScreenPoint }[],
  radius: number): Vec3 | undefined {
  let nearest: Vec3 | undefined;
  let limit = radius ** 2;
  for (const { point, screen } of vertices) {
    const distance = (screen.x - cursor.x) ** 2 + (screen.y - cursor.y) ** 2;
    if (distance <= limit && (distance < limit || !nearest)) {
      nearest = point;
      limit = distance;
    }
  }
  return nearest;
}
