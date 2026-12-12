import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { cutoutPoints, outlinePoints, signedSketchArea, sketchBounds, type Point2, type Sketch } from "../create/sketch";

function winding(points: Point2[], counterclockwise: boolean) {
  return (signedSketchArea(points) > 0) === counterclockwise ? points : [...points].reverse();
}

export function extrusionGeometry(sketch: Sketch) {
  return profileGeometry(outlinePoints(sketch.outline), sketch.cutouts.map(cutoutPoints), sketch.depth,
    sketchBounds(sketch.outline).center, sketch.outline.kind === "svg" || sketch.cutouts.some(cutout => cutout.kind === "polygon"));
}

export function profileGeometry(outline: Point2[], cutouts: Point2[][], depth: number, [x, y]: Point2,
  preserveCapEdges = false) {
  const outer = winding(outline, true);
  const holes = cutouts.map(cutout => winding(cutout, false));
  const loops = [outer, ...holes];
  const points = loops.flat();
  const half = depth / 2;
  const positions = [-half, half].flatMap(z => points.flatMap(point => [point[0] - x, point[1] - y, z]));
  const vectorize = (loop: Point2[]) => loop.map(point => new Vector2(...point));
  const count = points.length;
  const indices: number[] = [];
  function capFace(a: number, b: number, c: number) {
    indices.push(a, c, b, a + count, b + count, c + count);
  }
  function edgeVertices(a: number, b: number) {
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
    const along = points.flatMap(([px, py], index) => {
      if (index === a || index === b) return [];
      const u = ((px - ax) * dx + (py - ay) * dy) / length;
      const area = (px - ax) * dy - (py - ay) * dx;
      return u > 1e-10 && u < 1 - 1e-10 && Math.abs(area) <= 1e-10 * Math.sqrt(length) ? [{ index, u }] : [];
    });
    return [a, ...along.sort((first, second) => first.u - second.u).map(vertex => vertex.index)];
  }
  for (const [a, b, c] of ShapeUtils.triangulateShape(vectorize(outer), holes.map(vectorize))) {
    const area = signedSketchArea([points[a], points[b], points[c]]);
    const [second, third] = area > 0 ? [b, c] : [c, b];
    if (!preserveCapEdges) { capFace(a, second, third); continue; }
    if (Math.abs(area) < 1e-10) continue;
    const border = [...edgeVertices(a, second), ...edgeVertices(second, third), ...edgeVertices(third, a)];
    if (border.length === 3) { capFace(a, second, third); continue; }
    // Earcut can bridge multiple aligned cutouts with a long edge. Split both
    // caps at its intermediate vertices so each cap edge matches the wall.
    const centerX = (points[a][0] + points[b][0] + points[c][0]) / 3 - x;
    const centerY = (points[a][1] + points[b][1] + points[c][1]) / 3 - y;
    const center = positions.length / 3;
    positions.push(centerX, centerY, -half, centerX, centerY, half);
    border.forEach((start, i) => {
      const end = border[(i + 1) % border.length];
      indices.push(center, end, start, center + 1, start + count, end + count);
    });
  }
  let offset = 0;
  for (const loop of loops) {
    loop.forEach((_, i) => {
      const a = offset + i, b = offset + (i + 1) % loop.length;
      indices.push(a, b, b + count, a, b + count, a + count);
    });
    offset += loop.length;
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
  // Keep the cap and wall shading distinct even though they share the same exact contour.
  const visual = geometry.toNonIndexed();
  visual.computeVertexNormals();
  geometry.dispose();
  return visual;
}
