import { randomUUID } from "node:crypto";
import type { ModelAsset, ObjectNode, Vec3 } from "../create/design";
import { exportStl, parseStl, type MeshData } from "../geometry/mesh";

export interface ImportedMesh {
  parts: { name: string; asset: ModelAsset; mesh: MeshData; center: Vec3 }[];
  warnings: string[];
}

export function importedMeshPart(name: string, center: Vec3, dimensionsMm: Vec3, positions: Float32Array): ImportedMesh["parts"][number] {
  const path = `assets/${randomUUID()}.stl`;
  const node: ObjectNode = { id: "", plateId: "", name, source: { kind: "mesh", assetPath: path, dimensionsMm },
    transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const bytes = exportStl([node], { [path]: { positions, dimensionsMm } });
  return { name, asset: { path, name: `${name}.stl`, bytes }, mesh: parseStl(bytes), center };
}
