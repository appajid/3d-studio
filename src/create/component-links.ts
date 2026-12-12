import { Vector3 } from "three";
import { designMatrix } from "./affine";
import type { Design, ObjectNode, Vec3 } from "./design";

export type ComponentLink = { assetId: string; slot: number; name: string; revision?: number };
export type ComponentChange = { previous: ObjectNode; source: ObjectNode };

export const componentRevision = (link?: ComponentLink) => link?.revision ?? 1;

export function componentLinkKey(link: ComponentLink) {
  return `${link.assetId}/${link.slot}`;
}

const different = (left: unknown, right: unknown) => left !== right && JSON.stringify(left) !== JSON.stringify(right);

export function componentSourceChanged(before: ObjectNode, after: ObjectNode) {
  return componentRevision(before.componentLink) !== componentRevision(after.componentLink) || different(before.source, after.source) || different(before.group, after.group) || before.role !== after.role ||
    before.color !== after.color || before.designMaterial !== after.designMaterial ||
    before.colorMode !== after.colorMode || before.opacityPercent !== after.opacityPercent ||
    different(before.linkedPattern, after.linkedPattern) || different(before.layoutGuides, after.layoutGuides) ||
    before.transform.scale.some((value, index) => value !== after.transform.scale[index]);
}

export function linkedComponentChanges(before: Design, after: Design) {
  const originals = new Map(before.objects.filter(node => node.componentLink).map(node => [node.id, node]));
  const changes = new Map<string, ComponentChange>();
  for (const source of after.objects) {
    const previous = originals.get(source.id);
    if (!previous?.componentLink || !source.componentLink) continue;
    const key = componentLinkKey(source.componentLink);
    if (key !== componentLinkKey(previous.componentLink) || !componentSourceChanged(previous, source)) continue;
    if (!changes.has(key)) changes.set(key, { previous, source });
  }
  return changes;
}

function sourceMemberOnPlate(node: ObjectNode, plateId: string): ObjectNode {
  const { componentLink: _, ...item } = node;
  const group = item.group && { ...item.group, members: item.group.members.map(member => sourceMemberOnPlate(member, plateId)) };
  return group ? { ...item, plateId, group } : { ...item, plateId };
}

export function copyComponentSource(instance: ObjectNode, source: ObjectNode, previous?: ObjectNode): ObjectNode {
  const { source: shape, group, role, color, colorMode, opacityPercent, designMaterial, linkedPattern, layoutGuides } = source;
  // A source edit may shift the geometry centre to keep its base or workplane fixed.
  // Express that shift in source coordinates and transfer it to each placed copy.
  const translationMm = previous && source.transform.translationMm.some((value, i) => value !== previous.transform.translationMm[i])
    ? new Vector3(...source.transform.translationMm).applyMatrix4(designMatrix(previous.transform).invert())
      .applyMatrix4(designMatrix(instance.transform)).toArray()
    : instance.transform.translationMm;
  const componentLink = instance.componentLink && source.componentLink
    ? { ...instance.componentLink, revision: source.componentLink.revision } : instance.componentLink;
  return {
    ...instance, componentLink, source: shape, group: group && { ...group, members: group.members.map(node => sourceMemberOnPlate(node, instance.plateId)) },
    role, color, colorMode, opacityPercent, designMaterial, linkedPattern, layoutGuides,
    faceSelection: undefined,
    transform: { ...instance.transform, translationMm, scale: [...source.transform.scale] },
  };
}

export function synchronizeComponentSources(design: Design, changes: ReadonlyMap<string, ComponentChange>,
  skip: ReadonlySet<string> = new Set()): Design {
  if (!changes.size) return design;
  const objects = design.objects.map(object => {
    const change = object.componentLink && changes.get(componentLinkKey(object.componentLink));
    return change && !skip.has(object.id) ? copyComponentSource(object, change.source, change.previous) : object;
  });
  return objects.some((object, index) => object !== design.objects[index])
    ? { ...design, revision: design.revision + 1, objects } : design;
}

export function detachComponentTree(object: ObjectNode, includeRoot: boolean): ObjectNode {
  const members = object.group?.members.map(member => detachComponentTree(member, true));
  const group = members?.some((member, index) => member !== object.group?.members[index]) && object.group
    ? { ...object.group, members } : object.group;
  if (includeRoot && object.componentLink) {
    const { componentLink: _, ...independent } = object;
    return { ...independent, group };
  }
  return group === object.group ? object : { ...object, group };
}

type Bounds = { min: Vec3; max: Vec3 };

export function linkedPlacementOffset(incoming: readonly Bounds[], occupied: readonly Bounds[], plate: Vec3, baseZ: number): Vec3 {
  const min = [0, 1, 2].map(axis => Math.min(...incoming.map(item => item.min[axis])));
  const max = [0, 1, 2].map(axis => Math.max(...incoming.map(item => item.max[axis])));
  const size = max.map((value, axis) => value - min[axis]);
  const gap = 5;
  if (baseZ < -0.005 || baseZ + size[2] > plate[2] + 0.005 || size[0] > plate[0] || size[1] > plate[1]) {
    throw new Error("This linked component does not fit on the active build plate.");
  }
  const candidates = [0, 1].map(axis => {
    const far = plate[axis] - size[axis];
    return [...new Set([0, far, Math.max(0, Math.min(far, min[axis])), ...occupied.flatMap(item =>
      [item.max[axis] + gap, item.min[axis] - size[axis] - gap])])].filter(value => value >= 0 && value <= far);
  });
  let best: Vec3 | undefined, score = Infinity;
  for (const x of candidates[0]) for (const y of candidates[1]) {
    const proposed = Math.hypot(x - min[0], y - min[1]);
    if (proposed >= score || occupied.some(item => x < item.max[0] + gap - 0.001 &&
      x + size[0] > item.min[0] - gap + 0.001 && y < item.max[1] + gap - 0.001 &&
      y + size[1] > item.min[1] - gap + 0.001)) continue;
    score = proposed;
    best = [x - min[0], y - min[1], baseZ - min[2]];
  }
  if (!best) throw new Error("There is no clear space for this linked component on the active plate.");
  return best;
}
