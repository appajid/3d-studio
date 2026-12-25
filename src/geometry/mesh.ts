import { topology } from "./topology";
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, Quaternion,
  SphereGeometry, Vector3 } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { shearMatrix } from "../create/affine";
import { roundedPrimitiveGeometry } from "./rounded-primitive";
import { edgeTreatmentGeometry } from "./edge-treatment";
import { loftGeometry } from "./loft";
import { sweepGeometry } from "./sweep";
import { revolveGeometry } from "./revolve";
import { partGeometry } from "./parts";
import { extrusionGeometry } from "./extrusion";
import { isCatalogShape } from "../create/catalog-shapes";
import { catalogShapeGeometry } from "./catalog-shapes";
import { libraryShape } from "./library-shapes";
import { designTree, localDimensions, maxCoordinate, maxGroupMembers, maxModelBytes, type ObjectNode, type Vec3 } from "../create/design";

const maxExportTriangles = 1_000_000;
const minimumDimension = 0.001;

const groupFaceHeader = new TextEncoder().encode("3D Studio group faces v1");
const stlHeaderBytes = 84;
const stlFacetBytes = 50;
const stlAttributeOffset = 48;

export interface MeshData { positions: Float32Array; dimensionsMm: Vec3; groupFaceMembers?: Uint8Array }

export function tagGroupFaces(bytes: Uint8Array, members: Uint8Array) {
  if (bytes.length !== stlHeaderBytes + members.length * stlFacetBytes) throw new Error("Invalid group faces.");
  bytes.fill(0, 0, 80);
  bytes.set(groupFaceHeader);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  members.forEach((member, index) =>
    view.setUint16(stlHeaderBytes + index * stlFacetBytes + stlAttributeOffset, member, true));
}

function readGroupFaces(bytes: Uint8Array, count: number) {
  if (!groupFaceHeader.every((value, index) => bytes[index] === value)) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const members = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const member = view.getUint16(stlHeaderBytes + i * stlFacetBytes + stlAttributeOffset, true);
    if (member > maxGroupMembers) throw new Error("The model has invalid group faces.");
    members[i] = member;
  }
  return members;
}

const stlNumber = "[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?";
// Exporters write undefined normals for sliver triangles. Normals are recomputed, so any are accepted.
const stlNormal = `(?:${stlNumber}|[+-]?(?:nan(?:\\([^)\\s]*\\))?|inf(?:inity)?))`;

function binaryStl(bytes: Uint8Array) {
  if (bytes.length < stlHeaderBytes) return undefined;
  const count = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
  const length = stlHeaderBytes + count * stlFacetBytes;
  if (length === bytes.length) return bytes;
  if (!count || length > bytes.length) return undefined;
  // Some exporters append a few bytes or zero padding. More data than that means the count is wrong.
  const extra = bytes.subarray(length);
  return extra.length < stlFacetBytes || extra.every(value => value === 0) ? bytes.slice(0, length) : undefined;
}

