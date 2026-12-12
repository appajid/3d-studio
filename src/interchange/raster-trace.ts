import { signedSketchArea, type Point2 } from "../create/sketch";
import { svgRegions, type SvgRegionLoops } from "./svg";
import type { RasterFrame } from "./raster";

const maxBoundaryEdges = 35_000;
const maxContours = 256;

function contains([x, y]: Point2, points: Point2[]) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function traceRaster(pixels: Uint8ClampedArray, width: number, height: number, frame?: RasterFrame) {
  const count = width * height;
  const alpha = pixels.some((value, offset) => offset % 4 === 3 && value < 128);
  const filled = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const offset = i * 4;
    const value = alpha ? pixels[offset + 3] >= 128 :
      0.2126 * pixels[offset] + 0.7152 * pixels[offset + 1] + 0.0722 * pixels[offset + 2] < 128;
    filled[i] = Number(value);
  }
  const stride = width + 1;
  const edgeMap = new Map<number, number>();
  const unit = [1, stride, -1, -stride];
  function add(start: number, direction: number) {
    if (edgeMap.size >= maxBoundaryEdges) throw new Error("This image has too many outline edges. Choose a simpler silhouette.");
    edgeMap.set(start * 4 + direction, start + unit[direction]);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const pixel = y * width + x;
    if (!filled[pixel]) continue;
    const corner = y * stride + x;
    if (!y || !filled[pixel - width]) add(corner, 0);
    if (x === width - 1 || !filled[pixel + 1]) add(corner + 1, 1);
    if (y === height - 1 || !filled[pixel + width]) add(corner + stride + 1, 2);
    if (!x || !filled[pixel - 1]) add(corner + stride, 3);
  }
  const outlines: { area: number; region: SvgRegionLoops }[] = [];
  const holes: Point2[][] = [];
  const point = (id: number): Point2 => [id % stride, Math.floor(id / stride)];
  for (const first of edgeMap.keys()) {
    if (outlines.length + holes.length >= maxContours) throw new Error("This image has too many silhouettes.");
    const start = Math.floor(first / 4);
    const initialDirection = first % 4;
    let direction = initialDirection, current = start;
    const loop: Point2[] = [];
    do {
      const key = current * 4 + direction;
      const next = edgeMap.get(key)!;
      edgeMap.delete(key);
      if (next === start) {
        if (direction !== initialDirection) loop.push(point(start));
        break;
      }
      // Follow the filled pixel on the right. At a diagonal touch, close the nearer loop.
      const turn = [1, 0, 3].map(change => (direction + change) % 4)
        .find(candidate => edgeMap.has(next * 4 + candidate));
      if (turn === undefined) throw new Error("The image outline could not be traced.");
      if (turn !== direction) loop.push(point(next));
      current = next;
      direction = turn;
    } while (true);
    const area = signedSketchArea(loop);
    if (area > 0) outlines.push({ area, region: { outline: loop, holes: [] } });
    else if (area < 0) holes.push(loop);
  }
  if (!outlines.length) throw new Error("No silhouette found. Use a transparent-background image or dark artwork on a light background.");
  for (const hole of holes) {
    const owner = outlines.filter(({ region }) => contains(hole[0], region.outline)).sort((a, b) => a.area - b.area)[0];
    if (!owner) throw new Error("An image cutout could not be assigned to a silhouette.");
    owner.region.holes.push(hole);
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { region } of outlines) for (const [x, y] of region.outline) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const mmPerPixel = frame ? 1 / frame.pixelsPerMm : 100 / Math.max(maxX - minX, maxY - minY, 1);
  const regions = outlines.map(({ region }) => region);
  const profiles = svgRegions(regions, [mmPerPixel, mmPerPixel], 0, "Image");
  const placement: Point2 | undefined = frame ? [frame.x + minX * mmPerPixel, frame.y - maxY * mmPerPixel] : undefined;
  return { profiles, placement };
}
