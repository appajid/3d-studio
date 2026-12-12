import { Quaternion, Vector3 } from "three";
import { localDimensions, type ObjectNode, type Quaternion as Rotation, type Vec3 } from "./design";
import { moveObjectBy } from "./precision";
import type { FitReport } from "../prepare/plate";

export type PlacementTarget = { kind: "workplane"; point: Vec3 } |
  { kind: "surface"; point: Vec3; outward: Vec3 } |
  { kind: "face-workplane"; point: Vec3; outward: Vec3; rotation: Rotation };
export type PlacementMode = "workplane" | "surface";
export const placementSteps = [0, 0.1, 0.5, 1, 5] as const;
export type PlacementStep = typeof placementSteps[number];

export function snapWorkplanePoint(point: Vec3, plate: Vec3, step: PlacementStep): Vec3 | undefined {
  const [x, y] = point;
  if (![x, y].every(Number.isFinite) || x < 0 || y < 0 || x > plate[0] || y > plate[1]) return undefined;
  if (step === 0) return [x, y, 0];
  const snap = (value: number, max: number) => Math.min(max, Number((Math.round(value / step) * step).toFixed(6)));
  return [snap(x, plate[0]), snap(y, plate[1]), 0];
}

export function placeDesignObject(object: ObjectNode, target: PlacementTarget): ObjectNode {
  const up = new Vector3(0, 0, 1);
  const normal = target.kind === "workplane" ? up : new Vector3(...target.outward).normalize();
  const rotation = target.kind === "face-workplane" ? target.rotation
    : new Quaternion().setFromUnitVectors(up, normal).toArray();
  const height = localDimensions(object)[2] * object.transform.scale[2];
  const translation = new Vector3(...target.point).addScaledVector(normal, height / 2);
  const placed = moveObjectBy(object, translation.sub(new Vector3(...object.transform.translationMm)).toArray());
  return { ...placed, transform: { ...placed.transform, rotation } };
}

export type AlignmentAnchor = "unchanged" | "min" | "center" | "max";
export type AlignmentAxes = [AlignmentAnchor, AlignmentAnchor, AlignmentAnchor];

function anchorPosition(report: FitReport, axis: number, anchor: Exclude<AlignmentAnchor, "unchanged">) {
  if (anchor === "min") return report.min[axis];
  if (anchor === "max") return report.max[axis];
  return (report.min[axis] + report.max[axis]) / 2;
}

export function alignDesignObject(object: ObjectNode, fixedId: string, reports: FitReport[], axes: AlignmentAxes): ObjectNode {
  const moving = reports.find(report => report.id === object.id);
  const fixed = reports.find(report => report.id === fixedId);
  if (!moving || !fixed || fixed === moving) throw new Error("Choose a different object as the alignment reference.");
  const offset = axes.map((anchor, axis) => anchor === "unchanged" ? 0 :
    anchorPosition(fixed, axis, anchor) - anchorPosition(moving, axis, anchor)) as Vec3;
  return offset.every(value => Math.abs(value) < 0.000001) ? object : moveObjectBy(object, offset);
}


export function alignDesignSelection(objects: ObjectNode[], fixedId: string, reports: FitReport[], axes: AlignmentAxes): ObjectNode[] {
  if (objects.length < 2 || !objects.some(object => object.id === fixedId)) {
    throw new Error("Choose a fixed reference from the selected objects.");
  }
  if (objects.some(object => object.hidden || object.locked)) {
    throw new Error("Show and unlock the selected objects before aligning.");
  }
  return objects.map(object => object.id === fixedId ? object : alignDesignObject(object, fixedId, reports, axes));
}
