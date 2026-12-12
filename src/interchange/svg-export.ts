import { Quaternion, Vector3 } from "three";
import type { ObjectNode } from "../create/design";
import { cutoutPoints, maxSketchSize, outlinePoints, sketchBounds, type Point2 } from "../create/sketch";
import type { SvgRegionLoops } from "./svg";

const angleTolerance = 1e-6;

export function svgSketchLayout(objects: readonly ObjectNode[]) {
  if (!objects.length || objects.length > 64 || objects.some(object => object.source.kind !== "extrusion")) {
    throw new Error("Select 1 to 64 sketch extrusions to export as SVG.");
  }
  const up = new Vector3(0, 0, 1);
  const rotation = new Quaternion(...objects[0].transform.rotation);
  const normal = up.clone().applyQuaternion(rotation);
  const xAxis = new Vector3(1, 0, 0);
  const yAxis = new Vector3(0, 1, 0);
  // Flat sketches use the plate axes. For angled sketches, use the first sketch's plane.
  if (normal.clone().cross(up).length() > angleTolerance) {
    xAxis.applyQuaternion(rotation);
    yAxis.applyQuaternion(rotation);
  }

  const shapes: SvgRegionLoops[] = objects.map(object => {
    if (object.source.kind !== "extrusion") throw new Error("SVG export requires sketch extrusions.");
    const { sketch } = object.source;
    const { center } = sketchBounds(sketch.outline);
    const { translationMm, rotation, scale, mirroredX } = object.transform;
    const orientation = new Quaternion(...rotation);
    if (up.clone().applyQuaternion(orientation).cross(normal).length() > angleTolerance) {
      throw new Error("Select sketches on parallel workplanes to export them together.");
    }
    const point = new Vector3(), position = new Vector3(...translationMm);
    const project = ([x, y]: Point2): Point2 => {
      point.set((x - center[0]) * scale[0] * (mirroredX ? -1 : 1), (y - center[1]) * scale[1], 0);
      point.applyQuaternion(orientation).add(position);
      return [point.dot(xAxis), -point.dot(yAxis)];
    };
    return { outline: outlinePoints(sketch.outline).map(project),
      holes: sketch.cutouts.map(cutout => cutoutPoints(cutout).map(project)) };
  });

  const points = shapes.flatMap(shape => shape.outline);
  const min: Point2 = [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1]))];
  const max: Point2 = [Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
  const dimensionsMm: Point2 = [max[0] - min[0], max[1] - min[1]];
  if (dimensionsMm.some(size => !Number.isFinite(size) || size < 0.000001 || size > maxSketchSize + 1e-8)) {
    throw new Error("SVG export needs a measurable layout within 1,000 × 1,000 mm.");
  }
  const normalize = (points: Point2[]) => points.map(([x, y]): Point2 => [x - min[0], y - min[1]]);
  return { dimensionsMm, regions: shapes.map(({ outline, holes }) => ({ outline: normalize(outline), holes: holes.map(normalize) })) };
}

export function exportSketchSvg(objects: readonly ObjectNode[]): Uint8Array {
  const { dimensionsMm, regions } = svgSketchLayout(objects);
  const number = (value: number) => String(Number(value.toFixed(6)));
  const [width, height] = dimensionsMm.map(number);
  const loop = (vertices: Point2[]) => `M ${vertices.map(([x, y]) => `${number(x)} ${number(y)}`).join(" ")} Z`;
  const paths = regions.map(({ outline, holes }) =>
    `  <path fill-rule="evenodd" d="${[outline, ...holes].map(loop).join(" ")}"/>`);
  return new TextEncoder().encode([
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">`,
    ...paths, "</svg>", "",
  ].join("\n"));
}
