import { trianglePaint, type SurfaceColors } from "./surface-paint";
import { strToU8, zipSync } from "fflate";
import type { Vec3 } from "../create/design";

export const maxPrintObjects = 40;
export const maxPrintTriangles = 550_000;
const epsilon = 0.007;
const xmlLimit = 90 * 1024 * 1024;
const contents = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
const relationships = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';

export type PrintPlateGeometry = { offset: readonly [number, number]; diameter?: number };
export function fitsRoundPlate(x: number, y: number, diameter: number) {
  // OrcaSlicer uses an inscribed 64-sided polygon as the printable area.
  const radius = diameter / 2;
  const angle = Math.atan2(y - radius, x - radius);
  const side = Math.PI / 32;
  const normal = (Math.floor(angle / side) + 0.5) * side;
  return (x - radius) * Math.cos(normal) + (y - radius) * Math.sin(normal) <= radius * Math.cos(side / 2) + epsilon;
}
export function printPlateFiles(parts: Uint8Array[], bounds: Vec3, geometry?: PrintPlateGeometry, paint?: (SurfaceColors | undefined)[], requireIntactFaces = false) {
  if (!Array.isArray(parts) || !parts.length || parts.length > maxPrintObjects) {
    throw new Error(`Choose between 1 and ${maxPrintObjects} objects to slice.`);
  }
  const resources: string[] = [];
  const build: string[] = [];
  let totalTriangles = 0;
  let xmlBytes = 0;
  for (const bytes of parts) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 134) throw new Error("A model has invalid geometry.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triangles = view.getUint32(80, true);
    totalTriangles += triangles;
    if (bytes.length !== 84 + 50 * triangles || totalTriangles > maxPrintTriangles) {
      throw new Error(`The print plate is too complex. Use up to ${maxPrintTriangles.toLocaleString()} triangles.`);
    }
    const id = build.length + 1;
    const colors = paint?.[id - 1];
    const vertices: string[] = [];
    const faces: string[] = [];
    const index = new Map<string, number>();
    let minZ = Infinity;
    for (let offset = 84; offset < bytes.length; offset += 50) {
      const ids: number[] = [];
      for (let corner = offset + 12; corner < offset + 48; corner += 12) {
        const x = view.getFloat32(corner, true), y = view.getFloat32(corner + 4, true), z = view.getFloat32(corner + 8, true);
        if (![x, y, z].every(Number.isFinite)) throw new Error("A model has coordinates that cannot be sliced.");
        if (x < -epsilon || y < -epsilon || z < -epsilon ||
            x > bounds[0] + epsilon || y > bounds[1] + epsilon || z > bounds[2] + epsilon) {
          throw new Error(`Object ${id} is outside this printer’s build space. Adjust it in Print Studio.`);
        }
        minZ = Math.min(minZ, z);
        if (geometry?.diameter !== undefined && !fitsRoundPlate(x, y, geometry.diameter)) {
          throw new Error(`Object ${id} is outside the round build plate. Adjust it in Print Studio.`);
        }
        const values = [x - (geometry?.offset[0] ?? 0), y - (geometry?.offset[1] ?? 0), z].map(value => Math.round(value * 100_000) / 100_000);
        const key = values.join(",");
        let existing = index.get(key);
        if (existing === undefined) {
          existing = index.size;
          index.set(key, existing);
          vertices.push(`<vertex x="${values[0]}" y="${values[1]}" z="${values[2]}"/>`);
        }
        ids.push(existing);
      }
      if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) {
        const annotation = colors ? trianglePaint(view, offset + 12, colors) : "";
        faces.push(`<triangle v1="${ids[0]}" v2="${ids[1]}" v3="${ids[2]}"${annotation}/>`);
      } else if (requireIntactFaces) {
        throw new Error(`Object ${id} has a degenerate triangle. Repair the model in Print Studio before slicing.`);
      }
    }
    if (minZ > epsilon) throw new Error(`Object ${id} sits above the plate. Drop it onto the plate in Print Studio.`);
    if (!faces.length) throw new Error(`Object ${id} has no usable surface.`);
    const object = `<object id="${id}" type="model"><mesh><vertices>${vertices.join("")}</vertices><triangles>${faces.join("")}</triangles></mesh></object>`;
    xmlBytes += object.length;
    if (xmlBytes > xmlLimit) throw new Error("The print plate exceeds the supported geometry size.");
    resources.push(object);
    build.push(`<item objectid="${id}"/>`);
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${resources.join("")}</resources><build>${build.join("")}</build></model>`;
  return { "[Content_Types].xml": contents, "_rels/.rels": relationships, "3D/3dmodel.model": model };
}

export function encodePrintPlate(parts: Uint8Array[], bounds: Vec3, geometry?: PrintPlateGeometry) {
  const files = printPlateFiles(parts, bounds, geometry);
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(content)])),
    { level: 1 });
}
