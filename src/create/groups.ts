import { Matrix4, Vector3 } from "three";
import { decomposeDesignMatrix, designMatrix } from "./affine";
import type { ObjectNode, Vec3 } from "./design";

export const solidObjects = (objects: ObjectNode[]) => objects.filter(object => object.role !== "hole");

export function setHole(object: ObjectNode, hole: boolean): ObjectNode {
  const { role, ...solid } = object;
  return hole ? { ...solid, role: "hole" } : solid;
}

function groupFrame(group: ObjectNode) {
  const [x, y, z] = group.group!.centerMm;
  return designMatrix(group.transform).multiply(new Matrix4().makeTranslation(-x, -y, -z));
}

export function memberOnPlate(group: ObjectNode, member: ObjectNode): ObjectNode {
  return { ...member, transform: decomposeDesignMatrix(groupFrame(group).multiply(designMatrix(member.transform))) };
}

export function memberInGroup(group: ObjectNode, member: ObjectNode): ObjectNode {
  return { ...member, transform: decomposeDesignMatrix(groupFrame(group).invert().multiply(designMatrix(member.transform))) };
}

export function replaceGroupMesh(group: ObjectNode, members: ObjectNode[], centerMm: Vec3, assetPath: string,
  dimensionsMm: Vec3): ObjectNode {
  const object = group.group?.operation === "bundle" ? setHole(group, members.every(member => member.role === "hole")) : group;
  return { ...object, group: { ...group.group, members, centerMm }, source: { kind: "mesh", assetPath, dimensionsMm },
    transform: { ...group.transform, translationMm: new Vector3(...centerMm).applyMatrix4(groupFrame(group)).toArray() } };
}


export function resolveGroupPath(root: ObjectNode, ids: readonly string[]): ObjectNode[] {
  const path = [root];
  for (const id of ids) {
    const member = path[path.length - 1].group?.members.find(object => object.id === id);
    if (!member) return [root];
    path.push(member);
  }
  return path;
}

export function groupPathOnPlate(path: readonly ObjectNode[]): ObjectNode[] {
  const placed: ObjectNode[] = [];
  for (const node of path) {
    const parent = placed.at(-1);
    placed.push(parent ? memberOnPlate(parent, node) : node);
  }
  return placed;
}

export function replaceMember(parent: ObjectNode, replacement: ObjectNode): ObjectNode {
  const group = parent.group!;
  return { ...parent, group: { ...group, members: group.members.map(member =>
    member.id === replacement.id ? replacement : member) } };
}

export async function rebuildGroupPath(path: readonly ObjectNode[], replacement: ObjectNode,
  rebuild: (group: ObjectNode) => Promise<ObjectNode>): Promise<ObjectNode> {
  let next = replacement;
  for (let index = path.length - 2; index >= 0; index--) {
    next = await rebuild(replaceMember(path[index], next));
  }
  return next;
}
