import { Box3, Matrix4, Quaternion, Vector3 } from "three";
import { maxCoordinate, maxObjects, type Vec3 } from "../create/design";
import { importedMeshPart, type ImportedMesh } from "./mesh-part";
import { binChunk, glbMagic, jsonChunk, maxGltfBytes, maxGltfTriangles, type GltfFormat } from "./gltf";

type BufferView = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number };
type Accessor = {
  bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean;
  sparse?: { count: number; indices: { bufferView: number; byteOffset?: number; componentType: number };
    values: { bufferView: number; byteOffset?: number } };
};
type Node = { name?: string; mesh?: number; children?: number[]; matrix?: number[];
  rotation?: number[]; translation?: number[]; scale?: number[]; skin?: number; weights?: number[] };
type Scene = {
  asset?: { version: string; minVersion?: string };
  buffers?: { uri?: string; byteLength: number }[]; bufferViews?: BufferView[]; accessors?: Accessor[];
  nodes?: Node[]; scenes?: { nodes?: number[] }[]; scene?: number;
  meshes?: { name?: string; primitives: { attributes: { POSITION?: number }; indices?: number; mode?: number;
    targets?: unknown[] }[] }[];
  extensionsRequired?: string[]; animations?: unknown[]; materials?: unknown[]; skins?: unknown[]; images?: unknown[];
};

function integer(value: number, max: number, message: string) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new Error(message);
  return value;
}

function unpack(bytes: Uint8Array, format: GltfFormat) {
  if (!bytes.length || bytes.length > maxGltfBytes) throw new Error("Choose a GLB or glTF file up to 32 MiB.");
  if (format === "gltf") return { json: bytes };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== glbMagic || view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== bytes.length || view.getUint32(16, true) !== jsonChunk) throw new Error("Invalid glTF 2.0 binary header.");
  let json: Uint8Array | undefined, binary: Uint8Array | undefined;
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) throw new Error("Incomplete GLB chunk.");
    const size = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    const end = offset + 8 + size;
    if (size % 4 || end > bytes.length) throw new Error("Invalid GLB chunk length.");
    const data = bytes.subarray(offset + 8, end);
    if (offset === 12) json = data;
    else if (offset === 20 + json!.length && type === binChunk) binary = data;
    offset = end;
  }
  return { json: json!, binary };
}

function vector(value: number[] | undefined, fallback: number[]) {
  const values = value ?? fallback;
  if (!Array.isArray(values) || values.length !== fallback.length || !values.every(Number.isFinite)) {
    throw new Error("Invalid glTF node transform.");
  }
  return values;
}

function nodeMatrix(node: Node) {
  if (node.matrix) {
    const matrix = vector(node.matrix, new Matrix4().toArray());
    if (matrix[3] || matrix[7] || matrix[11] || matrix[15] !== 1) throw new Error("Invalid glTF affine transform.");
    return new Matrix4().fromArray(matrix);
  }
  const rotation = new Quaternion().fromArray(vector(node.rotation, [0, 0, 0, 1]));
  if (Math.abs(rotation.lengthSq() - 1) > 0.001) throw new Error("Invalid glTF node rotation.");
  return new Matrix4().compose(new Vector3().fromArray(vector(node.translation, [0, 0, 0])),
    rotation.normalize(), new Vector3().fromArray(vector(node.scale, [1, 1, 1])));
}

