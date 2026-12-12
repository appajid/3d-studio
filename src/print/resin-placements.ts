import { Quaternion, Vector3 } from "three";
import type { ObjectNode } from "../create/design";
import { resinSourceKey, type HollowDraft, type ResinDrain } from "./resin-hollowing";

export function resolveResinDrains(draft: HollowDraft, objects: readonly ObjectNode[]): ResinDrain[] {
  if (!draft.active) return [];
  return draft.drains.flatMap(hole => {
    const part = objects.findIndex(object => object.id === hole.objectId && resinSourceKey(object.source) === hole.sourceKey);
    if (part < 0) return [];
    const transform = objects[part].transform;
    const rotation = new Quaternion(...transform.rotation);
    const scale = new Vector3(...transform.scale);
    if (transform.mirroredX) scale.x *= -1;
    const point = new Vector3(...hole.point).multiply(scale).applyQuaternion(rotation)
      .add(new Vector3(...transform.translationMm)).toArray();
    const inward = new Vector3(...hole.outward).divide(scale).applyQuaternion(rotation).normalize().negate().toArray();
    return [{ part, point, inward, diameterMm: hole.diameterMm, depthMm: hole.depthMm }];
  });
}
