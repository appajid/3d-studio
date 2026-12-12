import { Euler, MathUtils, Quaternion } from "three";
import type { ObjectNode, Quaternion as Rotation, Transform, Vec3 } from "./design";

export type AnimationPose = { positionMm: Vec3; rotation: Rotation; scaleFactor: number };
export type AnimationKey = AnimationPose & { timeMs: number };
export type AnimationTrack = { objectId: string; keys: AnimationKey[] };

export const maxAnimationTimeMs = 60_000;
export const maxAnimationTracks = 24;
export const maxAnimationKeys = 48;
export const minAnimationScale = 0.01;
export const maxAnimationScale = 10;

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function validAnimationTime(value: unknown): value is number {
  return finite(value) && Number.isInteger(value) && value >= 0 && value <= maxAnimationTimeMs;
}

export function validAnimationKey(key: unknown, positionLimit: number): key is AnimationKey {
  return record(key) && Object.keys(key).length === 4 && validAnimationTime(key.timeMs) &&
    Array.isArray(key.positionMm) && key.positionMm.length === 3 &&
    key.positionMm.every(value => finite(value) && Math.abs(value) <= positionLimit) &&
    Array.isArray(key.rotation) && key.rotation.length === 4 && key.rotation.every(finite) &&
    Math.abs(Math.hypot(...key.rotation) - 1) <= 0.00001 &&
    finite(key.scaleFactor) && key.scaleFactor >= minAnimationScale && key.scaleFactor <= maxAnimationScale;
}

export function validAnimationTracks(tracks: unknown, objectIds: ReadonlySet<string>, positionLimit: number): tracks is AnimationTrack[] {
  if (!Array.isArray(tracks) || !tracks.length || tracks.length > maxAnimationTracks) return false;
  const seen = new Set<string>();
  return tracks.every(track => {
    if (!record(track) || Object.keys(track).length !== 2 || typeof track.objectId !== "string" ||
        !objectIds.has(track.objectId) || seen.has(track.objectId) || !Array.isArray(track.keys) ||
        !track.keys.length || track.keys.length > maxAnimationKeys) return false;
    seen.add(track.objectId);
    let previous = -1;
    return track.keys.every(key => {
      if (!validAnimationKey(key, positionLimit) || key.timeMs <= previous) return false;
      previous = key.timeMs;
      return true;
    });
  });
}

export function animationDuration(tracks: readonly AnimationTrack[]) {
  return Math.max(0, ...tracks.map(track => track.keys.at(-1)?.timeMs ?? 0));
}

export function initialPose(transform: Transform): AnimationPose {
  return { positionMm: transform.translationMm, rotation: transform.rotation, scaleFactor: 1 };
}

export function poseAngles(rotation: Rotation): Vec3 {
  const { x, y, z } = new Euler().setFromQuaternion(new Quaternion(...rotation), "XYZ");
  return [x, y, z].map(MathUtils.radToDeg) as Vec3;
}

export function poseRotation([x, y, z]: Vec3): Rotation {
  return new Quaternion().setFromEuler(new Euler(
    MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), "XYZ",
  )).normalize().toArray();
}

export function sampleAnimation(keys: readonly AnimationKey[], timeMs: number): AnimationPose {
  const next = keys.findIndex(key => key.timeMs >= timeMs);
  if (next === -1) return keys[keys.length - 1];
  const right = keys[next];
  if (next === 0 || right.timeMs === timeMs) return right;
  const left = keys[next - 1];
  const blend = (timeMs - left.timeMs) / (right.timeMs - left.timeMs);
  return {
    positionMm: left.positionMm.map((value, axis) => MathUtils.lerp(value, right.positionMm[axis], blend)) as Vec3,
    rotation: new Quaternion(...left.rotation).slerp(new Quaternion(...right.rotation), blend).normalize().toArray(),
    scaleFactor: MathUtils.lerp(left.scaleFactor, right.scaleFactor, blend),
  };
}

export function animatedObjects(objects: ObjectNode[], tracks: readonly AnimationTrack[], timeMs: number) {
  const trackById = new Map(tracks.map(track => [track.objectId, track.keys]));
  return objects.map(object => {
    const keys = trackById.get(object.id);
    if (!keys?.length) return object;
    const pose = sampleAnimation(keys, timeMs);
    return { ...object, transform: { ...object.transform, translationMm: pose.positionMm, rotation: pose.rotation,
      scale: object.transform.scale.map(value => value * pose.scaleFactor) as Vec3 } };
  });
}
