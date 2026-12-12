import { Box3, Vector3 } from "three";
import { maxCoordinate, maxObjects, type Vec3 } from "../create/design";
import { importedMeshPart, type ImportedMesh } from "./mesh-part";
import { triangulatePolygon } from "./polygon-face";
import { maxPlyBytes, maxPlyTriangles, plyObjectComment } from "./ply";

const scalars = {
  char: { method: "getInt8", bytes: 1, range: [-128, 127] },
  uchar: { method: "getUint8", bytes: 1, range: [0, 255] },
  short: { method: "getInt16", bytes: 2, range: [-32768, 32767] },
  ushort: { method: "getUint16", bytes: 2, range: [0, 65535] },
  int: { method: "getInt32", bytes: 4, range: [-2147483648, 2147483647] },
  uint: { method: "getUint32", bytes: 4, range: [0, 4294967295] },
  float: { method: "getFloat32", bytes: 4 },
  double: { method: "getFloat64", bytes: 8 },
} as const;
const aliases = { int8: "char", uint8: "uchar", int16: "short", uint16: "ushort", int32: "int",
  uint32: "uint", float32: "float", float64: "double" } as const;
type Scalar = typeof scalars[keyof typeof scalars];
type Property = { name: string; scalar: Scalar; length?: Scalar };
type Element = { name: string; count: number; properties: Property[] };

function scalar(name: string): Scalar {
  const key = Object.hasOwn(aliases, name) ? aliases[name as keyof typeof aliases] : name;
  if (!Object.hasOwn(scalars, key)) throw new Error("Unsupported PLY property type.");
  return scalars[key as keyof typeof scalars];
}

function parseHeader(bytes: Uint8Array) {
  const prefix = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 512 * 1024)).toString("latin1");
  const marker = /(?:^|[\r\n])end_header[ \t]*(?:\r\n|\n|\r)/.exec(prefix);
  if (!marker) throw new Error("The PLY header is missing or too large.");
  const start = marker.index + marker[0].length;
  const [magic, format, ...lines] = prefix.slice(0, marker.index).split(/\r\n|\r|\n/);
  const encoding = /^format[ \t]+(ascii|binary_little_endian|binary_big_endian)[ \t]+1\.0[ \t]*$/.exec(format)?.[1];
  if (magic !== "ply" || !encoding) throw new Error("Choose an ASCII or binary PLY 1.0 file.");
  const elements: Element[] = [], parts: { count: number; name: string }[] = [];
  let current: Element | undefined, records = 0;
  for (const line of lines) {
    const [command, ...args] = line.trim().split(/[ \t]+/);
    switch (command) {
      case "element": {
        const count = Number(args[1]);
        if (args.length !== 2 || !/^\d+$/.test(args[1]) || (records += count) > maxPlyTriangles * 4 ||
          elements.length >= 64 || elements.some(element => element.name === args[0])) throw new Error("Invalid PLY element declaration.");
        current = { name: args[0], count, properties: [] };
        elements.push(current);
        break;
      }
      case "property": {
        const list = args[0] === "list";
        if (!current || current.properties.length >= 64 || args.length !== (list ? 4 : 2)) throw new Error("Invalid PLY property declaration.");
        const name = args.at(-1)!;
        if (current.properties.some(property => property.name === name)) throw new Error("Duplicate PLY property.");
        const length = list ? scalar(args[1]) : undefined;
        if (length && !("range" in length)) throw new Error("PLY list counts must be integers.");
        current.properties.push({ name, scalar: scalar(args[list ? 2 : 0]), length });
        break;
      }
      case "comment": {
        const part = new RegExp(`^comment[ \\t]+${plyObjectComment}[ \\t]+(\\d+)[ \\t]+(.+)$`).exec(line);
        if (!part || parts.length > maxObjects) break;
        try {
          const name: unknown = JSON.parse(part[2]);
          if (typeof name === "string") parts.push({ count: Number(part[1]), name });
        } catch { /* A comment from another app can be ignored. */ }
        break;
      }
      case "obj_info":
      case "": break;
      default: throw new Error("Unsupported PLY header statement.");
    }
  }
  return { start, encoding, elements, parts };
}

