import { BufferGeometry, Float32BufferAttribute } from "three";
import { partDimensions, type Part } from "../create/parts";
import { cutoutPoints, type Point2 } from "../create/sketch";
import { profileGeometry } from "./extrusion";

function semicircle(cx: number, cy: number, radius: number, leftToRight: boolean): Point2[] {
  const points: Point2[] = [[cx - radius, cy]];
  for (let i = 1; i < 48; i++) {
    const angle = Math.PI + i * Math.PI / 48;
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  points.push([cx + radius, cy]);
  return leftToRight ? points : points.reverse();
}

export function wallHookGeometry(values: Part["values"]) {
  const { width, height, reach, thickness, tip, hole, holes } = values;
  const inner = reach / 2;
  const outer = inner + thickness;
  const transition = outer;
  const [, totalHeight, projection] = partDimensions({ kind: "wallHook", values });
  const arm = semicircle(outer, transition, outer, true);
  if (tip > 0) arm.push([projection, transition + tip], [projection - thickness, transition + tip]);
  arm.push(...semicircle(outer, transition, inner, false));
  const hook = profileGeometry(arm, [], width, [0, 0]).rotateY(-Math.PI / 2);

  const margin = hole / 2 + 1;
  const cutouts = hole === 0 ? [] : Array.from({ length: holes }, (_, index) => {
    const y = holes === 1 ? (transition + height) / 2
      : transition + margin + (height - transition - 2 * margin) * index / (holes - 1);
    return cutoutPoints({ kind: "circle", diameter: hole, center: [0, y] });
  });
  const plate = profileGeometry([[-width / 2, transition], [width / 2, transition],
    [width / 2, height], [-width / 2, height]], cutouts, thickness, [0, 0], true);
  const platePoints = plate.getAttribute("position");
  for (let i = 0; i < platePoints.count; i++) platePoints.setZ(i, platePoints.getZ(i) < 0 ? 0 : thickness);

  // The curved arm and mounting plate meet on the same rectangular face.
  // Removing both copies leaves one continuous boundary, including the screw bores.
  const points: number[] = [], seam = Math.fround(transition);
  for (const shape of [hook, plate]) {
    const vertices = shape.getAttribute("position");
    for (let i = 0; i < vertices.count; i += 3) {
      const atJoint = [i, i + 1, i + 2].every(vertex => vertices.getY(vertex) === seam &&
        vertices.getZ(vertex) >= -0.000001 && vertices.getZ(vertex) <= thickness + 0.000001);
      if (atJoint) continue;
      for (let v = i; v < i + 3; v++) points.push(vertices.getX(v), vertices.getY(v) - totalHeight / 2, vertices.getZ(v) - projection / 2);
    }
    shape.dispose();
  }
  const mesh = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
  mesh.computeVertexNormals();
  return mesh;
}

export function snapClipGeometry(values: Part["values"]) {
  const { length, width, thickness, hook, ramp, land, base, rise } = values;
  const [, , height] = partDimensions({ kind: "snapClip", values });
  const latch = length - ramp - land;
  const outline: Point2[] = [[-base, 0], [length, 0], [length, thickness],
    [length - ramp, thickness + hook], [latch, thickness + hook], [latch, thickness]];
  if (base > 0 && rise > 0) outline.push([0, thickness], [0, thickness + rise]);
  outline.push([-base, thickness + (base > 0 ? rise : 0)]);
  return profileGeometry(outline, [], width, [(length - base) / 2, height / 2]).rotateX(Math.PI / 2);
}
