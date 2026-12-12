import { Quaternion, Vector3 } from "three";
import type { ObjectNode } from "./design";
import { sketchBounds, type Sketch } from "./sketch";
import { moveObjectBy } from "./precision";

export function changeExtrudedSketch(object: ObjectNode, sketch: Sketch): ObjectNode {
  if (object.source.kind !== "extrusion") throw new Error("Choose an extrusion to edit its sketch.");
  const previous = object.source.sketch;
  const from = sketchBounds(previous.outline).center;
  const to = sketchBounds(sketch.outline).center;
  const { scale, rotation, mirroredX } = object.transform;
  // Keep the sketch origin and base plane fixed while the geometry centre changes.
  const shift = new Vector3(previous.centered ? 0 : (to[0] - from[0]) * scale[0] * (mirroredX ? -1 : 1),
    previous.centered ? 0 : (to[1] - from[1]) * scale[1], (sketch.depth - previous.depth) * scale[2] / 2)
    .applyQuaternion(new Quaternion(...rotation)).toArray();
  return { ...moveObjectBy(object, shift), source: { kind: "extrusion", sketch } };
}
