import type { ViewportCamera } from "./viewport-camera";
import type { DesignNote } from "../create/design";
import { projectViewportPoint } from "./viewport-projection";

export function createViewportNotes(host: HTMLElement, choose: (id: string) => void) {
  const layer = document.createElement("div");
  layer.className = "canvas-notes";
  layer.setAttribute("aria-label", "Notes on the canvas");
  layer.setAttribute("role", "group");
  host.append(layer);
  const items = new Map<string, { note: DesignNote; button: HTMLButtonElement }>();
  return {
    update(notes: readonly DesignNote[], interactive: boolean) {
      layer.classList.toggle("notes-inactive", !interactive);
      const visible = new Set(notes.map(note => note.id));
      for (const [id, item] of items) {
        if (!visible.has(id)) { item.button.remove(); items.delete(id); }
      }
      for (const note of notes) {
        const item = items.get(note.id);
        if (item?.note === note) { item.button.disabled = !interactive; continue; }
        const button = item?.button ?? document.createElement("button");
        if (!item) {
          button.type = "button";
          button.className = "canvas-note";
          button.addEventListener("click", () => choose(note.id));
          layer.append(button);
        }
        button.disabled = !interactive;
        button.textContent = note.text.split("\n", 1)[0];
        button.title = note.text;
        button.setAttribute("aria-label", `Edit canvas note: ${note.text}`);
        items.set(note.id, { note, button });
      }
    },
    draw(camera: ViewportCamera) {
      if (!items.size) return;
      camera.updateMatrixWorld();
      const size = { width: host.clientWidth, height: host.clientHeight };
      for (const { note, button } of items.values()) {
        const point = projectViewportPoint(note.point, camera, size);
        button.hidden = !point || point.x < 0 || point.y < 0 || point.x > size.width || point.y > size.height;
        if (point) {
          button.style.left = `${point.x}px`;
          button.style.top = `${point.y}px`;
        }
      }
    },
    dispose() { items.clear(); layer.remove(); },
  };
}
