import type { Vec3 } from "./design";
import { maxSketchPoints, maxSketchSize, sketchIssue, type Point2 } from "./sketch";

export type Revolve = { profile: Point2[]; sweep: number; segments?: number; phase?: number };
export const minSweep = 5;
export const maxRadius = 500;
export const defaultRevolve = (): Revolve => ({
  profile: [[6, 0], [19, 0], [19, 4], [14, 4], [14, 20], [6, 20]], sweep: 360,
});

export function revolveIssue(revolve: Revolve): string | undefined {
  const { profile, sweep, segments, phase } = revolve;
  if (segments !== undefined && (sweep !== 360 || !Number.isInteger(segments) || segments < 3 || segments > 96) ||
      phase !== undefined && (segments === undefined || !Number.isFinite(phase) || phase < 0 || phase >= 360)) {
    return "Use a full turn for a faceted profile and enter valid segment settings.";
  }
  if (!Number.isInteger(sweep) || sweep < minSweep || sweep > 360) return "Enter a whole angle from 5° to 360°.";
  if (!Array.isArray(profile) || profile.some(point => !Array.isArray(point) || point.length !== 2 ||
      !point.every(Number.isFinite) || point[0] < 0 || point[0] > maxRadius || point[0] > 0 && point[0] < 0.1 ||
      point[1] < 0 || point[1] > maxSketchSize)) return "Keep radii on or to the right of the axis, and heights at zero or above.";
  const issue = sketchIssue({ outline: { kind: "polygon", points: profile }, cutouts: [], depth: 1 });
  if (issue) return issue;
  const onAxis = profile.flatMap((point, i) => point[0] === 0 ? [i] : []);
  if (onAxis.length && (onAxis.length !== 2 ||
      ((onAxis[1] - onAxis[0]) !== 1 && (onAxis[1] - onAxis[0]) !== profile.length - 1))) {
    return "Use one continuous edge along the axis, or leave a gap for a centre hole.";
  }
}

export function isRevolve(value: unknown): value is Revolve {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Revolve;
  return Array.isArray(candidate.profile) && candidate.profile.length <= maxSketchPoints && !revolveIssue(candidate);
}

export function revolveAngles(sweep: number, segments?: number, phase = 0) {
  if (segments !== undefined && sweep === 360) {
    return Array.from({ length: segments }, (_, index) => phase * Math.PI / 180 + index * 2 * Math.PI / segments);
  }
  const segmentEnds = [0, 90, 180, 270].filter(angle => angle < sweep).concat(sweep);
  const degrees = segmentEnds.slice(1).flatMap((end, i) => {
    const start = segmentEnds[i];
    const steps = Math.ceil((end - start) / 2.8125);
    return Array.from({ length: steps }, (_, j) => start + (end - start) * (j / steps));
  });
  if (sweep < 360) degrees.push(sweep);
  return degrees.map(value => value * Math.PI / 180);
}

export function revolveBounds({ profile, sweep, segments, phase }: Revolve) {
  const radii = profile.map(p => p[0]);
  const heights = profile.map(p => p[1]);
  const radial = [Math.min(...radii), Math.max(...radii)];
  const cosines = revolveAngles(sweep, segments, phase).map(Math.cos);
  const sines = revolveAngles(sweep, segments, phase).map(Math.sin);
  const xs = radial.flatMap(radius => [radius * Math.min(...cosines), radius * Math.max(...cosines)]);
  const ys = radial.flatMap(radius => [radius * Math.min(...sines), radius * Math.max(...sines)]);
  const min: Vec3 = [Math.min(...xs), Math.min(...ys), Math.min(...heights)];
  const max: Vec3 = [Math.max(...xs), Math.max(...ys), Math.max(...heights)];
  return { min, max,
    center: max.map((value, i) => (value + min[i]) / 2) as Vec3,
    size: max.map((value, i) => value - min[i]) as Vec3,
  };
}
