import { assetPatternPivot, assetPatternSize, type AssetPattern } from "../create/asset-pattern";
import type { ViewportCamera } from "./viewport-camera";
import { Box3, Object3D, Vector3, type Scene } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { assetPatternSizeHandle, assetPatternViewportSize, assetPatternViewportSweep, assetPatternViewportTransform, viewportTurnAboutZ, groupTransformReadout, groupViewportTransform, transformReadout, viewportTransform,
  type AssetPatternCanvasEdit, type TransformReadout, type ViewportTool, type ViewportTransformDraft } from "../create/viewport-transform";
import type { ObjectNode, Transform, Vec3 } from "../create/design";

export function showTransform(target: Object3D, object: ObjectNode) {
  applyTransform(target, object.transform);
}

function applyTransform(target: Object3D, { translationMm, rotation, scale }: Transform) {
  target.position.set(...translationMm);
  target.quaternion.set(...rotation);
  target.scale.set(...scale);
  target.updateMatrixWorld();
}

type Member = { object: ObjectNode; visual: Object3D };
type Binding = {
  members: readonly Member[]; originals: readonly ObjectNode[]; tool: ViewportTool;
  base: Transform; size: Vec3; pattern?: AssetPattern;
};
type Draft = ViewportTransformDraft;

export function createViewportHandles(canvas: HTMLCanvasElement, scene: Scene, camera: ViewportCamera,
  orbit: OrbitControls, draw: () => void, preview: (readout: TransformReadout | null) => void,
  commit: (originals: readonly ObjectNode[], next: readonly ObjectNode[], edit?: AssetPatternCanvasEdit) => void) {
  const handles = new TransformControls(camera);
  const helper = handles.getHelper();
  const proxy = new Object3D();
  scene.add(proxy, helper);
  handles.detach();
  handles.setSize(0.92);
  handles.addEventListener("change", draw);

  let binding: Binding | undefined;
  let drag: { id: number; next: Draft; sweepTurn?: { previous: number; total: number } } | undefined;
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };

  function coordinates(event: PointerEvent, button = event.button) {
    const rect = canvas.getBoundingClientRect();
    // Three expects normalized pointer coordinates even though its types say DOM PointerEvent.
    return { x: (event.clientX - rect.left) / rect.width * 2 - 1,
      y: -(event.clientY - rect.top) / rect.height * 2 + 1, button } as PointerEvent;
  }

  function originalDraft(active: Binding): Draft {
    return { objects: active.originals, transform: active.base };
  }
  function showDraft(active: Binding, draft: Draft) {
    active.members.forEach(({ visual }, index) => showTransform(visual, draft.objects[index]));
    applyTransform(proxy, draft.transform);
  }
  function publish(active: Binding, draft: Draft) {
    if (active.tool === "pattern-size") {
      if (active.pattern) preview({
        label: active.pattern.settings.kind === "linear" ? "Center spacing" : "Radius",
        values: [draft.patternEdit?.op === "resize-asset-pattern" ? draft.patternEdit.sizeMm : assetPatternSize(active.pattern.settings)],
        unit: "mm",
      });
      return;
    }
    if (active.tool === "pattern-sweep") {
      const settings = active.pattern?.settings;
      if (settings?.kind === "circular") preview({
        label: "Sweep", unit: "°",
        values: [draft.patternEdit?.op === "sweep-asset-pattern" ? draft.patternEdit.sweepDeg : settings.sweep],
      });
      return;
    }
    const reading = active.members.length === 1 ? transformReadout(draft.objects[0], active.tool)
      : groupTransformReadout(draft.transform, active.size, active.tool);
    preview(active.pattern && active.tool === "translate" ? { ...reading, label: "Pattern center" } : reading);
  }
  function finish(keep: boolean) {
    if (!drag || !binding) return;
    const { id, next } = drag;
    const active = binding;
    drag = undefined;
    handles.pointerUp(null);
    orbit.enabled = true;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    const result = keep ? next : originalDraft(active);
    showDraft(active, result);
    publish(active, result);
    if (result.objects !== active.originals) commit(active.originals, result.objects, result.patternEdit);
    draw();
  }

  canvas.addEventListener("pointerdown", event => {
    if (drag) { event.stopImmediatePropagation(); return; }
    if (!binding || event.button !== 0 || event.shiftKey) return;
    scene.updateMatrixWorld(true);
    handles.camera.updateMatrixWorld();
    const pointer = coordinates(event);
    handles.pointerHover(pointer);
    if (!handles.axis) return;
    // The gizmo aligns its interaction plane to the axis selected by the hover test.
    helper.updateMatrixWorld(true);
    handles.pointerDown(pointer);
    if (!handles.dragging) return;
    drag = { id: event.pointerId, next: originalDraft(binding) };
    orbit.enabled = false;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopImmediatePropagation();
    publish(binding, drag.next);
  }, options);

  canvas.addEventListener("pointermove", event => {
    if (!binding) return;
    if (!drag) { handles.pointerHover(coordinates(event)); return; }
    event.stopImmediatePropagation();
    if (event.pointerId !== drag.id) return;
    handles.pointerMove(coordinates(event, -1));
  }, options);

  handles.addEventListener("objectChange", () => {
    if (!drag || !binding) return;
    const candidate: Transform = {
      translationMm: proxy.position.toArray(), rotation: proxy.quaternion.toArray(), scale: proxy.scale.toArray(),
    };
    if (binding.tool === "pattern-sweep") {
      if (!binding.pattern) return;
      const current = viewportTurnAboutZ(candidate.rotation);
      const last = drag.sweepTurn ?? { previous: 0, total: 0 };
      const delta = ((current - last.previous + 540) % 360) - 180;
      const total = last.total + delta;
      drag.sweepTurn = { previous: current, total };
      drag.next = assetPatternViewportSweep(binding.pattern, binding.originals, binding.base, total);
      // Keep Three's drag angle continuous even when the model reaches the sweep limit.
      drag.next.transform = candidate;
    } else if (binding.tool === "pattern-size") {
      if (!binding.pattern) return;
      drag.next = assetPatternViewportSize(binding.pattern, binding.originals, binding.base, candidate);
    } else if (binding.pattern && binding.tool !== "scale") {
      drag.next = assetPatternViewportTransform(binding.pattern, binding.originals, binding.base, candidate, binding.tool);
    } else if (binding.members.length === 1) {
      const original = binding.originals[0];
      const object = viewportTransform(original, candidate, binding.tool);
      drag.next = { objects: object === original ? binding.originals : [object], transform: object.transform };
    } else {
      drag.next = groupViewportTransform(binding.originals, binding.base.translationMm, candidate, binding.tool);
    }
    showDraft(binding, drag.next);
    publish(binding, drag.next);
  });

  canvas.addEventListener("pointerup", event => {
    if (!drag) return;
    event.stopImmediatePropagation();
    if (event.pointerId === drag.id) finish(true);
  }, options);
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, event => {
      if (drag?.id === event.pointerId) finish(false);
    }, options);
  }
  canvas.addEventListener("pointerleave", () => {
    if (!drag && binding) handles.axis = null;
  }, options);
  window.addEventListener("blur", () => finish(false), options);
  window.addEventListener("keydown", event => {
    if (!drag) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") finish(false);
  }, options);

  return {
    setCamera(next: ViewportCamera) { handles.camera = next; handles.axis = null; },
    sync(members: readonly Member[] = [], tool?: ViewportTool, pattern?: AssetPattern) {
      if (binding && binding.tool === tool && binding.pattern === pattern && members.length === binding.members.length &&
          members.every((member, i) => member.object === binding!.members[i].object && member.visual === binding!.members[i].visual)) {
        if (drag) showDraft(binding, drag.next);
        return;
      }
      if (!binding && (!members.length || !tool)) return;
      finish(false);
      if (members.length && tool) {
        const originals = members.map(member => member.object);
        const bounds = new Box3();
        for (const { visual } of members) bounds.expandByObject(visual);
        const pivot = pattern ? assetPatternPivot(pattern, originals[0]) : bounds.isEmpty()
          ? [...originals[0].transform.translationMm] as Vec3 : bounds.getCenter(new Vector3()).toArray();
        if (members.length > 1 && tool === "scale" && !bounds.isEmpty()) pivot[2] = bounds.min.z;
        const sizeHandle = pattern !== undefined && tool === "pattern-size";
        const base: Transform = sizeHandle ? assetPatternSizeHandle(pattern, originals[0]) : members.length === 1 ? originals[0].transform
          : { translationMm: pivot, scale: [1, 1, 1], rotation: [0, 0, 0, 1] };
        binding = { members, originals, base, size: bounds.getSize(new Vector3()).toArray(), tool, pattern };
        applyTransform(proxy, base);
        const planarRotation = pattern !== undefined && (tool === "rotate" || tool === "pattern-sweep");
        handles.showX = !planarRotation;
        handles.showY = !planarRotation && !sizeHandle;
        handles.showZ = !sizeHandle;
        handles.setMode(tool === "pattern-size" ? "translate" : tool === "pattern-sweep" ? "rotate" : tool);
        handles.setSpace(tool === "scale" || sizeHandle ? "local" : "world");
        handles.attach(proxy);
        publish(binding, originalDraft(binding));
      } else {
        binding = undefined;
        handles.detach();
        preview(null);
      }
    },
    cancel() { finish(false); },
    dispose() {
      finish(false);
      listeners.abort();
      helper.removeFromParent();
      proxy.removeFromParent();
      helper.dispose();
    },
  };
}
