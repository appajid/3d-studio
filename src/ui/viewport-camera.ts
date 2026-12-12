import { Vector3, type OrthographicCamera, type PerspectiveCamera } from "three";

export type ViewportCamera = PerspectiveCamera | OrthographicCamera;
export const perspectiveFov = 38;
export const orbitDirection = new Vector3(1, -1.4, 0.93);
export const principalViews = {
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
} as const;

export type PrincipalView = keyof typeof principalViews;
export type CameraView = "iso" | "orthographic" | PrincipalView;
export type View = CameraView | "fit";

export function perspectiveHeight(distance: number, fov = perspectiveFov) {
  return 2 * distance * Math.tan(fov * Math.PI / 360);
}

export function visibleHeight(camera: ViewportCamera, target: Vector3) {
  return "isOrthographicCamera" in camera
    ? (camera.top - camera.bottom) / camera.zoom
    : perspectiveHeight(camera.position.distanceTo(target), camera.fov) / camera.zoom;
}

export function setOrthographicFrustum(camera: OrthographicCamera, height: number, aspect: number) {
  camera.top = height / 2;
  camera.bottom = -camera.top;
  camera.right = camera.top * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
}

export function alignPrincipalView(camera: ViewportCamera, target: Vector3, view: PrincipalView, distance: number) {
  const vertical = view === "top" || view === "bottom";
  const [x, y, z] = principalViews[view];
  camera.up.set(0, vertical ? 1 : 0, vertical ? 0 : 1);
  camera.position.set(x, y, z).multiplyScalar(distance).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}
