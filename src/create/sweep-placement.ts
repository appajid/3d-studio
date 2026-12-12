import { Quaternion, Vector3 } from "three";
import type { ObjectNode } from "./design";
import { moveObjectBy } from "./precision";
import { sweepBounds, type Sweep } from "./sweep";

export function changeSweptProfile(object: ObjectNode, sweep: Sweep): ObjectNode {
  if (object.source.kind !== "sweep") throw new Error("Choose a swept profile to edit.");
  const previous = sweepBounds(object.source.sweep), next = sweepBounds(sweep);
  const { scale, mirroredX, rotation } = object.transform;
  // Keep the drawing origin in the workplane and the bottom of the section fixed.
  const shift = new Vector3(
    (next.center[0] - previous.center[0]) * scale[0] * (mirroredX ? -1 : 1),
    (next.center[1] - previous.center[1]) * scale[1],
    (next.size[2] - previous.size[2]) * scale[2] / 2,
  ).applyQuaternion(new Quaternion(...rotation)).toArray();
  return { ...moveObjectBy(object, shift), source: { kind: "sweep", sweep } };
}
