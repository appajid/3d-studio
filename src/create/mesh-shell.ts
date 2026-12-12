import { Vector3 } from "three";
import { designMatrix } from "./affine";
import type { ObjectNode, Vec3 } from "./design";

export const shellWallRange = { min: 0.1, max: 200 };
export const shellTriangleLimit = 100_000;
export const shellOpeningLimit = 8;
export const shellDiameterRange = { min: 0.5, max: 200 };
export const shellOpeningAngleRange = { min: -180, max: 180 };
export const shellProfileKinds = ["ellipse", "rectangle", "slot"] as const;
export type ShellOpeningAnchor = { face: number; barycentric: Vec3 };
export type RoundShellOpenings = { diameterMm: number; anchors: ShellOpeningAnchor[] };
export type ShellOpeningProfile = {
  kind: typeof shellProfileKinds[number]; widthMm: number; heightMm: number; angleDeg: number;
};
export type ProfileShellOpenings = { profile: ShellOpeningProfile; anchors: ShellOpeningAnchor[] };
export type ShellOpeningSize = Pick<RoundShellOpenings, "diameterMm"> | ShellOpeningProfile;
export type ShellOpeningEntry = { anchor: ShellOpeningAnchor; size: ShellOpeningSize };
export type IndividualShellOpenings = { entries: ShellOpeningEntry[] };
export type SurfaceShellOpenings = RoundShellOpenings | ProfileShellOpenings | IndividualShellOpenings;
export type MeshShell = { sourcePath: string; wallMm: number; centerMm: Vec3; preserveCavities?: true } &
  ({ face: number; faces?: never; round?: never; surface?: never; individual?: never } |
    { faces: number[]; face?: never; round?: never; surface?: never; individual?: never } |
    { round: RoundShellOpenings; face?: never; faces?: never; surface?: never; individual?: never } |
    { surface: ProfileShellOpenings; face?: never; faces?: never; round?: never; individual?: never } |
    { individual: IndividualShellOpenings; face?: never; faces?: never; round?: never; surface?: never });

const isFaceIndex = (face: unknown) => typeof face === "number" && Number.isInteger(face) && face >= 0 && face < shellTriangleLimit;
const isOpeningLength = (value: unknown): value is number => typeof value === "number" && value >= shellDiameterRange.min && value <= shellDiameterRange.max;

function validAnchor(value: unknown): value is ShellOpeningAnchor {
  if (typeof value !== "object" || !value || !("face" in value) || !("barycentric" in value) ||
      Object.keys(value).some(key => key !== "face" && key !== "barycentric") || !isFaceIndex(value.face)) return false;
  const { barycentric } = value;
  return Array.isArray(barycentric) && barycentric.length === 3 &&
    barycentric.every((weight: unknown) => typeof weight === "number" && weight >= -1e-6 && weight <= 1 + 1e-6) &&
    Math.abs(barycentric.reduce((total: number, weight: number) => total + weight, 0) - 1) <= 1e-6;
}

function validAnchors(anchors: unknown): anchors is ShellOpeningAnchor[] {
  return Array.isArray(anchors) && anchors.length > 0 && anchors.length <= shellOpeningLimit && anchors.every(validAnchor);
}

export function validRoundShellOpenings(value: unknown): value is RoundShellOpenings {
  return typeof value === "object" && value !== null && "anchors" in value && "diameterMm" in value &&
    Object.keys(value).every(key => key === "anchors" || key === "diameterMm") &&
    isOpeningLength(value.diameterMm) && validAnchors(value.anchors);
}

export function validShellOpeningProfile(value: unknown): value is ShellOpeningProfile {
  if (typeof value !== "object" || !value || !("kind" in value) || !("widthMm" in value) ||
      !("heightMm" in value) || !("angleDeg" in value) ||
      Object.keys(value).some(key => !["kind", "widthMm", "heightMm", "angleDeg"].includes(key))) return false;
  const { kind, widthMm, heightMm, angleDeg } = value;
  return (kind === "ellipse" || kind === "rectangle" || kind === "slot") &&
    isOpeningLength(widthMm) && isOpeningLength(heightMm) && (kind !== "slot" || widthMm > heightMm) &&
    typeof angleDeg === "number" && angleDeg >= shellOpeningAngleRange.min && angleDeg <= shellOpeningAngleRange.max;
}

