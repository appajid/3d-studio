import { Quaternion, Vector3 } from "three";
import type { ObjectNode } from "./design";
import { moveObjectBy } from "./precision";
import { revolveBounds, type Revolve } from "./revolve";

export function changeRevolvedProfile(object: ObjectNode, revolve: Revolve): ObjectNode {
  if (object.source.kind !== "revolve") throw new Error("Choose a revolved profile to edit.");
  const previous = revolveBounds(object.source.revolve);
  const next = revolveBounds(revolve);
  const { scale, mirroredX, rotation } = object.transform;
  const shift = new Vector3(
    (next.center[0] - previous.center[0]) * scale[0] * (mirroredX ? -1 : 1),
    (next.center[1] - previous.center[1]) * scale[1],
    (next.size[2] - previous.size[2]) / 2 * scale[2],
  ).applyQuaternion(new Quaternion(...rotation)).toArray();
  return { ...moveObjectBy(object, shift), source: { kind: "revolve", revolve } };
}
