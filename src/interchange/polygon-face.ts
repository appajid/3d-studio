import { ShapeUtils, Vector2, Vector3 } from "three";
import type { Vec3 } from "../create/design";

export function triangulatePolygon(face: number[], vertices: Vec3[], format: string): number[][] {
  if (face.length === 3) return [face];
  const normal = new Vector3(), a = new Vector3(), b = new Vector3(), cross = new Vector3();
  const origin = new Vector3(...vertices[face[0]]);
  for (let i = 1; i + 1 < face.length; i++) {
    a.fromArray(vertices[face[i]]).sub(origin);
    b.fromArray(vertices[face[i + 1]]).sub(origin);
    normal.add(cross.crossVectors(a, b));
  }
  const [x, y, z] = normal.toArray().map(Math.abs);
  const axis = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
  const contour = face.map(index => new Vector2(vertices[index][(axis + 1) % 3], vertices[index][(axis + 2) % 3]));
  const clockwise = ShapeUtils.isClockWise(contour);
  const area = Math.abs(ShapeUtils.area(contour));
  const triangles = ShapeUtils.triangulateShape(contour, []);
  if (!area || triangles.length !== face.length - 2) throw new Error(`The ${format} face could not be triangulated.`);
  let covered = 0;
  const mapped = triangles.map(triangle => {
    const signed = ShapeUtils.area(triangle.map(index => contour[index]));
    covered += Math.abs(signed);
    if ((signed < 0) !== clockwise) [triangle[1], triangle[2]] = [triangle[2], triangle[1]];
    return triangle.map(index => face[index]);
  });
  if (Math.abs(covered - area) > Math.max(1e-10, area * 1e-7)) throw new Error(`The ${format} face has a crossing boundary.`);
  return mapped;
}