export function validProfileShellOpenings(value: unknown): value is ProfileShellOpenings {
  return typeof value === "object" && value !== null && "anchors" in value && "profile" in value &&
    Object.keys(value).every(key => key === "anchors" || key === "profile") &&
    validShellOpeningProfile(value.profile) && validAnchors(value.anchors);
}

export function validIndividualShellOpenings(value: unknown): value is IndividualShellOpenings {
  if (typeof value !== "object" || !value || !("entries" in value) ||
      Object.keys(value).some(key => key !== "entries") || !Array.isArray(value.entries) ||
      value.entries.length > shellOpeningLimit) return false;
  return value.entries.every(entry => {
    if (typeof entry !== "object" || !entry || Object.keys(entry).some(key => key !== "anchor" && key !== "size") ||
        !validAnchor(entry.anchor)) return false;
    const { size } = entry;
    return validShellOpeningProfile(size) || (typeof size === "object" && size !== null && "diameterMm" in size &&
      Object.keys(size).every(key => key === "diameterMm") && isOpeningLength(size.diameterMm));
  });
}

export function shellOpeningEntries(surface: SurfaceShellOpenings): ShellOpeningEntry[] {
  if ("entries" in surface) return surface.entries;
  const size = "profile" in surface ? surface.profile : { diameterMm: surface.diameterMm };
  return surface.anchors.map(anchor => ({ anchor, size }));
}

export function equalShellOpeningSizes(a: ShellOpeningSize, b: ShellOpeningSize) {
  if ("diameterMm" in a) return "diameterMm" in b && a.diameterMm === b.diameterMm;
  return "kind" in b && a.kind === b.kind && a.widthMm === b.widthMm && a.heightMm === b.heightMm &&
    a.angleDeg === b.angleDeg;
}

export function equalShellOpeningEntries(a: ShellOpeningEntry[], b: ShellOpeningEntry[]) {
  return a.length === b.length && a.every(({ anchor, size }, index) => {
    const other = b[index];
    return anchor.face === other.anchor.face && anchor.barycentric.every((weight, corner) =>
      Math.abs(weight - other.anchor.barycentric[corner]) < 1e-8) && equalShellOpeningSizes(size, other.size);
  });
}

export function shellSourceObject(object: ObjectNode, shell: MeshShell, dimensionsMm: Vec3): ObjectNode {
  const translationMm = new Vector3(...shell.centerMm).negate().applyMatrix4(designMatrix(object.transform)).toArray();
  return {
    ...object,
    source: { kind: "mesh", assetPath: shell.sourcePath, dimensionsMm },
    transform: { ...object.transform, translationMm },
  };
}

export function validShellFaces(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= shellOpeningLimit &&
    value.every(isFaceIndex) &&
    new Set(value).size === value.length;
}

export function validShellWall(value: unknown): value is number {
  return typeof value === "number" && value >= shellWallRange.min && value <= shellWallRange.max;
}

export function shelledObject(object: ObjectNode, assetPath: string, dimensionsMm: Vec3,
  shell: MeshShell, sourceCenterMm?: Vec3): ObjectNode {
  const previous = object.source.kind === "mesh" ? object.source.meshShell : undefined;
  if (!previous && !sourceCenterMm) throw new Error("The original shell center is missing.");
  const translationMm = previous
    ? new Vector3(...shell.centerMm).sub(new Vector3(...previous.centerMm))
      .applyMatrix4(designMatrix(object.transform)).toArray()
    : new Vector3(...shell.centerMm).add(new Vector3(...(sourceCenterMm ?? [0, 0, 0])))
      .add(new Vector3(...object.transform.translationMm)).toArray();
  return {
    ...object,
    source: { kind: "mesh", assetPath, dimensionsMm, meshShell: shell },
    transform: previous ? { ...object.transform, translationMm }
      : { translationMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  };
}
