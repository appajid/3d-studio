import type { ObjectNode } from "./design";
import { shellTriangleLimit } from "./mesh-shell";
import type { SculptSample } from "./sculpt";

export type MeshFaceSelection = { meshPath: string; indices: number[] };
export type MeshFaceBrushMode = "select" | "deselect";
export type SurfaceBrushSample = SculptSample & { face: number };

export function validMeshFaceIndices(value: unknown): value is number[] {
  return Array.isArray(value) && value.length <= shellTriangleLimit && value.every((face, index) =>
    Number.isInteger(face) && face >= 0 && face < shellTriangleLimit && (index === 0 || value[index - 1] < face));
}

export function meshFaceIndices(object: ObjectNode) {
  return object.source.kind === "mesh" && !object.group && object.faceSelection?.meshPath === object.source.assetPath
    ? object.faceSelection.indices : undefined;
}

export function pruneMeshFaceSelections(object: ObjectNode): ObjectNode {
  const members = object.group?.members.map(pruneMeshFaceSelections);
  const group = members?.some((member, index) => member !== object.group?.members[index]) && object.group
    ? { ...object.group, members } : object.group;
  if (object.faceSelection && !meshFaceIndices(object)) {
    const { faceSelection: _, ...rest } = object;
    return { ...rest, group };
  }
  return group === object.group ? object : { ...object, group };
}
