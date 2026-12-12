import { Vector3 } from "three";
import { maxCoordinate, type ObjectNode } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";
import { binChunk, glbMagic, gltfGenerator, jsonChunk, maxGltfBytes, maxGltfTriangles, type GltfFormat } from "./gltf";

export function exportGltf(format: GltfFormat, objects: ObjectNode[], meshes: Record<string, MeshData>): Uint8Array {
  const scene: {
    asset: { version: string; generator: string };
    scene: number; scenes: { nodes: number[] }[];
    nodes: { name: string; mesh: number; translation: number[] }[];
    meshes: { primitives: { attributes: { POSITION: number } }[] }[];
    accessors: { bufferView: number; componentType: number; type: string; count: number; min: number[]; max: number[] }[];
    bufferViews: { buffer: number; byteOffset: number; byteLength: number; target: number }[];
    buffers: { byteLength: number; uri?: string }[];
  } = { asset: { version: "2.0", generator: gltfGenerator }, scene: 0, scenes: [{ nodes: [] }],
    nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks: Uint8Array[] = [];
  let total = 0;
  const point = new Vector3();
  for (const object of objects) {
    if (object.role === "hole") continue;
    const triangles = trianglePositions(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
    const matrix = objectMatrix(object.transform);
    const [x, y, z] = object.transform.translationMm;
    const data = new Uint8Array(triangles.length * 4);
    if (total + data.length > maxGltfTriangles * 36) throw new Error("Export up to 350,000 glTF triangles at a time.");
    const view = new DataView(data.buffer);
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < triangles.length; i += 3) {
      point.fromArray(triangles, i).applyMatrix4(matrix);
      if (point.toArray().some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
        throw new Error("An object exceeds the supported glTF coordinate range.");
      }
      const local = [(point.x - x) / 1000, (point.z - z) / 1000, (y - point.y) / 1000];
      local.forEach((value, axis) => {
        const coordinate = Math.fround(value);
        view.setFloat32((i + axis) * 4, coordinate, true);
        low[axis] = Math.min(low[axis], coordinate);
        high[axis] = Math.max(high[axis], coordinate);
      });
    }
    const index = scene.nodes.length;
    scene.scenes[0].nodes.push(index);
    scene.nodes.push({ name: object.name, mesh: index, translation: [x / 1000, z / 1000, -y / 1000] });
    scene.meshes.push({ primitives: [{ attributes: { POSITION: index } }] });
    scene.accessors.push({ bufferView: index, componentType: 5126, type: "VEC3", count: triangles.length / 3, min: low, max: high });
    scene.bufferViews.push({ buffer: 0, byteOffset: total, byteLength: data.length, target: 34962 });
    chunks.push(data);
    total += data.length;
  }
  if (!total) throw new Error("Add a solid before exporting glTF.");
  scene.buffers.push({ byteLength: total });
  const bin = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bin.set(chunk, offset);
    offset += chunk.length;
  }
  const encoder = new TextEncoder();
  if (format === "gltf") {
    const encoded: string[] = [];
    const chunkSize = 24 * 1024;
    for (let start = 0; start < bin.length; start += chunkSize) {
      encoded.push(btoa(String.fromCharCode(...bin.subarray(start, start + chunkSize))));
    }
    scene.buffers[0].uri = "data:application/octet-stream;base64," + encoded.join("");
    return encoder.encode(JSON.stringify(scene) + "\n");
  }
  const json = encoder.encode(JSON.stringify(scene));
  const jsonLength = Math.ceil(json.length / 4) * 4;
  const output = new Uint8Array(28 + jsonLength + bin.length);
  const header = new DataView(output.buffer);
  [glbMagic, 2, output.length, jsonLength, jsonChunk].forEach((value, i) => header.setUint32(i * 4, value, true));
  output.fill(32, 20, 20 + jsonLength);
  output.set(json, 20);
  header.setUint32(20 + jsonLength, bin.length, true);
  header.setUint32(24 + jsonLength, binChunk, true);
  output.set(bin, 28 + jsonLength);
  if (output.length > maxGltfBytes) throw new Error("GLB export exceeds the 32 MiB file limit.");
  return output;
}
