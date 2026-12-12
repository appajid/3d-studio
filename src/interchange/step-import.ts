import { dirname, join } from "node:path";
import { Box3, Vector3 } from "three";
import { maxCoordinate, maxObjects } from "../create/design";
import { inspectionTriangleLimit } from "../geometry/topology";
import { importedMeshPart, type ImportedMesh } from "./mesh-part";
import { maxStepBytes, stepSignature } from "./step";

interface CadNode {
  name: string;
  meshes: number[];
  children: CadNode[];
}
interface CadMesh {
  name: string;
  attributes: { position: { array: number[] } };
  index: { array: number[] };
}
type Kernel = { ReadStepFile(bytes: Uint8Array, parameters: {
  linearUnit: "millimeter"; linearDeflectionType: "absolute_value"; linearDeflection: number; angularDeflection: number;
}): { success: boolean; root: CadNode; meshes: CadMesh[] } };
type LoadKernel = (options: { locateFile: (name: string) => string }) => Promise<Kernel>;

export async function importStep(bytes: Uint8Array, fileName: string): Promise<ImportedMesh> {
  if (!bytes.length || bytes.byteLength > maxStepBytes || !new TextDecoder().decode(bytes.subarray(0, 64)).trimStart().startsWith(stepSignature)) {
    throw new Error("Choose a STEP Part 21 file up to 32 MiB.");
  }
  const override = process.env.STUDIO_OCCT_MODULE;
  const modulePath = override || join(__dirname, "occt", "occt-import-js.cjs");
  const load: LoadKernel = require(modulePath);
  const kernel = await load({ locateFile: name => join(dirname(modulePath), name) });
  const model = kernel.ReadStepFile(bytes, {
    linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.02, angularDeflection: 0.2,
  });
  if (!model.success || !model.meshes?.length) throw new Error("Open CASCADE found no usable STEP surfaces.");
  const names = new Map<number, string>();
  const remaining = [{ node: model.root, parent: "" }];
  while (remaining.length) {
    const { node, parent } = remaining.pop()!;
    const name = node.name || parent;
    for (const mesh of node.meshes) if (!names.has(mesh)) names.set(mesh, name);
    for (const child of node.children) remaining.push({ node: child, parent: name });
  }
  let triangles = 0;
  const parts: ImportedMesh["parts"] = [];
  for (const [id, mesh] of model.meshes.entries()) {
    const vertices = mesh.attributes.position.array, indices = mesh.index.array;
    if (!indices.length) continue;
    triangles += indices.length / 3;
    if (parts.length >= maxObjects || triangles > inspectionTriangleLimit) throw new Error("Import up to 500 STEP bodies and 350,000 triangles.");
    const bounds = new Box3(), point = new Vector3();
    for (const index of indices) {
      point.fromArray(vertices, index * 3);
      if (point.toArray().some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
        throw new Error("A STEP vertex exceeds the supported coordinate range.");
      }
      bounds.expandByPoint(point);
    }
    const center = bounds.getCenter(point).toArray(), size = bounds.getSize(point).toArray();
    const local = new Float32Array(indices.length * 3);
    for (const [i, index] of indices.entries()) {
      for (let axis = 0; axis < 3; axis++) local[i * 3 + axis] = vertices[index * 3 + axis] - center[axis];
    }
    const rawName = mesh.name || names.get(id) || fileName.replace(/\.st(?:ep|p)$/i, "");
    const name = rawName.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 76) || "STEP body";
    parts.push(importedMeshPart(name, center, size, local));
  }
  if (!parts.length) throw new Error("The STEP file contains no triangulated bodies.");
  return { parts, warnings: ["STEP bodies were imported as meshes. Curved faces were tessellated."] };
}
