import { Quaternion, Vector3 } from "three";
import { componentLinkKey } from "./component-links";
import { maxTranslationMm, type ObjectNode, type Vec3 } from "./design";
import { maxPatternInstances, type PatternAxis } from "./pattern";
import { moveObjectBy } from "./precision";

export type AssetPatternSettings =
  | { kind: "linear"; count: number; axis: PatternAxis; spacing: number }
  | { kind: "circular"; count: number; radius: number; sweep: number };

export type AssetPattern = { memberIds: string[]; settings: AssetPatternSettings; rotationDeg?: number };

export function validAssetPatternRotation(value: unknown) {
  return value === undefined || typeof value === "number" && value >= 0 && value < 360;
}

function rotatePatternOffset(x: number, y: number, angleDeg: number): [number, number] {
  const radians = angleDeg * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  return [x * c - y * s, x * s + y * c];
}

export function isAssetPatternSettings(value: unknown): value is AssetPatternSettings {
  if (!value || typeof value !== "object") return false;
  const settings = value as Partial<AssetPatternSettings>;
  if (typeof settings.count !== "number" || !Number.isInteger(settings.count) ||
      settings.count < 2 || settings.count > maxPatternInstances) return false;
  if (settings.kind === "linear") {
    return (settings.axis === "X" || settings.axis === "Y") && typeof settings.spacing === "number" &&
      Math.abs(settings.spacing) >= 0.001 && Math.abs(settings.spacing) <= maxTranslationMm;
  }
  return settings.kind === "circular" && typeof settings.radius === "number" &&
    settings.radius >= 0.001 && settings.radius <= maxTranslationMm &&
    typeof settings.sweep === "number" && Math.abs(settings.sweep) >= 0.001 && Math.abs(settings.sweep) <= 360;
}

export function assetPatternAngleStep(settings: Extract<AssetPatternSettings, { kind: "circular" }>) {
  return settings.sweep / (Math.abs(settings.sweep) === 360 ? settings.count : settings.count - 1);
}

export function validAssetPatternMembers(pattern: AssetPattern, objects: ReadonlyMap<string, ObjectNode>) {
  const first = objects.get(pattern.memberIds[0]);
  if (!first?.componentLink || pattern.memberIds.length !== pattern.settings.count ||
      new Set(pattern.memberIds).size !== pattern.memberIds.length) return false;
  const key = componentLinkKey(first.componentLink);
  return pattern.memberIds.every(id => {
    const object = objects.get(id);
    return object?.componentLink && !object.role && componentLinkKey(object.componentLink) === key;
  });
}

export function assetPatternCopies(anchor: ObjectNode, pattern: AssetPattern, objects: ReadonlyMap<string, ObjectNode>) {
  const { settings, memberIds, rotationDeg = 0 } = pattern;
  const [x, y, z] = anchor.transform.translationMm;
  return memberIds.slice(1).map((id, index): ObjectNode => {
    const step = index + 1;
    const previous = objects.get(id);
    let dx = 0, dy = 0;
    if (settings.kind === "linear") {
      if (settings.axis === "X") dx = step * settings.spacing;
      else dy = step * settings.spacing;
    } else {
      const angle = step * assetPatternAngleStep(settings) * Math.PI / 180;
      dx = settings.radius * (Math.cos(angle) - 1);
      dy = settings.radius * Math.sin(angle);
    }
    const [rotatedX, rotatedY] = rotatePatternOffset(dx, dy, rotationDeg);
    const position: Vec3 = [x + rotatedX, y + rotatedY, previous?.transform.translationMm[2] ?? z];
    if (position.some(value => !Number.isFinite(value) || Math.abs(value) > maxTranslationMm)) {
      throw new Error("This pattern exceeds the supported placement range.");
    }
    const copy = previous ?? { ...anchor, id, name: `${anchor.name.slice(0, 65).trimEnd()} copy ${step + 1}` };
    return { ...copy, transform: { ...copy.transform, translationMm: position } };
  });
}