function asciiStl(bytes: Uint8Array) {
  const facet = new RegExp(
    `facet\\s+normal(?:\\s+${stlNormal}){3}\\s+outer\\s+loop((?:\\s+vertex(?:\\s+${stlNumber}){3}){3})\\s+endloop\\s+endfacet`, "gi");
  const points: number[] = [];
  const outline = new TextDecoder().decode(bytes).trim().replace(facet, (_facet, vertices: string) => {
    for (const value of vertices.match(new RegExp(`(?<=\\s)${stlNumber}(?=\\s|$)`, "g"))!) points.push(Number(value));
    return "";
  });
  // Only the wrappers of one or more solids may remain once the triangles are removed.
  if (!points.length || !/^(?:solid[^\r\n]*[\r\n]\s*endsolid[^\r\n]*(?:[\r\n]\s*|$))+$/i.test(outline)) {
    throw new Error("The STL file is incomplete or contains invalid triangles.");
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
}

export function parseStl(bytes: Uint8Array): MeshData {
  if (bytes.byteLength < 15 || bytes.byteLength > maxModelBytes) {
    throw new Error("Choose a nonempty STL file smaller than 36 MiB.");
  }
  const source = new Uint8Array(bytes);
  const binary = binaryStl(source);
  let geometry: BufferGeometry | undefined;
  try {
    geometry = binary ? new STLLoader().parse(binary.buffer as ArrayBuffer) : asciiStl(source);
    const values = geometry.getAttribute("position");
    if (!values || !values.count || values.count % 3 ||
        !values.array.every(value => Number.isFinite(value) && Math.abs(value) <= maxCoordinate)) {
      throw new Error("The STL contains invalid or oversized geometry.");
    }
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const dimensions = bounds.getSize(new Vector3());
    if (Math.min(dimensions.x, dimensions.y, dimensions.z) < minimumDimension) {
      throw new Error("The STL has no usable volume. Choose a 3D model with measurable thickness.");
    }
    if (values.count / 3 > maxExportTriangles) throw new Error("This STL contains too many triangles.");
    const center = bounds.getCenter(new Vector3());
    geometry.translate(-center.x, -center.y, -center.z);
    const groupFaceMembers = binary && readGroupFaces(binary, values.count / 3);
    return { positions: new Float32Array(values.array), dimensionsMm: dimensions.toArray(),
      ...(groupFaceMembers ? { groupFaceMembers } : {}) };
  } finally {
    geometry?.dispose();
  }
}
function sourceGeometry(object: ObjectNode, mesh?: MeshData): BufferGeometry {
  if (object.source.kind === "mesh") {
    if (!mesh) throw new Error(`Missing mesh for ${object.name}.`);
    const points = object.transform.mirroredX ? new Float32Array(mesh.positions) : mesh.positions;
    if (object.transform.mirroredX) {
      for (let i = 0; i < points.length; i += 9) {
        points[i] = -points[i];
        // Swap the second and third vertices to preserve outward winding.
        const x = points[i + 3], y = points[i + 4], z = points[i + 5];
        points[i + 3] = -points[i + 6];
        points[i + 4] = points[i + 7];
        points[i + 5] = points[i + 8];
        points[i + 6] = -x;
        points[i + 7] = y;
        points[i + 8] = z;
      }
    }
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  if (object.source.kind === "loft") return loftGeometry(object.source.loft);
  if (object.source.kind === "sweep") return sweepGeometry(object.source.sweep);
  if (object.source.kind === "revolve") return revolveGeometry(object.source.revolve);
  if (object.source.kind === "extrusion") return extrusionGeometry(object.source.sketch);
  if (object.source.kind === "part") return partGeometry(object.source.part);
  if (object.source.edgeTreatment) return edgeTreatmentGeometry(object.source, object.source.edgeTreatment);
  const [width, depth, height] = localDimensions(object);
  if (object.source.rounding) return roundedPrimitiveGeometry([width, depth, height], object.source.rounding);
  if (object.source.primitive === "box") return new BoxGeometry(width, depth, height);
  if (object.source.primitive === "sphere") {
    return new SphereGeometry(0.5, 48, 32).scale(width, depth, height);
  }
  if (object.source.primitive === "cylinder") {
    return new CylinderGeometry(0.5, 0.5, 1, 56).rotateX(Math.PI / 2).scale(width, depth, height);
  }
  if (isCatalogShape(object.source.primitive)) return catalogShapeGeometry(object.source.primitive, object.source.parameters);
  return libraryShape(object.source.primitive, object.source.parameters);
}
export function objectGeometry(object: ObjectNode, mesh?: MeshData): BufferGeometry {
  const geometry = sourceGeometry(object, mesh);
  if (object.transform.mirroredX && geometry.index) {
    geometry.scale(-1, 1, 1);
    const winding = geometry.index;
    for (let i = 0; i < winding.count; i += 3) {
      const second = winding.getX(i + 1);
      winding.setX(i + 1, winding.getX(i + 2));
      winding.setX(i + 2, second);
    }
  } else if (object.transform.mirroredX && object.source.kind !== "mesh") {
    geometry.scale(-1, 1, 1);
    const position = geometry.getAttribute("position");
    for (let i = 0; i < position.count; i += 3) {
      const x = position.getX(i + 1), y = position.getY(i + 1), z = position.getZ(i + 1);
      position.setXYZ(i + 1, position.getX(i + 2), position.getY(i + 2), position.getZ(i + 2));
      position.setXYZ(i + 2, x, y, z);
    }
    geometry.computeVertexNormals();
  }
  if (object.transform.shear) geometry.applyMatrix4(shearMatrix(object.transform.shear));
  return geometry;
}
export function trianglePositions(object: ObjectNode, mesh?: MeshData) {
  const geometry = objectGeometry(object, mesh);
  try {
    const attr = geometry.getAttribute("position");
    const count = geometry.index?.count ?? attr.count;
    const points = new Float32Array(count * 3);
    const vertex = new Vector3();
    for (let i = 0; i < count; i++) {
      vertex.fromBufferAttribute(attr, geometry.index ? geometry.index.getX(i) : i).toArray(points, i * 3);
    }
    return points;
  } finally { geometry.dispose(); }
}

export function objectMatrix({ translationMm, rotation, scale }: ObjectNode["transform"]) {
  return new Matrix4().compose(new Vector3(...translationMm), new Quaternion(...rotation), new Vector3(...scale));
}
export function exportStl(objects: ObjectNode[], meshes: Record<string, MeshData>): Uint8Array {
  const geometries: { object: ObjectNode; geometry: BufferGeometry }[] = [];
  try {
    for (const object of objects) {
      const mesh = object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined;
      geometries.push({ object, geometry: objectGeometry(object, mesh) });
    }
    const count = geometries.reduce((sum, { geometry }) =>
      sum + (geometry.index?.count ?? geometry.getAttribute("position").count) / 3, 0);
    if (!count) throw new Error("Add an object before exporting.");
    if (count > maxExportTriangles) throw new Error("Export up to one million triangles at a time.");
    const output = new Uint8Array(84 + count * 50);
    output.set(new TextEncoder().encode("3D Studio · binary STL · millimetres"));
    const view = new DataView(output.buffer);
    view.setUint32(80, count, true);
    let offset = 84;
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), edge = new Vector3();
    for (const { object, geometry } of geometries) {
      const matrix = objectMatrix(object.transform);
      const position = geometry.getAttribute("position");
      const index = geometry.index;
      const length = index?.count ?? position.count;
      for (let i = 0; i < length; i += 3) {
        a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
        b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(matrix);
        c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(matrix);
        n.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
        for (const point of [n, a, b, c]) {
          for (const part of [point.x, point.y, point.z]) {
            view.setFloat32(offset, part, true);
            offset += 4;
          }
        }
        offset += 2;
      }
    }
    return output;
  } finally {
    geometries.forEach(({ geometry }) => geometry.dispose());
  }
}


// Placing a detailed solid in world coordinates can collapse very short edges at STL
// precision. Remove collapsed facets only when the remaining surface is still closed.
export function exportDesignStl(objects: ObjectNode[], meshes: Record<string, MeshData>) {
  const bytes = exportStl(objects, meshes);
  if (bytes.length > maxModelBytes || ![...designTree(objects)].some(object => object.group?.finish)) return bytes;
  const placed = parseStl(bytes);
  const retained: number[] = [];
  const { report } = topology(placed.positions, retained);
  if (report.limited || retained.length < 4 || !(report.degenerateFaces || report.duplicateFaces) ||
      report.boundaryEdges || report.nonManifoldEdges || report.windingConflicts) return bytes;
  const clean = new Uint8Array(stlHeaderBytes + retained.length * stlFacetBytes);
  clean.set(bytes.subarray(0, stlHeaderBytes));
  new DataView(clean.buffer).setUint32(80, retained.length, true);
  retained.forEach((face, i) => {
    const start = stlHeaderBytes + face * stlFacetBytes;
    clean.set(bytes.subarray(start, start + stlFacetBytes), stlHeaderBytes + i * stlFacetBytes);
  });
  const after = topology(parseStl(clean).positions).report;
  return after.boundaryEdges || after.nonManifoldEdges || after.windingConflicts ||
    after.degenerateFaces || after.duplicateFaces ? bytes : clean;
}
