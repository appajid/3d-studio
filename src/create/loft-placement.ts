import { Quaternion, Vector3 } from "three";
import type { ObjectNode } from "./design";
import { moveObjectBy } from "./precision";
import { loftBounds, type Loft } from "./loft";

export function changeLoftSections(object: ObjectNode, loft: Loft): ObjectNode {
  if (object.source.kind !== "loft") throw new Error("Choose a loft to edit.");
  const before = loftBounds(object.source.loft).center;
  const after = loftBounds(loft).center;
  const { scale, mirroredX, rotation } = object.transform;
  // Keep the workplane origin and bottom section fixed while its bounding centre changes.
  const shift = new Vector3(
    (after[0] - before[0]) * scale[0] * (mirroredX ? -1 : 1),
    (after[1] - before[1]) * scale[1],
    (after[2] - before[2]) * scale[2],
  ).applyQuaternion(new Quaternion(...rotation)).toArray();
  return { ...moveObjectBy(object, shift), source: { kind: "loft", loft } };
}
