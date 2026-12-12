export type DabblePoint = [number, number];
export type DabbleSketchItem = { cut?: boolean } & (
  { type: "rect"; x: number; y: number; w: number; h: number } |
  { type: "circle"; cx: number; cy: number; r: number } |
  { type: "poly"; pts: DabblePoint[] });
export type DabbleSketch = { items: DabbleSketchItem[]; sheet: number };

export const maxDabbleSketchItems = 128;
export const maxDabbleSketchPoints = 4096;
export const maxDabbleSketchCoordinate = 10000;
export const minDabbleSketchSize = 0.05;
export const dabbleSketchSheets = [60, 120, 240, 480];

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const coord = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= maxDabbleSketchCoordinate;
const size = (value: unknown): value is number => coord(value) && value >= minDabbleSketchSize;

export function isDabbleSketch(value: unknown): value is DabbleSketch {
  if (!record(value) || Object.keys(value).some(key => key !== "items" && key !== "sheet") ||
      !Array.isArray(value.items) || !value.items.length || value.items.length > maxDabbleSketchItems ||
      typeof value.sheet !== "number" || !dabbleSketchSheets.includes(value.sheet)) return false;
  let outlinePoints = 0;
  return value.items.every(item => {
    if (!record(item) || (item.cut !== undefined && typeof item.cut !== "boolean")) return false;
    const fields = Object.keys(item).filter(key => key !== "type" && key !== "cut");
    if (item.type === "rect") {
      outlinePoints += 4;
      return fields.length === 4 && coord(item.x) && coord(item.y) && size(item.w) && size(item.h) &&
        coord(item.x + item.w) && coord(item.y + item.h);
    }
    if (item.type === "circle") {
      if (!(fields.length === 3 && coord(item.cx) && coord(item.cy) && size(item.r))) return false;
      outlinePoints += circleSegments(item.r);
      return [item.cx - item.r, item.cx + item.r, item.cy - item.r, item.cy + item.r].every(coord);
    }
    if (item.type !== "poly" || fields.length !== 1 || !Array.isArray(item.pts) || item.pts.length < 3) return false;
    outlinePoints += item.pts.length;
    return outlinePoints <= maxDabbleSketchPoints && item.pts.every(point =>
      Array.isArray(point) && point.length === 2 && point.every(coord));
  }) && outlinePoints <= maxDabbleSketchPoints;
}

function circleSegments(radius: number) {
  return Math.max(24, Math.min(96, Math.round(radius * 6)));
}

// Sketch outlines follow DabbleCAD v2.0.0 (Apache-2.0).
export function dabbleSketchOutline(item: DabbleSketchItem): DabblePoint[] {
  if (item.type === "rect") {
    const { x, y, w, h } = item;
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  }
  if (item.type === "circle") {
    const count = circleSegments(item.r);
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2;
      return [item.cx + item.r * Math.cos(angle), item.cy + item.r * Math.sin(angle)];
    });
  }
  return item.pts;
}

export function importDabbleSketch(value: unknown) {
  if (!record(value)) throw new Error("Invalid sketch construction history.");
  const sketch = { items: value.items, sheet: value.sheet ?? 120 };
  if (!isDabbleSketch(sketch)) throw new Error("Invalid or oversized sketch construction history.");
  return { sketch, depth: value.depth, mode: value.mode, angle: value.angle };
}
