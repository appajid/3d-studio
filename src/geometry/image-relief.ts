import { reliefSampleLimit, type ReliefMap } from "../create/image-relief";
import type { ObjectNode, Vec3 } from "../create/design";
import { exportStl, parseStl } from "./mesh";

export function buildImageRelief({ columns, rows, levels }: ReliefMap, width: number, depth: number, base: number, rise: number) {
  if (![width, depth, base, rise].every(value => Number.isFinite(value) && value >= 0.1 && value <= 1000) ||
      !Number.isInteger(columns) || !Number.isInteger(rows) || Math.min(columns, rows) < 2 ||
      Math.max(columns, rows) > reliefSampleLimit || levels.length !== columns * rows ||
      !levels.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new Error("Enter valid relief dimensions and image heights.");
  }
  const perimeter = 2 * (columns + rows - 2);
  const positions = new Float32Array(((columns - 1) * (rows - 1) * 4 + perimeter * 2) * 9);
  const height = base + rise;
  const vertices = new Float32Array(columns * rows * 3);
  for (let i = 0; i < levels.length; i++) {
    vertices[i * 3] = ((i % columns) / (columns - 1) - 0.5) * width;
    vertices[i * 3 + 1] = (0.5 - Math.floor(i / columns) / (rows - 1)) * depth;
    vertices[i * 3 + 2] = base + levels[i] * rise - height / 2;
  }
  let cursor = 0;
  function vertex(index: number, top: boolean) {
    const at = index * 3;
    positions[cursor++] = vertices[at];
    positions[cursor++] = vertices[at + 1];
    positions[cursor++] = top ? vertices[at + 2] : -height / 2;
  }
  function cap(a: number, b: number, c: number, top: boolean) {
    vertex(a, top); vertex(b, top); vertex(c, top);
  }
  function wall(a: number, b: number) {
    vertex(b, true); vertex(a, true); vertex(a, false);
    vertex(b, true); vertex(a, false); vertex(b, false);
  }
  for (let row = 0; row < rows - 1; row++) for (let column = 0; column < columns - 1; column++) {
    const nw = row * columns + column, ne = nw + 1, sw = nw + columns, se = sw + 1;
    cap(nw, sw, se, true); cap(nw, se, ne, true);
    cap(nw, se, sw, false); cap(nw, ne, se, false);
  }
  const south = (rows - 1) * columns, east = columns - 1;
  for (let i = 0; i < east; i++) { wall(i + 1, i); wall(south + i, south + i + 1); }
  for (let i = 0; i < south; i += columns) { wall(i, i + columns); wall(i + columns + east, i + east); }
  const assetPath = "image-relief";
  const dimensionsMm: Vec3 = [width, depth, height];
  const relief: ObjectNode = { id: assetPath, name: "Image relief", plateId: "",
    source: { kind: "mesh", assetPath, dimensionsMm },
    transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const bytes = exportStl([relief], { [assetPath]: { positions, dimensionsMm } });
  return { bytes, mesh: parseStl(bytes) };
}
