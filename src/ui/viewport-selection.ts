import type { ViewportCamera } from "./viewport-camera";
import { Vector3, type Mesh } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

type Point = { x: number; y: number };
type Rectangle = { left: number; right: number; top: number; bottom: number };

function rectangle(a: Point, b: Point): Rectangle {
  return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) };
}

export function boxHits(box: Rectangle, size: { width: number; height: number },
  meshes: Iterable<Mesh>, camera: ViewportCamera): string[] {
  camera.updateMatrixWorld();
  const near = camera.near + 1e-7;
  const hits: string[] = [];
  for (const mesh of meshes) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) continue;
    const corners = Array.from({ length: 8 }, (_, i) => new Vector3(
      i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z,
    ).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
    const points = corners.filter(point => point.z <= -near);
    for (const [i, point] of corners.entries()) {
      for (const bit of [1, 2, 4]) {
        if (i & bit) continue;
        const other = corners[i | bit];
        if ((point.z <= -near) !== (other.z <= -near)) {
          points.push(point.clone().lerp(other, (-near - point.z) / (other.z - point.z)));
        }
      }
    }
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const point of points) {
      const p = point.clone().applyMatrix4(camera.projectionMatrix);
      const x = (p.x + 1) * size.width / 2, y = (1 - p.y) * size.height / 2;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (left <= box.right && right >= box.left && top <= box.bottom && bottom >= box.top) hits.push(mesh.userData.id);
  }
  return hits;
}

export function createBoxSelection(canvas: HTMLCanvasElement, orbit: OrbitControls,
  canStart: (event: PointerEvent) => boolean, onSelect: (bounds: Rectangle, add: boolean) => void) {
  const outline = document.createElement("div");
  outline.className = "selection-box";
  outline.hidden = true;
  outline.setAttribute("aria-hidden", "true");
  canvas.parentElement?.append(outline);
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let drag: { id: number; start: Point; add: boolean } | undefined;

  function point(event: PointerEvent): Point {
    const frame = canvas.getBoundingClientRect();
    return { x: Math.min(frame.width, Math.max(0, event.clientX - frame.left)),
      y: Math.min(frame.height, Math.max(0, event.clientY - frame.top)) };
  }
  function finish(event?: PointerEvent) {
    if (!drag) return;
    const { id, start, add } = drag;
    drag = undefined;
    orbit.enabled = true;
    outline.hidden = true;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    if (event) {
      const end = point(event);
      if (Math.hypot(start.x - end.x, start.y - end.y) > 5) onSelect(rectangle(start, end), add);
      else if (!add) onSelect({ left: 0, right: 0, top: 0, bottom: 0 }, false);
    }
  }
  canvas.addEventListener("pointerdown", event => {
    if (drag) { event.stopImmediatePropagation(); return; }
    if (event.button !== 0 || !canStart(event)) return;
    drag = { id: event.pointerId, start: point(event), add: event.shiftKey };
    orbit.enabled = false;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, options);
  canvas.addEventListener("pointermove", event => {
    if (!drag) return;
    event.stopImmediatePropagation();
    if (event.pointerId !== drag.id) return;
    const box = rectangle(drag.start, point(event));
    outline.hidden = false;
    Object.assign(outline.style, { left: `${box.left}px`, top: `${box.top}px`,
      width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
  }, options);
  canvas.addEventListener("pointerup", event => {
    if (!drag) return;
    event.stopImmediatePropagation();
    if (drag.id === event.pointerId) finish(event);
  }, options);
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, event => { if (drag?.id === event.pointerId) finish(); }, options);
  }
  window.addEventListener("blur", () => finish(), options);
  window.addEventListener("keydown", event => {
    if (!drag) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") finish();
  }, options);
  return { cancel: () => finish(), dispose() { finish(); listeners.abort(); outline.remove(); } };
}
