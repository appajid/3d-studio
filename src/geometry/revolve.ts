import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { revolveAngles, revolveBounds, type Revolve } from "../create/revolve";
import { signedSketchArea } from "../create/sketch";

export function revolveGeometry(revolve: Revolve) {
  const profile = signedSketchArea(revolve.profile) > 0 ? revolve.profile : [...revolve.profile].reverse();
  const [x, y, z] = revolveBounds(revolve).center;
  const full = revolve.sweep === 360;
  const positions: number[] = [], indices: number[] = [];
  function vertex(radius: number, height: number, angle: number) {
    const id = positions.length / 3;
    positions.push(radius * Math.cos(angle) - x, radius * Math.sin(angle) - y, height - z);
    return id;
  }
  const axis = profile.map(([radius, height]) => radius === 0 ? vertex(0, height, 0) : undefined);
  const rings = revolveAngles(revolve.sweep, revolve.segments, revolve.phase).map(angle => profile.map(([radius, height], i) => axis[i] ?? vertex(radius, height, angle)));
  function triangle(a: number, b: number, c: number) {
    if (a !== b && b !== c && c !== a) indices.push(a, b, c);
  }
  for (let row = 0; row < rings.length - (full ? 0 : 1); row++) {
    const start = rings[row], end = rings[(row + 1) % rings.length];
    for (let i = 0; i < profile.length; i++) {
      const j = (i + 1) % profile.length;
      triangle(start[i], end[i], end[j]);
      triangle(start[i], end[j], start[j]);
    }
  }
  if (!full) {
    const first = rings[0], last = rings[rings.length - 1];
    for (const [a, b, c] of ShapeUtils.triangulateShape(profile.map(point => new Vector2(...point)), [])) {
      const [next, end] = signedSketchArea([profile[a], profile[b], profile[c]]) > 0 ? [b, c] : [c, b];
      triangle(first[a], first[next], first[end]);
      triangle(last[a], last[end], last[next]);
    }
  }
  const indexed = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeVertexNormals();
  return geometry;
}
