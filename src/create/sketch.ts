import type { Vec3 } from "./design";

export type Point2 = [number, number];
export type SketchOutline =
  | { kind: "circle"; diameter: number }
  | { kind: "rectangle"; width: number; length: number }
  | { kind: "bracket"; width: number; length: number; legX: number; legY: number }
  | { kind: "polygon" | "freehand" | "svg"; points: Point2[] };
export type SketchCutout =
  | { kind: "circle"; center: Point2; diameter: number }
  | { kind: "rectangle"; center: Point2; width: number; length: number }
  | { kind: "polygon"; points: Point2[] };
export type Sketch = { outline: SketchOutline; cutouts: SketchCutout[]; depth: number; centered?: true };

export const maxSketchSize = 1000;
export const minSketchSize = 0.1;
export const maxSketchPoints = 24;
export const maxFreehandPoints = 128;
export const maxFreehandSamples = 4096;
export const maxSketchCutouts = 12;
const clearance = 0.05;
const epsilon = 1e-8;
export const defaultSketch = (): Sketch => ({
  outline: { kind: "rectangle", width: 60, length: 40 }, cutouts: [], depth: 5,
});

export function outlinePoints(outline: SketchOutline): Point2[] {
  if ("points" in outline) return outline.points;
  if (outline.kind === "circle") return cutoutPoints({ ...outline, center: [outline.diameter / 2, outline.diameter / 2] });
  const { width, length } = outline;
  if (outline.kind === "rectangle") return [[0, 0], [width, 0], [width, length], [0, length]];
  return [[0, 0], [width, 0], [width, outline.legY], [outline.legX, outline.legY], [outline.legX, length], [0, length]];
}

export function cutoutPoints(cutout: SketchCutout): Point2[] {
  if (cutout.kind === "polygon") return cutout.points;
  const [x, y] = cutout.center;
  if (cutout.kind === "circle") return Array.from({ length: 64 }, (_, index) => {
    const angle = index * Math.PI / 32;
    return [x + Math.cos(angle) * cutout.diameter / 2, y + Math.sin(angle) * cutout.diameter / 2];
  });
  const w = cutout.width / 2, h = cutout.length / 2;
  return [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
}

export function sketchBounds(outline: SketchOutline) {
  const points = outlinePoints(outline);
  const x = points.map(point => point[0]), y = points.map(point => point[1]);
  const min: Point2 = [Math.min(...x), Math.min(...y)];
  const max: Point2 = [Math.max(...x), Math.max(...y)];
  return { min, max, center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2] as Point2 };
}
export function sketchDimensions(sketch: Sketch): Vec3 {
  const { min, max } = sketchBounds(sketch.outline);
  return [max[0] - min[0], max[1] - min[1], sketch.depth];
}

const scalar = (n: unknown, min = minSketchSize): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= maxSketchSize;
const validPoint = (p: unknown): p is Point2 =>
  Array.isArray(p) && p.length === 2 && p.every(n => scalar(n, 0));
const objectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function isSketch(value: unknown): value is Sketch {
  if (!objectRecord(value) || !scalar(value.depth) || (value.centered !== undefined && value.centered !== true) || !objectRecord(value.outline) ||
      !Array.isArray(value.cutouts) || value.cutouts.length > maxSketchCutouts) return false;
  const outline = value.outline;
  if (outline.kind === "polygon" || outline.kind === "freehand" || outline.kind === "svg") {
    const limit = outline.kind === "polygon" ? maxSketchPoints : maxFreehandPoints;
    if (!Array.isArray(outline.points) || outline.points.length < 3 ||
        outline.points.length > limit || !outline.points.every(validPoint)) return false;
  } else if (outline.kind === "circle") {
    if (!scalar(outline.diameter)) return false;
  } else if ((outline.kind !== "rectangle" && outline.kind !== "bracket") ||
      !scalar(outline.width) || !scalar(outline.length) ||
      (outline.kind === "bracket" && (!scalar(outline.legX) || !scalar(outline.legY)))) return false;
  return value.cutouts.every(cutout => objectRecord(cutout) &&
    (cutout.kind === "polygon" ? Array.isArray(cutout.points) && cutout.points.length >= 3 &&
      cutout.points.length <= maxFreehandPoints && cutout.points.every(validPoint)
      : validPoint(cutout.center) && ((cutout.kind === "circle" && scalar(cutout.diameter)) ||
        (cutout.kind === "rectangle" && scalar(cutout.width) && scalar(cutout.length)))));

}

