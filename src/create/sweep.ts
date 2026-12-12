import type { Vec3 } from "./design";
import type { Point2 } from "./sketch";

export type Sweep = {
  path: Point2[];
  profile: "circle" | "rectangle";
  width: number;
  height: number;
  wall: number;
  radius: number;
};
export const maxSweepPoints = 12;
export const maxSweepCoordinate = 500;
export const defaultSweep = (): Sweep => ({
  path: [[0, 0], [48, 0], [48, 35]], profile: "circle", width: 10, height: 10, wall: 1, radius: 12,
});
const add = (a: Point2, b: Point2, t = 1): Point2 => [a[0] + b[0] * t, a[1] + b[1] * t];
const distance = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const left = ([x, y]: Point2): Point2 => [-y, x];
const cross = ([x, y]: Point2, [u, v]: Point2) => x * v - y * u;
const dot = ([x, y]: Point2, [u, v]: Point2) => x * u + y * v;
type Segment = { start: Point2; end: Point2; direction: Point2; length: number };

function segments(path: Point2[]): Segment[] {
  return path.slice(1).map((end, i) => {
    const start = path[i], size = distance(start, end);
    return { start, end, length: size, direction: [(end[0] - start[0]) / size, (end[1] - start[1]) / size] };
  });
}
function bends(lines: Segment[], radius: number) {
  return lines.slice(1).map(({ direction: out }, i) => {
    const { end: point, direction: into } = lines[i];
    const angle = Math.atan2(cross(into, out), dot(into, out));
    const trim = radius * Math.tan(Math.abs(angle) / 2);
    const start = add(point, into, -trim);
    const center = add(start, left(into), Math.sign(angle) * radius);
    return { angle, trim, start, center, into, end: add(point, out, trim), out };
  });
}
function pointSegmentDistance(point: Point2, line: Segment) {
  const shift: Point2 = [point[0] - line.start[0], point[1] - line.start[1]];
  const projection = Math.max(0, Math.min(line.length, dot(shift, line.direction)));
  return distance(point, add(line.start, line.direction, projection));
}
function segmentDistance(a: Segment, b: Segment) {
  const side = (line: Segment, p: Point2) => cross(line.direction, [p[0] - line.start[0], p[1] - line.start[1]]);
  if (side(a, b.start) * side(a, b.end) < 0 && side(b, a.start) * side(b, a.end) < 0) return 0;
  return Math.min(pointSegmentDistance(a.start, b), pointSegmentDistance(a.end, b),
    pointSegmentDistance(b.start, a), pointSegmentDistance(b.end, a));
}
const range = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;

export function sweepIssue(sweep: Sweep): string | undefined {
  const { path, profile, width, height, radius, wall } = sweep;
  if (!Array.isArray(path) || path.length < 2 || path.length > maxSweepPoints ||
      path.some(p => !Array.isArray(p) || p.length !== 2 || !p.every(value => range(value, -maxSweepCoordinate, maxSweepCoordinate)))) {
    return "Enter 2 to 12 path points with X and Y between −500 and 500 mm.";
  }
  if ((profile !== "circle" && profile !== "rectangle") || !range(width, 0.5, 100) ||
      !range(height, 0.5, 100) || profile === "circle" && height !== width ||
      !range(radius, 0.5, 200) || !range(wall, 0, 49)) return "Enter a valid profile and bend radius.";
  if (wall !== 0 && (wall < 0.1 || 2 * wall > Math.min(width, height) - 0.2)) {
    return "Use zero for a solid section, or leave an opening at least 0.2 mm wide with walls at least 0.1 mm thick.";
  }
  const lines = segments(path);
  if (lines.some(line => line.length < 0.5)) return "Separate neighbouring path points by at least 0.5 mm.";
  if (lines.length > 1 && radius < width / 2 + 0.1) return "Use a bend radius at least 0.1 mm greater than half the profile width.";
  const corners = bends(lines, radius);
  if (corners.some(bend => Math.abs(bend.angle) < Math.PI / 180 || Math.abs(bend.angle) > 3 * Math.PI / 4 + 1e-9)) {
    return "Use turns between 1° and 135°. Remove extra points along a straight segment.";
  }
  if (lines.some((line, i) => line.length - (corners[i - 1]?.trim ?? 0) - (corners[i]?.trim ?? 0) < 0.2)) {
    return "Make the adjoining segments longer, or reduce the bend radius so the bends have room.";
  }
  const deviation = Math.max(0, ...corners.map(bend => radius * (1 - Math.cos(bend.angle / 2))));
  const separation = width + 2 * deviation + 0.1;
  if (lines.some((line, i) => lines.slice(i + 2).some(other => segmentDistance(line, other) < separation))) {
    return "Keep the path from crossing or passing too close to another segment.";
  }
}

export function isSweep(value: unknown): value is Sweep {
  return Boolean(value && typeof value === "object" && !sweepIssue(value as Sweep));
}

export function sweepStations(sweep: Sweep) {
  const lines = segments(sweep.path);
  const stations = [{ point: lines[0].start, normal: left(lines[0].direction) }];
  for (const bend of bends(lines, sweep.radius)) {
    const steps = Math.ceil(Math.abs(bend.angle) / (Math.PI / 36));
    const startAngle = Math.atan2(bend.into[1], bend.into[0]);
    stations.push({ point: bend.start, normal: left(bend.into) });
    for (let i = 1; i < steps; i++) {
      const angle = startAngle + bend.angle * i / steps;
      const normal = left([Math.cos(angle), Math.sin(angle)]);
      stations.push({ point: add(bend.center, normal, -Math.sign(bend.angle) * sweep.radius), normal });
    }
    stations.push({ point: bend.end, normal: left(bend.out) });
  }
  const last = lines[lines.length - 1];
  stations.push({ point: last.end, normal: left(last.direction) });
  return stations;
}

export function sweepBounds(sweep: Sweep) {
  const outline = sweepStations(sweep).flatMap(({ point, normal }) =>
    [add(point, normal, sweep.width / 2), add(point, normal, -sweep.width / 2)]);
  const x = outline.map(point => point[0]), y = outline.map(point => point[1]);
  const min: Vec3 = [Math.min(...x), Math.min(...y), -sweep.height / 2];
  const max: Vec3 = [Math.max(...x), Math.max(...y), sweep.height / 2];
  return {
    center: max.map((v, i) => (v + min[i]) / 2) as Vec3,
    size: max.map((v, i) => v - min[i]) as Vec3,
  };
}

export function sweepContour(profile: Sweep["profile"], width: number, height: number): Point2[] {
  const x = width / 2, y = height / 2;
  if (profile === "rectangle") return [[-x, -y], [x, -y], [x, y], [-x, y]];
  return Array.from({ length: 48 }, (_, i) => {
    const angle = i * Math.PI / 24;
    return [x * Math.cos(angle), y * Math.sin(angle)];
  });
}
