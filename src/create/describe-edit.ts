import { Vector3 } from "three";
import { designMatrix } from "./affine";
import type { ObjectNode, Vec3 } from "./design";
import { parseDesignQuantity } from "./design-quantity";
import { groupPathOnPlate } from "./groups";
import { moveObjectBy } from "./precision";
import { maxSketchSize, minSketchSize } from "./sketch";

const length = "([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)\\s*(?:mm|cm|in))";
const diameter = new RegExp(`^(?:make (?:this|it|the hole) ${length} in diameter|(?:set|change) (?:the )?diameter to ${length})$`);
const axial = new RegExp(`^move(?: (?:this|it|(?:its|the) cent(?:er|re)))?(?: by)? ${length} (?:along )?([+-]?[xyz])$`);
const inward = new RegExp(`^move(?: (?:this|it|(?:its|the) cent(?:er|re)))?(?: by)? ${length} (?:toward|towards) (?:the )?(?:cent(?:er|re)|middle)(?: of (?:the )?(?:plate|part|group))?$`);

export const describeExample = "Make this 5 mm in diameter and move its center 3 mm toward the middle of the plate.";

function circle(object: ObjectNode) {
  const source = object.source;
  return source.kind === "extrusion" && source.sketch.centered && source.sketch.outline.kind === "circle" &&
    !source.sketch.cutouts.length && !object.transform.shear &&
    Math.abs(object.transform.scale[0] - object.transform.scale[1]) < 1e-7 ? source.sketch.outline : undefined;
}

export function canDescribePath(path: readonly ObjectNode[]) {
  return path.length > 0 && path.every(object => !object.hidden && !object.locked && !object.linkedPattern && !object.componentLink);
}

/** A cutter is a better match than the stock when the user clicks its rim or wall. */
export function pickDescribedHole(root: ObjectNode, point: Vec3): ObjectNode[] | undefined {
  let best: { path: ObjectNode[]; delta: number } | undefined;
  let tied = false;
  function visit(path: ObjectNode[]) {
    const object = path.at(-1)!;
    if (!canDescribePath(path)) return;
    object.group?.members.forEach(child => visit([...path, child]));
    const placed = groupPathOnPlate(path).at(-1)!;
    const outline = circle(placed);
    if (!object.role || !outline || placed.source.kind !== "extrusion") return;
    const local = new Vector3(...point).applyMatrix4(designMatrix(placed.transform).invert());
    const radius = outline.diameter / 2;
    const scale = placed.transform.scale[0];
    const delta = Math.abs(Math.hypot(local.x, local.y) - radius) * scale;
    const rimTolerance = Math.min(0.75, radius * scale * 0.35);
    if (Math.abs(local.z) > placed.source.sketch.depth / 2 + 0.05 || delta > rimTolerance) return;
    if (best && Math.abs(best.delta - delta) < 0.03) tied = true;
    else if (!best || delta < best.delta) { best = { path, delta }; tied = false; }
  }
  visit([root]);
  return tied ? undefined : best?.path;
}

export type DescribedEdit = {
  object: ObjectNode;
  diameter?: { before: number; after: number };
  movement?: { before: Vec3; after: Vec3 };
};

export function describeEdit(object: ObjectNode, center: Vec3 | undefined, text: string): DescribedEdit {
  const outline = circle(object);
  let next = object;
  let changeDiameter: DescribedEdit["diameter"];
  let movement: DescribedEdit["movement"];
  const clauses = text.trim().toLowerCase().replace(/[.!]$/, "").trim().split(/\s*,?\s+and\s+/);
  const normal = new Vector3(0, 0, 1).transformDirection(designMatrix(object.transform));
  for (const clause of clauses) {
    const size = diameter.exec(clause);
    const axis = axial.exec(clause);
    const toward = inward.exec(clause);
    if (size && !changeDiameter) {
      if (!outline || object.source.kind !== "extrusion") throw new Error("Select an editable centered circular extrusion or through-hole to set its diameter.");
      const mm = parseDesignQuantity(size[1] ?? size[2], "length")!;
      const scale = object.transform.scale[0];
      const local = mm / scale;
      if (!(local >= minSketchSize && local <= maxSketchSize && mm >= minSketchSize && mm <= maxSketchSize)) {
        throw new Error("Enter a diameter within the supported range.");
      }
      changeDiameter = { before: outline.diameter * scale, after: mm };
      next = { ...next, source: { ...object.source, sketch: { ...object.source.sketch,
        outline: { ...outline, diameter: local } } } };
    } else if ((axis || toward) && !movement) {
      const mm = parseDesignQuantity((axis ?? toward)![1], "length")!;
      if (!Number.isFinite(mm) || mm === 0) throw new Error("Enter a non-zero distance with units.");
      const before = object.transform.translationMm;
      const offset = new Vector3();
      if (axis) {
        const direction = axis[2].at(-1)!;
        if (axis[2].length > 1 && mm < 0) throw new Error("Use a sign on the distance or the axis.");
        offset.setComponent("xyz".indexOf(direction), axis[2].startsWith("-") ? -mm : mm);
        if (object.role && Math.abs(offset.dot(normal)) > 1e-7) {
          throw new Error("Move this hole within its sketch plane.");
        }
      } else {
        if (!center || mm <= 0) throw new Error("Select a group member and enter a positive distance toward the group center.");
        offset.set(...center).sub(new Vector3(...before)).projectOnPlane(normal);
        const span = offset.length();
        if (span <= 1e-7 || mm > span + 1e-7) throw new Error("That move has no clear direction or goes past the group center.");
        offset.multiplyScalar(mm / span);
      }
      next = moveObjectBy(next, offset.toArray());
      movement = { before, after: next.transform.translationMm };
    } else {
      throw new Error("Describe one diameter change and/or one move. Include mm, cm, or in for each value.");
    }
  }
  if (!movement && changeDiameter?.before === changeDiameter?.after) throw new Error("The requested diameter is already set.");
  return { object: next, diameter: changeDiameter, movement };
}
