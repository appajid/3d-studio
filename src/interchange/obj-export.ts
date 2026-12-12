import { Vector3 } from "three";
import { maxCoordinate, type ObjectNode } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";

export const maxObjBytes = 32 * 1024 * 1024;
export const maxObjTriangles = 350_000;
export const objHeader = "# 3D Studio OBJ (millimetres, Z up)";

export function exportObj(objects: ObjectNode[], meshes: Record<string, MeshData>): Uint8Array {
  const lines = [objHeader];
  let vertexCount = 0, triangleCount = 0, length = objHeader.length + 1;
  const append = (line: string) => {
    length += line.length + 1;
    if (length > maxObjBytes) throw new Error("OBJ export exceeds the 32 MiB file limit.");
    lines.push(line);
  };
  for (const object of objects) {
    if (object.role === "hole") continue;
    const vertices = trianglePositions(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
    triangleCount += vertices.length / 9;
    if (triangleCount > maxObjTriangles) throw new Error("Export up to 350,000 OBJ triangles at a time.");
    const name = object.name.replace(/[\u0000-\u001f\u007f#\\]/g, " ").trim() || "Object";
    append(`o ${name}`);
    const matrix = objectMatrix(object.transform);
    const point = new Vector3();
    const indices = new Map<string, number>();
    const faces: string[] = [];
    for (let i = 0; i < vertices.length; i += 9) {
      const face: number[] = [];
      for (let corner = i; corner < i + 9; corner += 3) {
        point.fromArray(vertices, corner).applyMatrix4(matrix);
        const coordinates = point.toArray();
        if (coordinates.some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
          throw new Error("An object exceeds the supported OBJ coordinate range.");
        }
        const key = coordinates.map(value => String(Number(value.toPrecision(12)))).join(" ");
        let index = indices.get(key);
        if (index === undefined) {
          index = ++vertexCount;
          indices.set(key, index);
          append(`v ${key}`);
        }
        face.push(index);
      }
      faces.push(`f ${face.join(" ")}`);
    }
    faces.forEach(append);
  }
  if (!triangleCount) throw new Error("Add a solid before exporting an OBJ.");
  const bytes = new TextEncoder().encode(lines.join("\n") + "\n");
  if (bytes.byteLength > maxObjBytes) throw new Error("OBJ export exceeds the 32 MiB file limit.");
  return bytes;
}