export async function importGltf(bytes: Uint8Array, format: GltfFormat, fileName: string,
  readSidecar: (uri: string, limit: number) => Promise<Uint8Array>): Promise<ImportedMesh> {
  const { json, binary } = unpack(bytes, format);
  let scene: Scene;
  try { scene = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json)); }
  catch { throw new Error("The glTF JSON could not be read."); }
  if (scene?.asset?.version !== "2.0" || (scene.asset.minVersion && scene.asset.minVersion !== "2.0")) {
    throw new Error("Choose a glTF 2.0 file.");
  }
  if (scene.extensionsRequired?.length) throw new Error("This glTF requires an unsupported extension. Export uncompressed glTF 2.0.");
  const buffers: Uint8Array[] = [];
  let loaded = 0;
  for (const [index, definition] of (scene.buffers ?? []).entries()) {
    const count = integer(definition.byteLength, maxGltfBytes - loaded, "The glTF geometry buffers exceed 32 MiB.");
    let buffer: Uint8Array;
    if (definition.uri === undefined && index === 0 && binary) buffer = binary;
    else if (typeof definition.uri === "string" && definition.uri.startsWith("data:")) {
      const match = /^data:(?:application\/(?:octet-stream|gltf-buffer))?;base64,([\w+/]*={0,2})$/.exec(definition.uri);
      if (!match || match[1].length > Math.ceil(count / 3) * 4) throw new Error("Invalid embedded glTF buffer.");
      buffer = Buffer.from(match[1], "base64");
    } else if (typeof definition.uri === "string") buffer = await readSidecar(definition.uri, count);
    else throw new Error("The glTF is missing a geometry buffer.");
    const padding = buffer === binary ? 3 : 0;
    if (buffer.length < count || buffer.length > count + padding) throw new Error("A glTF buffer has the wrong length.");
    buffers.push(buffer.subarray(0, count));
    loaded += count;
  }
  function viewReader(index: number, offset: number, count: number, component: number, width: number, strideAllowed: boolean) {
    const definition = scene.bufferViews?.[index];
    const buffer = definition && buffers[definition.buffer];
    if (!buffer) throw new Error("The glTF references a missing buffer view.");
    const length = component === 5121 ? 1 : component === 5123 ? 2 : 4;
    const size = length * width;
    const start = integer(definition.byteOffset ?? 0, buffer.length, "Invalid glTF buffer view offset.");
    const span = integer(definition.byteLength, buffer.length - start, "Invalid glTF buffer view length.");
    integer(offset, span, "Invalid glTF accessor offset.");
    const stride = strideAllowed ? definition.byteStride ?? size : size;
    if (!Number.isInteger(stride) || stride < size || stride > 252 || stride % length ||
      (start + offset) % length || offset + (count - 1) * stride + size > span) throw new Error("Invalid glTF accessor layout.");
    const view = new DataView(buffer.buffer, buffer.byteOffset + start, span);
    return (i: number, axis: number) => {
      const cursor = offset + i * stride + axis * length;
      if (component === 5126) return view.getFloat32(cursor, true);
      if (component === 5125) return view.getUint32(cursor, true);
      return component === 5123 ? view.getUint16(cursor, true) : view.getUint8(cursor);
    };
  }
  const accessors = new Map<string, Float64Array>();
  let accessorValues = 0;
  function accessor(index: number | undefined, position: boolean) {
    const key = `${index}:${position}`;
    const cached = accessors.get(key);
    if (cached) return cached;
    const info = index === undefined ? undefined : scene.accessors?.[index];
    if (!info || info.normalized || (position ? info.type !== "VEC3" || info.componentType !== 5126 :
      info.type !== "SCALAR" || ![5121, 5123, 5125].includes(info.componentType))) {
      throw new Error("Unsupported glTF position or index accessor.");
    }
    const count = integer(info.count, maxGltfTriangles * 3, "A glTF accessor exceeds the geometry limit.");
    const width = position ? 3 : 1;
    accessorValues += count * width;
    if (!count || accessorValues > maxGltfTriangles * 12) throw new Error("The glTF accessors exceed the geometry limit.");
    const values = new Float64Array(count * width);
    if (info.bufferView !== undefined) {
      const read = viewReader(info.bufferView, info.byteOffset ?? 0, count, info.componentType, width, position);
      for (let i = 0; i < count; i++) for (let j = 0; j < width; j++) values[i * width + j] = read(i, j);
    }
    if (info.sparse) {
      const sparse = info.sparse;
      const entries = integer(sparse.count, count, "Invalid glTF sparse count.");
      if (!entries) throw new Error("Invalid glTF sparse count.");
      const indices = sparse.indices, updates = sparse.values;
      if (![5121, 5123, 5125].includes(indices.componentType)) throw new Error("Invalid glTF sparse indices.");
      const target = viewReader(indices.bufferView, indices.byteOffset ?? 0, entries, indices.componentType, 1, false);
      const read = viewReader(updates.bufferView, updates.byteOffset ?? 0, entries, info.componentType, width, false);
      let last = -1;
      for (let i = 0; i < entries; i++) {
        const index = target(i, 0);
        if (index <= last || index >= count) throw new Error("Invalid glTF sparse index.");
        for (let j = 0; j < width; j++) values[index * width + j] = read(i, j);
        last = index;
      }
    }
    accessors.set(key, values);
    return values;
  }

  const parts: ImportedMesh["parts"] = [], warnings = new Set<string>();
  if (scene.materials?.length || scene.images?.length) warnings.add("glTF materials and textures were omitted.");
  if (scene.animations?.length || scene.skins?.length) warnings.add("Only static geometry was imported. Animation and skinning were omitted.");
  const nodes = scene.nodes ?? [];
  if (!Array.isArray(nodes) || nodes.length > 50_000) throw new Error("Invalid or oversized glTF node hierarchy.");
  const activeScene = scene.scenes?.[scene.scene ?? 0];
  if (scene.scenes?.length && !activeScene) throw new Error("The default glTF scene is missing.");
  const roots = activeScene ? activeScene.nodes ?? [] : undefined;
  if (roots !== undefined && !Array.isArray(roots)) throw new Error("Invalid glTF scene roots.");
  const children = new Set(roots ? [] : nodes.flatMap(node => node.children ?? []));
  const visited = new Set<number>();
  let triangleCount = 0;
  function visit(index: number, parent: Matrix4, depth: number) {
    const node = nodes[index];
    if (!node || visited.has(index) || depth > 128 || visited.size >= 50_000) throw new Error("Invalid or oversized glTF node hierarchy.");
    visited.add(index);
    const world = parent.clone().multiply(nodeMatrix(node));
    if (node.mesh !== undefined) {
      const mesh = scene.meshes?.[node.mesh];
      if (!mesh) throw new Error("The glTF node references a missing mesh.");
      const positions: number[] = [];
      const bounds = new Box3();
      const point = new Vector3();
      const mirrored = world.determinant() < 0;
      for (const primitive of mesh.primitives) {
        const mode = primitive.mode ?? 4;
        if (![4, 5, 6].includes(mode)) {
          warnings.add("Only triangle geometry was imported. Lines and points were omitted.");
          continue;
        }
        if (primitive.targets?.length) warnings.add("Morph targets were omitted. Imported the base mesh.");
        const vertices = accessor(primitive.attributes.POSITION, true);
        const indices = primitive.indices === undefined ? undefined : accessor(primitive.indices, false);
        const count = indices?.length ?? vertices.length / 3;
        if (count < 3 || (mode === 4 && count % 3)) throw new Error("Incomplete glTF triangle primitive.");
        triangleCount += mode === 4 ? count / 3 : count - 2;
        if (triangleCount > maxGltfTriangles) throw new Error("Import up to 350,000 glTF triangles at a time.");
        for (let i = 0; i < count - 2; i += mode === 4 ? 3 : 1) {
          const plane = mode === 6 ? [0, i + 1, i + 2] : mode === 5 && i % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2];
          const face = indices ? plane.map(position => indices[position]) : plane;
          if (face.some(vertex => vertex >= vertices.length / 3)) throw new Error("A glTF triangle references a missing vertex.");
          if (new Set(face).size < 3) continue;
          if (mirrored) [face[1], face[2]] = [face[2], face[1]];
          for (const vertex of face) {
            point.fromArray(vertices, vertex * 3).applyMatrix4(world);
            point.set(point.x * 1000, -point.z * 1000, point.y * 1000);
            if (point.toArray().some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
              throw new Error("A glTF vertex exceeds the supported coordinate range.");
            }
            bounds.expandByPoint(point);
            positions.push(point.x, point.y, point.z);
          }
        }
      }
      if (positions.length) {
        if (parts.length >= maxObjects) throw new Error("A glTF scene may contain up to 500 mesh objects.");
        const name = [node.name, mesh.name, fileName.replace(/\.(?:gltf|glb)$/i, "")]
          .find(value => typeof value === "string" && value.trim()) ?? "glTF mesh";
        const label = name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 76) || "glTF mesh";
        const center = bounds.getCenter(new Vector3()).toArray();
        const dimensions = bounds.getSize(new Vector3()).toArray();
        const local = Float32Array.from(positions, (value, i) => value - center[i % 3]);
        parts.push(importedMeshPart(label, center as Vec3, dimensions as Vec3, local));
      }
    }
    for (const child of node.children ?? []) visit(child, world, depth + 1);
  }
  for (const root of roots ?? nodes.flatMap((_, i) => children.has(i) ? [] : [i])) visit(root, new Matrix4(), 0);
  if (!parts.length) throw new Error("The glTF scene contains no usable triangle meshes.");
  return { parts, warnings: [...warnings] };
}
