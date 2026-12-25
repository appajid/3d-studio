import { strToU8, zipSync } from "fflate";
import { maxCoordinate, type ObjectNode } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";
import { topology } from "../geometry/topology";

export const coreNamespace = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
export const relationshipsNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";
export const modelRelationship = "http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel";
export const productionNamespace = "http://schemas.microsoft.com/3dmanufacturing/production/2015/06";
export const maxThreeMfBytes = 96 * 1024 * 1024;
export const maxThreeMfModelBytes = 48 * 1024 * 1024;
export const maxThreeMfTriangles = 350_000;

const modelPath = "3D/3dmodel.model";
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
const contents = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';

function escapeName(name: string) {
  const replacement: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  return name.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "").replace(/[&<>"]/g, character => replacement[character]);
}

export function exportThreeMf(objects: ObjectNode[], meshes: Record<string, MeshData>): Uint8Array {
  if (!objects.length) throw new Error("Add an object before exporting.");
  const resources: string[] = [];
  const build: string[] = [];
  let count = 0;
  for (const [index, object] of objects.entries()) {
    const id = index + 1;
    const points = trianglePositions(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
    count += points.length / 9;
    if (count > maxThreeMfTriangles) throw new Error("Export up to 350,000 triangles in one 3MF.");
    const matrix = objectMatrix(object.transform);
    if (!matrix.elements.every(Number.isFinite) || matrix.determinant() <= 0) {
      throw new Error("An object has a transform that cannot be exported.");
    }
    if (points.some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
      throw new Error("A model has coordinates that cannot be exported.");
    }
    const { points: verticesMm, faces: triangles, report } = topology(points);
    if (!triangles.length || report.boundaryEdges || report.nonManifoldEdges || report.windingConflicts ||
        report.degenerateFaces || report.duplicateFaces) {
      throw new Error(object.name + " needs a closed, consistently oriented surface for 3MF. Check it in Print Studio.");
    }
    const vertices: string[] = [];
    for (let i = 0; i < verticesMm.length; i += 3) {
      vertices.push('<vertex x="' + verticesMm[i] + '" y="' + verticesMm[i + 1] + '" z="' + verticesMm[i + 2] + '"/>');
    }
    const faces = triangles.map(([a, b, c]) => '<triangle v1="' + a + '" v2="' + b + '" v3="' + c + '"/>');
    const transform = matrix.elements.filter((_, index) => (index + 1) % 4 !== 0).join(" ");
    resources.push(`<object id="${id}" type="model" name="${escapeName(object.name)}"><mesh><vertices>${vertices.join("")}</vertices><triangles>${faces.join("")}</triangles></mesh></object>`);
    build.push(`<item objectid="${id}" transform="${transform}"/>`);
  }
  const model = strToU8(`${xml}<model xmlns="${coreNamespace}" unit="millimeter" xml:lang="en"><resources>${resources.join("")}</resources><build>${build.join("")}</build></model>`);
  if (model.length > maxThreeMfModelBytes) throw new Error("The 3MF geometry exceeds the supported size.");
  return zipSync({ "[Content_Types].xml": strToU8(xml + contents), "_rels/.rels": strToU8(
    `${xml}<Relationships xmlns="${relationshipsNamespace}"><Relationship Target="/${modelPath}" Id="model" Type="${modelRelationship}"/></Relationships>`),
    [modelPath]: model }, { level: 1 });
}
