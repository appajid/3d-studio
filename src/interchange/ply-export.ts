import { Vector3 } from "three";
import { maxCoordinate, type ObjectNode, type Vec3 } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";
import { maxPlyBytes, maxPlyTriangles, plyExportHeader, plyObjectComment } from "./ply";

export function exportPly(objects: ObjectNode[], meshes: Record<string, MeshData>): Uint8Array {
  const points: Vec3[] = [], indices: number[] = [], comments: string[] = [];
  const point = new Vector3();
  for (const object of objects) {
    if (object.role === "hole") continue;
    const positions = trianglePositions(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
    if (!positions.length) continue;
    if (indices.length + positions.length / 3 > maxPlyTriangles * 3) throw new Error("Export up to 350,000 PLY triangles at a time.");
    const matrix = objectMatrix(object.transform);
    const lookup = new Map<string, number>();
    const name = JSON.stringify(object.name).replace(/[\u007f-\uffff]/g, character =>
      "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
    comments.push(`comment ${plyObjectComment} ${positions.length / 9} ${name}`);
    for (let i = 0; i < positions.length; i += 3) {
      const vertex = point.fromArray(positions, i).applyMatrix4(matrix).toArray();
      if (vertex.some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
        throw new Error("An object exceeds the supported PLY coordinate range.");
      }
      const key = vertex.join(" ");
      let index = lookup.get(key);
      if (index === undefined) {
        index = points.length;
        lookup.set(key, index);
        points.push(vertex);
      }
      indices.push(index);
    }
  }
  if (!indices.length) throw new Error("Add a solid before exporting PLY.");
  const header = new TextEncoder().encode(plyExportHeader + [
    "comment 3D Studio (millimetres, Z up)", ...comments, `element vertex ${points.length}`,
    "property double x", "property double y", "property double z", `element face ${indices.length / 3}`,
    "property list uchar int vertex_indices", "end_header", "",
  ].join("\n"));
  const size = header.length + points.length * 24 + indices.length / 3 * 13;
  if (size > maxPlyBytes) throw new Error("PLY export exceeds the 32 MiB file limit.");
  const output = new Uint8Array(size);
  output.set(header);
  const view = new DataView(output.buffer);
  let offset = header.length;
  for (const point of points) {
    for (const coordinate of point) {
      view.setFloat64(offset, coordinate, true);
      offset += 8;
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    view.setUint8(offset++, 3);
    for (let j = 0; j < 3; j++) {
      view.setInt32(offset, indices[i + j], true);
      offset += 4;
    }
  }
  return output;
}