const cross = (a: Point2, b: Point2, c: Point2) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const length = (a: Point2, b: Point2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const edges = (p: Point2[]) => p.map((point, i) => [point, p[(i + 1) % p.length]] as [Point2, Point2]);

export function signedSketchArea(points: Point2[]) {
  return edges(points).reduce((area, [a, b]) => area + a[0] * b[1] - a[1] * b[0], 0) / 2;
}
function pointSegmentDistance(p: Point2, a: Point2, b: Point2) {
  const sx = b[0] - a[0], sy = b[1] - a[1];
  const d = sx * sx + sy * sy;
  const t = d ? Math.max(0, Math.min(1, ((p[0] - a[0]) * sx + (p[1] - a[1]) * sy) / d)) : 0;
  return Math.hypot(p[0] - a[0] - sx * t, p[1] - a[1] - sy * t);
}
function simplifyFreehand(points: Point2[], tolerance: number) {
  const keep = new Set([0, points.length - 1]);
  const pending = [[0, points.length - 1]];
  while (pending.length) {
    const [first, last] = pending.pop()!;
    let farthest = tolerance;
    let split = first;
    for (let i = first + 1; i < last; i++) {
      const distance = pointSegmentDistance(points[i], points[first], points[last]);
      if (distance > farthest) {
        farthest = distance;
        split = i;
      }
    }
    if (split !== first) {
      keep.add(split);
      pending.push([first, split], [split, last]);
    }
  }
  return points.filter((_, i) => keep.has(i)).slice(0, -1);
}

export function freehandOutline(samples: readonly Point2[], toleranceMm: number): { kind: "freehand"; points: Point2[] } {
  if (samples.length > maxFreehandSamples || !samples.every(validPoint) ||
      !Number.isFinite(toleranceMm) || toleranceMm <= 0) {
    throw new Error("Draw the outline within the workplane.");
  }
  const points: Point2[] = [];
  for (const sample of samples) {
    const point: Point2 = [Math.round(sample[0] * 100) / 100, Math.round(sample[1] * 100) / 100];
    const previous = points.at(-1);
    if (!previous || length(previous, point) >= minSketchSize) points.push(point);
  }
  if (points.length > 1 && length(points[0], points.at(-1)!) < minSketchSize) points.pop();
  if (points.length < 3) throw new Error("Draw an outline with at least three corners or curved points.");

  points.push(points[0]);
  let tolerance = Math.max(minSketchSize, toleranceMm);
  let reduced = simplifyFreehand(points, tolerance);
  while (reduced.length > maxFreehandPoints) {
    tolerance *= 1.35;
    reduced = simplifyFreehand(points, tolerance);
  }
  const outline = { kind: "freehand", points: reduced } as const;
  const issue = sketchIssue({ outline, cutouts: [], depth: 1 });
  if (issue) throw new Error(issue);
  return outline;
}

function segmentsNear([a, b]: [Point2, Point2], [c, d]: [Point2, Point2]) {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return (abC * abD < 0 && cdA * cdB < 0) ||
    Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
      pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b)) < clearance;
}
function inside(p: Point2, boundary: Point2[]) {
  let hit = false;
  for (const [a, b] of edges(boundary)) {
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

function loopIssue(outer: Point2[]): string | undefined {
  const outerEdges = edges(outer);
  if (outerEdges.some(([a, b], i) => length(a, b) < minSketchSize - epsilon ||
      Math.abs(cross(a, b, outer[(i + 2) % outer.length])) < epsilon)) {
    return "Give every edge a measurable length and remove points on straight segments.";
  }
  if (outerEdges.some((edge, i) => outerEdges.slice(i + 2).some((other, j) =>
    (i > 0 || j + i + 2 < outerEdges.length - 1) && segmentsNear(edge, other))) ||
      Math.abs(signedSketchArea(outer)) < epsilon) return "The outline must form a single loop with no crossing or touching edges.";
}

export function sketchIssue(sketch: Sketch): string | undefined {
  if (!isSketch(sketch)) return "Use at least three outline points and enter valid sketch sizes.";
  const outline = sketch.outline;
  if (outline.kind === "bracket" && (outline.width - outline.legX < minSketchSize - epsilon ||
    outline.length - outline.legY < minSketchSize - epsilon)) return "Each leg must be thinner than the matching outer dimension.";
  const outer = outlinePoints(outline);
  const issue = outline.kind === "circle" ? undefined : loopIssue(outer);
  if (issue) return issue;
  const outerEdges = edges(outer);
  const holes = sketch.cutouts.map(cutoutPoints);
  const holeEdges = holes.map(edges);
  for (let i = 0; i < holes.length; i++) {
    const hole = holes[i];
    if (sketch.cutouts[i].kind === "polygon" && loopIssue(hole)) return `Cutout ${i + 1} must form a single closed loop.`;
    if (!inside(hole[0], outer) || holeEdges[i].some(edge => outerEdges.some(other => segmentsNear(edge, other)))) {
      return `Cutout ${i + 1} must fit completely inside the outline with at least 0.05 mm clearance.`;
    }
    for (let j = 0; j < i; j++) {
      if (inside(hole[0], holes[j]) || inside(holes[j][0], hole) ||
          holeEdges[i].some(edge => holeEdges[j].some(other => segmentsNear(edge, other)))) {
        return `Cutouts ${j + 1} and ${i + 1} must be at least 0.05 mm apart.`;
      }
    }
  }
}
