import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { sweepBounds, sweepContour, sweepStations, type Sweep } from "../create/sweep";
import { signedSketchArea } from "../create/sketch";

export function sweepGeometry(sweep: Sweep) {
  const { profile, width, height, wall } = sweep;
  const stations = sweepStations(sweep);
  const { center } = sweepBounds(sweep);
  const outer = sweepContour(profile, width, height);
  const holes = wall ? [sweepContour(profile, width - 2 * wall, height - 2 * wall).reverse()] : [];
  const loops = [outer, ...holes], section = loops.flat();
  const positions = stations.flatMap(({ point, normal }) => section.flatMap(([u, v]) =>
    [point[0] + normal[0] * u - center[0], point[1] + normal[1] * u - center[1], v]));
  const indices: number[] = [];
  const count = section.length;
  for (let row = 0; row < stations.length - 1; row++) {
    const a = row * count, b = a + count;
    let offset = 0;
    for (const loop of loops) {
      loop.forEach((_, i) => {
        const from = offset + i, to = offset + (i + 1) % loop.length;
        indices.push(a + from, a + to, b + to, a + from, b + to, b + from);
      });
      offset += loop.length;
    }
  }
  const vectorize = (loop: typeof outer) => loop.map(point => new Vector2(...point));
  const last = (stations.length - 1) * count;
  for (const [a, b, c] of ShapeUtils.triangulateShape(vectorize(outer), holes.map(vectorize))) {
    const [next, end] = signedSketchArea([section[a], section[b], section[c]]) > 0 ? [b, c] : [c, b];
    indices.push(a, end, next, last + a, last + next, last + end);
  }
  const indexed = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeVertexNormals();
  return geometry;
}
