import { visibleHeight, type ViewportCamera } from "./viewport-camera";
import { Box3, Vector3 } from "three";

export function scrollRange(min: number, max: number, center: number, visible: number) {
  const start = Math.min(min, center - visible / 2);
  const width = Math.max(max, center + visible / 2) - start;
  return { start, width, offset: Math.max(0, center - visible / 2 - start) };
}

export function createViewportScrollbars(host: HTMLElement, activeCamera: () => ViewportCamera, target: Vector3, pan: (delta: Vector3) => void) {
  const bounds = new Box3();
  const point = new Vector3();
  const axes = (["x", "y"] as const).map(axis => {
    const horizontal = axis === "x";
    const element = document.createElement("div");
    const content = document.createElement("div");
    element.className = `viewport-scrollbar viewport-scroll-${axis}`;
    element.setAttribute("role", "region");
    element.setAttribute("aria-label", horizontal ? "Horizontal canvas scroller" : "Vertical canvas scroller");
    element.tabIndex = 0;
    element.hidden = true;
    element.append(content);
    host.append(element);
    return { horizontal, element, content, direction: new Vector3(), expected: 0, start: 0, travel: 0 };
  });

  for (const axis of axes) axis.element.addEventListener("scroll", () => {
    const { element, horizontal } = axis;
    const position = horizontal ? element.scrollLeft : element.scrollTop;
    if (element.hidden || Math.abs(position - axis.expected) < 0.5) return;
    const pixels = horizontal ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
    if (pixels <= 0) return;
    const world = axis.start + axis.travel * position / pixels;
    pan(axis.direction.clone().multiplyScalar(world - target.dot(axis.direction)));
  });

  return {
    updateBounds(next: Box3) { bounds.copy(next); },
    draw() {
      const camera = activeCamera();
      const height = visibleHeight(camera, target);
      for (const axis of axes) {
        const { horizontal, element, content, direction } = axis;
        direction.set(horizontal ? 1 : 0, horizontal ? 0 : -1, 0).applyQuaternion(camera.quaternion);
        let min = Infinity, max = -Infinity;
        for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            const projected = point.set(x, y, z).dot(direction);
            min = Math.min(min, projected);
            max = Math.max(max, projected);
          }
        }
        const visible = horizontal ? height * host.clientWidth / Math.max(1, host.clientHeight) : height;
        const canvasPixels = horizontal ? host.clientWidth : host.clientHeight;
        const pad = visible * 8 / Math.max(1, canvasPixels);
        const range = scrollRange(min - pad, max + pad, target.dot(direction), visible);
        axis.travel = range.width - visible;
        axis.start = range.start + visible / 2;
        element.hidden = bounds.isEmpty() || axis.travel <= 3 * visible / Math.max(1, canvasPixels);
        if (element.hidden) continue;
        const viewPixels = horizontal ? element.clientWidth : element.clientHeight;
        const totalPixels = Math.min(1_000_000, Math.ceil(viewPixels * range.width / visible));
        content.style[horizontal ? "width" : "height"] = `${totalPixels}px`;
        const scrollPixels = (horizontal ? element.scrollWidth : element.scrollHeight) - viewPixels;
        if (horizontal) element.scrollLeft = scrollPixels * range.offset / axis.travel;
        else element.scrollTop = scrollPixels * range.offset / axis.travel;
        axis.expected = horizontal ? element.scrollLeft : element.scrollTop;
      }
    },
    dispose() { for (const axis of axes) axis.element.remove(); },
  };
}