function readBody(bytes: Uint8Array, header: ReturnType<typeof parseHeader>) {
  if (header.encoding === "ascii") {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(header.start));
    const tokens = /\S+/g;
    const read = (scalar: Scalar) => {
      const token = tokens.exec(text)?.[0];
      if (!token) throw new Error("The PLY body ended before all records were read.");
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)) throw new Error("Invalid PLY numeric value.");
      const value = Number(token);
      if ("range" in scalar && (!Number.isInteger(value) || value < scalar.range[0] || value > scalar.range[1])) {
        throw new Error("PLY integer value is out of range.");
      }
      return scalar.method === "getFloat32" ? Math.fround(value) : value;
    };
    return { read, finished: () => !tokens.exec(text) };
  }
  let offset = header.start;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const little = header.encoding === "binary_little_endian";
  const read = (scalar: Scalar) => {
    if (offset + scalar.bytes > bytes.length) throw new Error("The PLY body ended before all records were read.");
    const value = view[scalar.method](offset, little);
    offset += scalar.bytes;
    return value;
  };
  return { read, finished: () => offset === bytes.length };
}

export function importPly(bytes: Uint8Array, fileName: string): ImportedMesh {
  if (!bytes.length || bytes.length > maxPlyBytes) throw new Error("Choose a PLY file up to 32 MiB.");
  const header = parseHeader(bytes);
  const vertex = header.elements.find(element => element.name === "vertex");
  const face = header.elements.find(element => element.name === "face");
  const faceIndices = face?.properties.find(property => property.name === "vertex_indices" || property.name === "vertex_index");
  const axes = ["x", "y", "z"];
  if (!vertex?.count || vertex.count > maxPlyTriangles * 3 || !axes.every(axis =>
    vertex.properties.some(property => property.name === axis && !property.length))) throw new Error("The PLY needs 3D vertices.");
  if (!face?.count || face.count > maxPlyTriangles || !faceIndices?.length || !("range" in faceIndices.scalar)) {
    throw new Error("The PLY needs polygon faces with vertex indices. Point clouds do not have a surface to import.");
  }
  const { read, finished } = readBody(bytes, header);
  const vertices: Vec3[] = [], polygons: number[][] = [];
  for (const element of header.elements) {
    if (!element.properties.length) continue;
    for (let i = 0; i < element.count; i++) {
      const point: Vec3 = [0, 0, 0], polygon: number[] = [];
      for (const property of element.properties) {
        if (property.length) {
          const length = read(property.length);
          const limit = property === faceIndices ? 1024 : maxPlyBytes;
          if (length < 0 || length > limit || (property === faceIndices && length < 3)) throw new Error("Invalid PLY list length.");
          for (let j = 0; j < length; j++) {
            const value = read(property.scalar);
            if (property === faceIndices) polygon.push(value);
          }
        } else {
          const value = read(property.scalar);
          const axis = element === vertex ? axes.indexOf(property.name) : -1;
          if (axis !== -1) point[axis] = value;
        }
      }
      if (element === vertex) {
        if (point.some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
          throw new Error("A PLY vertex exceeds the supported coordinate range.");
        }
        vertices.push(point);
      }
      if (element === face) polygons.push(polygon);
    }
  }
  if (!finished()) throw new Error("The PLY contains more data than its header declares.");
  const annotated = header.parts;
  const partition = annotated.length <= maxObjects && annotated.every(part => part.count > 0) &&
    annotated.reduce((count, part) => count + part.count, 0) === polygons.length ? annotated :
    [{ count: polygons.length, name: fileName.replace(/\.ply$/i, "") }];
  let offset = 0, triangleCount = 0;
  const parts = partition.map(({ count, name }) => {
    const bounds = new Box3(), point = new Vector3(), indices: number[] = [];
    for (let i = 0; i < count; i++) {
      const polygon = polygons[offset++];
      if (polygon.some(index => index < 0 || index >= vertices.length) || new Set(polygon).size !== polygon.length) {
        throw new Error("A PLY face has an invalid or repeated vertex index.");
      }
      triangleCount += polygon.length - 2;
      if (triangleCount > maxPlyTriangles) throw new Error("Import up to 350,000 PLY triangles at a time.");
      for (const index of polygon) bounds.expandByPoint(point.fromArray(vertices[index]));
      for (const triangle of triangulatePolygon(polygon, vertices, "PLY")) indices.push(...triangle);
    }
    const center = bounds.getCenter(point).toArray(), size = bounds.getSize(point).toArray();
    const positions = new Float32Array(indices.length * 3);
    indices.forEach((index, i) => {
      const [x, y, z] = vertices[index];
      positions.set([x - center[0], y - center[1], z - center[2]], i * 3);
    });
    const label = name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 76) || "PLY mesh";
    return importedMeshPart(label, center, size, positions);
  });
  const appearance = vertex.properties.some(property => /^(?:red|green|blue|alpha|diffuse_red|diffuse_green|diffuse_blue)$/.test(property.name));
  return { parts, warnings: appearance ? ["PLY vertex colors were omitted."] : [] };
}
