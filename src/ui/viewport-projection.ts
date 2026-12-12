import type { ViewportCamera } from "./viewport-camera";
import { Vector3 } from "three";
import type { Vec3 } from "../create/design";
import type { ScreenPoint } from "../create/measurement";

export function projectViewportPoint(point: Vec3, camera: ViewportCamera, size: { width: number; height: number }): ScreenPoint | undefined {
  const projected = new Vector3(...point).applyMatrix4(camera.matrixWorldInverse);
  if (projected.z >= -camera.near || projected.z < -camera.far) return undefined;
  projected.applyMatrix4(camera.projectionMatrix);
  return { x: (projected.x + 1) * size.width / 2, y: (1 - projected.y) * size.height / 2 };
}
