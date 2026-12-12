import type { ViewportCamera } from "./viewport-camera";
import { recordRulerPoint, rulerMeasurement, type RulerPoint, type RulerPoints, type ScreenPoint } from "../create/measurement";
import { projectViewportPoint } from "./viewport-projection";

export type RulerSettings = { snap: boolean; keepStart: boolean; reset: number };
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const formatDelta = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3, signDisplay: "exceptZero" });
const sourceLabels = { vertex: "Model corner", surface: "Model surface", grid: "Plate grid", workplane: "Build plate" };

export function createRulerOverlay(host: HTMLElement) {
  const overlay = document.createElement("div");
  overlay.className = "viewport-ruler";
  overlay.hidden = true;
  host.append(overlay);

  function add(className: string, text = "") {
    const item = document.createElement("div");
    item.className = className;
    item.textContent = text;
    overlay.append(item);
    return item;
  }
  const line = add("ruler-line");
  const startMarker = add("ruler-point", "A");
  const endMarker = add("ruler-point", "B");
  const hoverMarker = add("ruler-point ruler-hover");
  const label = add("ruler-distance");
  const summary = add("ruler-summary");
  const instructions = document.createElement("strong");
  const offsets = document.createElement("span");
  summary.append(instructions, offsets);
  summary.setAttribute("role", "group");
  summary.setAttribute("aria-label", "Ruler measurement");
  for (const visual of [line, label, startMarker, endMarker, hoverMarker]) visual.setAttribute("aria-hidden", "true");

  let points: RulerPoints = {};
  let settings: RulerSettings | undefined;
  function position(element: HTMLElement, point?: ScreenPoint) {
    element.hidden = !point;
    if (point) {
      element.style.left = `${point.x}px`;
      element.style.top = `${point.y}px`;
    }
  }
  function write(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text;
  }

  return {
    configure(next: RulerSettings | undefined, geometryChanged: boolean) {
      if (geometryChanged || settings?.reset !== next?.reset || !next) points = {};
      settings = next;
      overlay.hidden = !next;
    },
    pick(point?: RulerPoint) {
      if (settings && point) points = recordRulerPoint(points, point, settings.keepStart);
    },
    draw(camera: ViewportCamera, hover?: RulerPoint) {
      if (!settings) return;
      camera.updateMatrixWorld();
      const size = { width: host.clientWidth, height: host.clientHeight };
      const end = points.end ?? (points.start ? hover : undefined);
      const screen = (point?: RulerPoint) => point && projectViewportPoint(point.point, camera, size);
      const a = screen(points.start);
      const b = screen(end);
      const hoverAt = screen(hover);
      const snapped = hover?.kind === "vertex" || hover?.kind === "grid";
      hoverMarker.classList.toggle("ruler-snapped", snapped);
      position(startMarker, a);
      position(endMarker, b);
      position(hoverMarker, hoverAt);
      line.hidden = !(a && b);
      line.classList.toggle("ruler-preview", !points.end);
      if (a && b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        line.style.left = `${a.x}px`;
        line.style.top = `${a.y}px`;
        line.style.width = `${Math.hypot(dx, dy)}px`;
        line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      }
      position(label, a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : undefined);
      if (points.start && end) {
        const { distance, delta } = rulerMeasurement(points.start.point, end.point);
        const text = `${format.format(distance)} mm`;
        write(label, text);
        write(instructions, points.end ? `Distance ${text}` : `Preview ${text}`);
        write(offsets, delta.map((value, index) => `Δ${"XYZ"[index]} ${formatDelta.format(value)} mm`).join(" · "));
      } else {
        write(instructions, points.start ? "Choose the second point" : "Choose the first point");
        write(offsets, points.start ? `A · ${sourceLabels[points.start.kind]}` : "Click the plate or a model");
      }
    },
    dispose() { overlay.remove(); },
  };
}