export function assetPatternPivot(pattern: AssetPattern, anchor: ObjectNode): Vec3 {
  const { settings, rotationDeg = 0 } = pattern;
  const [x, y, z] = anchor.transform.translationMm;
  const halfSpan = settings.kind === "linear" ? (settings.count - 1) * settings.spacing / 2 : 0;
  const [pivotX, pivotY] = rotatePatternOffset(settings.kind === "circular" ? -settings.radius
    : settings.axis === "X" ? halfSpan : 0, settings.kind === "linear" && settings.axis === "Y" ? halfSpan : 0, rotationDeg);
  return [x + pivotX, y + pivotY, z];
}

export function transformAssetPattern(pattern: AssetPattern, members: readonly ObjectNode[], moveMm: Vec3, turnDeg: number) {
  if (!moveMm.every(Number.isFinite) || !Number.isFinite(turnDeg)) throw new Error("Enter a valid move and rotation.");
  const turn = turnDeg % 360;
  if (turn === 0) return { pattern, members: moveMm.some(Boolean)
    ? members.map(object => moveObjectBy(object, moveMm)) : members };
  const pivot = new Vector3(...assetPatternPivot(pattern, members[0]));
  const turnRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turn * Math.PI / 180);
  const rotated = members.map(object => {
    const delta = new Vector3(...object.transform.translationMm).sub(pivot).applyQuaternion(turnRotation).add(pivot)
      .sub(new Vector3(...object.transform.translationMm)).add(new Vector3(...moveMm));
    const moved = moveObjectBy(object, delta.toArray());
    return { ...moved, transform: { ...moved.transform,
      rotation: turnRotation.clone().multiply(new Quaternion(...object.transform.rotation)).normalize().toArray(),
    } };
  });
  const angle = (((pattern.rotationDeg ?? 0) + turn) % 360 + 360) % 360;
  return { pattern: { ...pattern, rotationDeg: angle || undefined }, members: rotated };
}

export function assetPatternSize(settings: AssetPatternSettings) {
  return settings.kind === "circular" ? settings.radius : Math.abs(settings.spacing);
}

export function assetPatternSizeDirection(pattern: AssetPattern): Vec3 {
  const { settings, rotationDeg = 0 } = pattern;
  const basis = settings.kind === "linear"
    ? (settings.axis === "Y" ? 90 : 0) + (settings.spacing < 0 ? 180 : 0) : 0;
  const [x, y] = rotatePatternOffset(1, 0, rotationDeg + basis);
  return [x, y, 0];
}

export function resizeAssetPattern(pattern: AssetPattern, members: readonly ObjectNode[], sizeMm: number) {
  const { settings } = pattern;
  const sizeChange = sizeMm - assetPatternSize(settings);
  if (Math.abs(sizeChange) < 1e-6) return { pattern, members };
  const sized: AssetPattern = { ...pattern, settings: settings.kind === "circular" ? { ...settings, radius: sizeMm }
    : { ...settings, spacing: Math.sign(settings.spacing) * sizeMm } };
  if (!isAssetPatternSettings(sized.settings)) throw new Error("Enter a spacing or radius within the supported range.");
  // Move the first circular member along its spoke so the circle center stays fixed.
  const anchor = settings.kind === "circular" ? moveObjectBy(members[0],
    new Vector3(...assetPatternSizeDirection(pattern)).multiplyScalar(sizeChange).toArray()) : members[0];
  const indexed = new Map(members.map(object => [object.id, object]));
  return { pattern: sized, members: [anchor, ...assetPatternCopies(anchor, sized, indexed)] };
}

export function sweepAssetPattern(pattern: AssetPattern, members: readonly ObjectNode[], sweepDeg: number) {
  const { settings } = pattern;
  if (settings.kind !== "circular" || Math.abs(settings.sweep - sweepDeg) < 1e-6) return { pattern, members };
  const swept: AssetPattern = { ...pattern, settings: { ...settings, sweep: sweepDeg } };
  if (!isAssetPatternSettings(swept.settings)) throw new Error("Enter a nonzero sweep of up to 360 degrees.");
  const indexed = new Map(members.map(object => [object.id, object]));
  const anchor = members[0];
  return { pattern: swept, members: [anchor, ...assetPatternCopies(anchor, swept, indexed)] };
}
