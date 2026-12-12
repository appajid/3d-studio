import { Vector3 } from "three";
import { maxCoordinate, maxObjects, type Vec3 } from "../create/design";
import { importedMeshPart, type ImportedMesh } from "./mesh-part";
import { triangulatePolygon } from "./polygon-face";
import { maxObjBytes, maxObjTriangles } from "./obj-export";

const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
const reference = /^([+-]?[1-9]\d*)(?:\/(?:[+-]?[1-9]\d*(?:\/[+-]?[1-9]\d*)?|\/[+-]?[1-9]\d*))?$/;
const metadata = new Set(["vt", "vn", "vp", "s", "bevel", "c_interp", "d_interp", "lod"]);
const appearance = new Set(["mtllib", "usemtl", "maplib", "usemap"]);
const auxiliary = new Set(["l", "p", "curv", "curv2", "surf", "cstype", "deg", "bmat", "step", "parm", "trim", "hole", "scrv", "sp", "end", "con"]);

export function importObj(bytes: Uint8Array, fileName = "OBJ object"): ImportedMesh {
  if (!bytes.length || bytes.length > maxObjBytes) throw new Error("Choose an OBJ file under 32 MiB.");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/\\\r?\n/g, " ");
  const splitOnObjects = /^\s*o[ \t]+\S/m.test(text);
  const vertices: Vec3[] = [];
  const items: { name: string; indices: number[] }[] = [];
  let current = { name: fileName.replace(/\.obj$/i, "").trim(), indices: [] as number[] };
  let triangleCount = 0;
  const warnings = new Set<string>();
  const finish = () => {
    if (!current.indices.length) return;
    if (items.length >= maxObjects) throw new Error("An OBJ may contain up to 500 objects.");
    items.push(current);
  };
  for (const [line] of text.matchAll(/[^\r\n]+/g)) {
    const content = line.split("#", 1)[0].trim();
    const [operation, ...args] = content.split(/\s+/);
    if (!operation) continue;
    if ((splitOnObjects && operation === "o") || (!splitOnObjects && operation === "g")) {
      finish();
      current = { name: args.join(" "), indices: [] };
    } else if (operation === "v") {
      if (vertices.length >= maxObjTriangles * 3 || args.length < 3 || args.length > 7 || !args.every(value => numeric.test(value))) {
        throw new Error("The OBJ contains an invalid vertex or too many vertices.");
      }
      const point = args.slice(0, 3).map(Number) as Vec3;
      if (point.some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
        throw new Error("An OBJ vertex exceeds the supported coordinate range.");
      }
      vertices.push(point);
    } else if (operation === "f") {
      if (args.length < 3 || args.length > 256) throw new Error("OBJ faces need 3 to 256 vertices.");
      const indices = args.map(arg => {
        const match = reference.exec(arg);
        const value = match ? Number(match[1]) : NaN;
        const index = value > 0 ? value - 1 : vertices.length + value;
        if (!Number.isSafeInteger(index) || index < 0 || index >= vertices.length) throw new Error("An OBJ face references an invalid vertex.");
        return index;
      });
      if (new Set(indices).size !== indices.length) throw new Error("An OBJ face repeats a vertex.");
      triangleCount += indices.length - 2;
      if (triangleCount > maxObjTriangles) throw new Error("Import up to 350,000 OBJ triangles at a time.");
      for (const triangle of triangulatePolygon(indices, vertices, "OBJ")) current.indices.push(...triangle);
    } else if (appearance.has(operation)) {
      warnings.add("OBJ materials, textures, and companion files were omitted.");
    } else if (auxiliary.has(operation)) {
      warnings.add("Only polygon faces were imported. OBJ lines, points, and freeform surfaces were omitted.");
    } else if (operation !== "o" && operation !== "g" && !metadata.has(operation)) {
      throw new Error(`Unsupported OBJ statement: ${operation.slice(0, 30)}.`);
    }
  }
  finish();
  if (!items.length) throw new Error("The OBJ contains no polygon faces.");
  const parts = items.map(({ name, indices }, index) => {
    const low = new Vector3(Infinity, Infinity, Infinity), high = new Vector3(-Infinity, -Infinity, -Infinity);
    const point = new Vector3();
    for (const vertex of indices) {
      point.fromArray(vertices[vertex]);
      low.min(point);
      high.max(point);
    }
    const center = low.clone().add(high).multiplyScalar(0.5).toArray();
    const dimensionsMm = high.clone().sub(low).toArray();
    const label = name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 76).trimEnd() || `OBJ object ${index + 1}`;
    if (dimensionsMm.some(value => value < 0.001 || value > maxCoordinate)) {
      throw new Error(`${label} is too small, too large, or has no usable thickness.`);
    }
    const positions = new Float32Array(indices.length * 3);
    indices.forEach((vertex, i) => {
      const p = vertices[vertex];
      positions.set([p[0] - center[0], p[1] - center[1], p[2] - center[2]], i * 3);
    });
    return importedMeshPart(label, center, dimensionsMm, positions);
  });
  return { parts, warnings: [...warnings] };
}
