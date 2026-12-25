import type { AssetPattern } from "../create/asset-pattern";
import type { AssetPatternCanvasEdit } from "../create/viewport-transform";
import type { ExplosionBounds } from "../create/exploded-view";
import { createViewportScrollbars } from "./viewport-scrollbars";
import { createTurntable, type Turntable } from "./viewport-turntable";
import type { WallThicknessMap } from "../geometry/wall-thickness-map";
import { thicknessBand, thicknessColors } from "./wall-thickness-legend";
import { sculptSampleLimit } from "../create/sculpt";
import type { MeshFaceBrushMode, SurfaceBrushSample } from "../create/mesh-face-selection";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  AmbientLight, Box3, BufferGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, DirectionalLight, EdgesGeometry, FrontSide, GridHelper,
  LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, Object3D, OrthographicCamera, PerspectiveCamera,
  Matrix3, MeshBasicMaterial, Plane, Quaternion, PlaneGeometry, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
import { applyViewportAppearance, type ViewAppearance } from "./viewport-appearance";
import { renderPreviewImage } from "./viewport-image";
import type { RasterFormat } from "../interchange/raster";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { objectGeometry, type MeshData } from "../geometry/mesh";
import { snapWorkplanePoint, type PlacementMode, type PlacementStep, type PlacementTarget } from "../create/workplane";
import { intersectFaceWorkplane, makeFaceWorkplane, type FaceWorkplane } from "../create/face-workplane";
import { defaultDesignColor, designFacePalette } from "../create/appearance";
import type { DesignNote, ObjectNode, Vec3 } from "../create/design";
import type { TransformReadout, ViewportTool } from "../create/viewport-transform";
import { createViewportHandles } from "./viewport-handles";
import { boxHits, createBoxSelection } from "./viewport-selection";
import { createViewportNotes } from "./viewport-notes";
import { closestRulerVertex, type RulerPoint } from "../create/measurement";
import { createRulerOverlay, type RulerSettings } from "./viewport-ruler";
import type { WallThickness } from "../geometry/design-inspection";
import type { InspectionCut } from "./design-inspection";
import { projectViewportPoint } from "./viewport-projection";

export type FaceWorkplanePick = { id: string; plane: FaceWorkplane; faceIndex?: number; barycentric?: Vec3 };
export type SurfacePick = { id: string; point: Vec3; outward: Vec3 };
type SurfaceMarker = { point: Vec3; inward: Vec3; diameterMm: number; selected?: boolean };

import { alignPrincipalView, orbitDirection, perspectiveFov, perspectiveHeight, setOrthographicFrustum, visibleHeight,
  type CameraView, type PrincipalView, type View, type ViewportCamera } from "./viewport-camera";
export type { View } from "./viewport-camera";
type ViewportInput = {
  designColors?: boolean;
  appearance?: ViewAppearance;
  onViewChange?: (view: CameraView) => void;
  framingBounds?: ExplosionBounds;
  hidePlate?: boolean;
  diameter?: number;
  onSurface?: (hit: SurfacePick) => void;
  placementMode?: PlacementMode;
  faceWorkplane?: FaceWorkplane;
  choosingWorkplane?: boolean;
  notes?: readonly DesignNote[];
  placingNote?: boolean;
  onNotePoint?: (point: Vec3 | undefined) => void;
  onNoteSelect?: (id: string) => void;
  facePickId?: string;
  faceHighlight?: Float32Array;
  brush?: { id: string; radiusMm: number; mode: "sculpt" | MeshFaceBrushMode };
  onBrushStroke?: (id: string, samples: SurfaceBrushSample[]) => void;
  onWorkplane?: (pick: FaceWorkplanePick | null) => void;
  transformTool?: ViewportTool;
  transformPattern?: AssetPattern;
  onTransform?: (originals: readonly ObjectNode[], next: readonly ObjectNode[], edit?: AssetPatternCanvasEdit) => void;
  selection?: readonly string[];
  boxSelect?: boolean;
  ruler?: RulerSettings;
  inspectionCut?: InspectionCut;
  centerOfMass?: Vec3;
  wallThickness?: WallThickness;
  wallThicknessMap?: WallThicknessMap;
  minimumWall?: number;
  onBoxSelect?: (ids: string[], add: boolean) => void;
  placementStep?: PlacementStep;
  onPlacement?: (target: PlacementTarget | null) => void;
  surfaceMarkers?: SurfaceMarker[];
  ghostId?: string;
  wireframeId?: string;
  objects: ObjectNode[]; meshes: Record<string, MeshData>; selected: string | null;
  plate: Vec3; warningIds?: ReadonlySet<string>; issuePoints?: Float32Array; onSelect: (id: string | null, shift: boolean) => void;
};

function createViewport(host: HTMLDivElement, onPick: (hit: SurfacePick | null, shift: boolean) => void,
  onPlacement: (target: PlacementTarget | null) => void, onBoxSelect: (ids: string[], add: boolean) => void,
  onWorkplane: (pick: FaceWorkplanePick | null) => void,
  onNotePoint: (point: Vec3 | undefined) => void, onNoteSelect: (id: string) => void,
  previewTransform: (readout: TransformReadout | null) => void,
  commitTransform: (originals: readonly ObjectNode[], next: readonly ObjectNode[], edit?: AssetPatternCanvasEdit) => void,
  commitBrush: (id: string, samples: SurfaceBrushSample[]) => void,
  onViewChange: (view: CameraView) => void) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(new Color("#e8e8e8"));
  host.append(renderer.domElement);
  const scene = new Scene();
  const perspective = new PerspectiveCamera(perspectiveFov, 1, 0.1, 150000);
  const orthographic = new OrthographicCamera(-1, 1, 1, -1, 0.1, 150000);
  perspective.up.set(0, 0, 1);
  let camera: ViewportCamera = perspective;
  let currentView: CameraView = "iso";
  let principalView: PrincipalView | undefined;
  let orthographicDistance = 1000;
  let temporarilyHidePlate = false;
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.minDistance = 1;
  controls.maxDistance = 100000;
  controls.minZoom = 0.002;
  controls.maxZoom = 1024;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.screenSpacePanning = true;
  const ambient = new AmbientLight(0xffffff, 1.7);
  scene.add(ambient);
  const key = new DirectionalLight(0xffffff, 2.15);
  key.position.set(-110, -150, 200);
  scene.add(key);
  const rim = new DirectionalLight(0xe0e0e0, 1.1);
  rim.position.set(200, 45, 70);
  scene.add(rim);
  const meshes = new Map<string, { mesh: Mesh; key: string; facePalette?: string; edges?: LineSegments }>();
  let markers: Mesh[] = [];
  let lastMarkers: SurfaceMarker[] | undefined;
  let grid: GridHelper | LineSegments | undefined;
  let diameter: number | undefined;
  let plane: Mesh | undefined;
  let plate = new Vector3(220, 220, 220);
  let frame = 0;
  let placementMode: PlacementMode | undefined;
  let faceWorkplane: FaceWorkplane | undefined;
  let choosingWorkplane = false;
  let brush: ViewportInput["brush"];
  let stroke: { pointer: number; target: string; x: number; y: number; samples: SurfaceBrushSample[] } | undefined;
  let facePickId: string | undefined;
  let placingNote = false;
  let faceGrid: GridHelper | undefined;
  let placementStep: PlacementStep = 1;
  let hover: { x: number; y: number } | undefined;
  const workplane = new Plane(new Vector3(0, 0, 1), 0);
  const placementMarker = new Mesh(new RingGeometry(1.6, 2.25, 32),
    new MeshBasicMaterial({ color: 0xd17424, depthTest: false }));
  placementMarker.renderOrder = 3;
  placementMarker.visible = false;
  scene.add(placementMarker);
  const brushRing = new Mesh(new RingGeometry(0.96, 1, 48), new MeshBasicMaterial({
    color: 0xd17424, side: DoubleSide, depthTest: false, depthWrite: false,
  }));
  brushRing.visible = false;
  brushRing.renderOrder = 4;
  scene.add(brushRing);
  const faceHighlight = new Mesh(new BufferGeometry(), new MeshBasicMaterial({
    color: 0xf3ac2c, side: DoubleSide, transparent: true, opacity: 0.65, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  }));
  faceHighlight.visible = false;
  faceHighlight.renderOrder = 5;
  scene.add(faceHighlight);
  let highlightedPositions: Float32Array | undefined;
  let activeIds = new Set<string>();
  let allowMarquee = false;
  let boxMode = false;
  let rulerSettings: RulerSettings | undefined;
  let displayedObjects: ObjectNode[] | undefined;
  let displayedPlate: Vec3 | undefined;
  let framingBounds: ExplosionBounds | undefined;
  const ruler = createRulerOverlay(host);
  const scrollbars = createViewportScrollbars(host, () => camera, controls.target, delta => {
    camera.position.add(delta);
    controls.target.add(delta);
    controls.update();
    draw();
  });
  const notes = createViewportNotes(host, onNoteSelect);
  const centerMarker = document.createElement("div");
  centerMarker.className = "viewport-center-of-mass";
  centerMarker.textContent = "Center of mass";
  centerMarker.hidden = true;
  host.append(centerMarker);
  let centerOfMass: Vec3 | undefined;
  const cutPlane = new Plane();
  const cutPlanes = [cutPlane];
  let cutId: string | undefined;
  let sectionOverlay: { source: Float32Array; lines: LineSegments } | undefined;
  const thicknessLine = new LineSegments(new BufferGeometry().setAttribute("position",
    new Float32BufferAttribute(new Float32Array(6), 3)), new LineBasicMaterial({ color: 0x993e16, depthTest: false, depthWrite: false }));
  thicknessLine.renderOrder = 4;
  thicknessLine.frustumCulled = false;
  thicknessLine.visible = false;
  scene.add(thicknessLine);
  let thicknessOverlay: { source: WallThicknessMap; minimum: number; mesh: Mesh } | undefined;
  let issueLines: { mesh: Mesh; data: Float32Array; lines: LineSegments } | undefined;
  const draw = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const mode = choosingWorkplane ? "surface" : placementMode;
      const target = hover && !down && mode ? pickPlacement(hover.x, hover.y, mode) : undefined;
      placementMarker.visible = Boolean(target);
      if (target) {
        const up = new Vector3(0, 0, 1);
        const outward = target.kind === "workplane" ? up : new Vector3(...target.outward);
        placementMarker.position.set(...target.point).addScaledVector(outward, 0.02);
        placementMarker.quaternion.setFromUnitVectors(up, outward);
      }
      const brushHit = brush && hover && pickBrush(hover.x, hover.y);
      brushRing.visible = Boolean(brushHit);
      if (brushHit && brush) {
        const outward = new Vector3(...brushHit.outward);
        brushRing.position.set(...brushHit.point).addScaledVector(outward, 0.03);
        brushRing.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), outward);
        brushRing.scale.setScalar(brush.radiusMm);
      }
      if (rulerSettings) ruler.draw(camera, hover && !down ? pickRulerPoint(hover.x, hover.y) : undefined);
      notes.draw(camera);
      if (grid) grid.visible = !temporarilyHidePlate && principalView !== "bottom";
      if (plane) plane.visible = !temporarilyHidePlate && principalView !== "bottom";
      renderer.render(scene, camera);
      scrollbars.draw();
      const width = host.clientWidth, height = host.clientHeight;
      const center = centerOfMass && projectViewportPoint(centerOfMass, camera, { width, height });
      centerMarker.hidden = !center || center.x < 0 || center.y < 0 || center.x > width || center.y > height;
      if (center && !centerMarker.hidden) {
        centerMarker.style.left = `${center.x}px`;
        centerMarker.style.top = `${center.y}px`;
      }
    });
  };
  const handles = createViewportHandles(renderer.domElement, scene, camera, controls, draw, previewTransform, commitTransform);
  let framedAfterResize = false;
  const size = () => {
    const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height);
    perspective.aspect = width / height;
    perspective.updateProjectionMatrix();
    setOrthographicFrustum(orthographic, orthographic.top - orthographic.bottom, perspective.aspect);
    if (framingBounds && !framedAfterResize && width > 1 && height > 1) {
      framedAfterResize = true;
      setView("fit");
    }
    draw();
  };
  function setView(view: View, stageOnly = false) {
    const direction = camera.position.clone().sub(controls.target).normalize();
    const height = visibleHeight(camera, controls.target);
    if (view !== "fit") {
      const wasPrincipal = Boolean(principalView);
      currentView = view;
      principalView = view === "iso" || view === "orthographic" ? undefined : view;
      camera = view === "iso" ? perspective : orthographic;
      controls.object = camera;
      controls.enableRotate = !principalView;
      controls.maxPolarAngle = principalView ? Math.PI : Math.PI * 0.56;
      camera.up.set(0, 0, 1);
      handles.setCamera(camera);
      if (camera === orthographic && !stageOnly) {
        orthographic.zoom = 1;
        setOrthographicFrustum(orthographic, Math.max(height, 0.01), perspective.aspect);
      }
      if (!stageOnly) {
        const distance = camera === orthographic ? orthographicDistance : height / perspectiveHeight(1);
        camera.position.copy(wasPrincipal && !principalView ? orbitDirection : direction).normalize().multiplyScalar(distance).add(controls.target);
        updateCamera();
        onViewChange(view);
        return;
      }
    }
    scene.updateMatrixWorld(true);
    const bounds = new Box3();
    if (framingBounds) bounds.set(new Vector3(...framingBounds.min), new Vector3(...framingBounds.max));
    if (!framingBounds && !stageOnly && view === "fit") {
      for (const id of activeIds) {
        const mesh = meshes.get(id)?.mesh;
        if (mesh) bounds.expandByObject(mesh);
      }
    }
    if (!stageOnly && bounds.isEmpty()) {
      for (const { mesh } of meshes.values()) bounds.expandByObject(mesh);
    }
    if (bounds.isEmpty()) bounds.set(new Vector3(0, 0, 0), new Vector3(plate.x, plate.y, 12));
    const center = bounds.getCenter(new Vector3());
    const dimensions = bounds.getSize(new Vector3());
    const max = Math.max(dimensions.x, dimensions.y, dimensions.z, 8);
    const halfAngle = perspectiveFov * Math.PI / 360;
    const aspect = perspective.aspect;
    const radius = Math.max(dimensions.length() / 2, 4);
    orthographicDistance = Math.max(1000, radius * 2);
    // Frame the whole model in the narrower direction, so nothing is cut off.
    const distance = framingBounds || meshes.size
      ? radius / (0.86 * Math.sin(Math.min(halfAngle, Math.atan(Math.tan(halfAngle) * aspect))))
      : max * 1.55 / Math.max(0.56, Math.min(1, aspect));
    if (camera === orthographic) {
      orthographic.zoom = 1;
      setOrthographicFrustum(orthographic, radius * 2 / (0.86 * Math.min(1, aspect)), aspect);
    }
    const heading = stageOnly || !direction.lengthSq() ? orbitDirection : direction;
    camera.position.copy(heading).normalize().multiplyScalar(camera === orthographic ? orthographicDistance : distance).add(center);
    controls.target.copy(center);
    updateCamera();
    onViewChange(currentView);
  }

  function alignCamera() {
    if (principalView) alignPrincipalView(camera, controls.target, principalView, orthographicDistance);
  }

  function updateCamera() {
    controls.update();
    alignCamera();
    draw();
  }
  const resize = new ResizeObserver(size);
  resize.observe(host);
  size();
  controls.addEventListener("change", () => { alignCamera(); draw(); });
  const pointer = new Vector2(), ray = new Raycaster();
  let down: { x: number; y: number } | undefined;
  const handleDown = (event: PointerEvent) => {
    down = event.button === 0 ? { x: event.clientX, y: event.clientY } : undefined;
  };
  function aim(x: number, y: number) {
    const box = renderer.domElement.getBoundingClientRect();
    pointer.set((x - box.left) / box.width * 2 - 1, -(y - box.top) / box.height * 2 + 1);
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    ray.setFromCamera(pointer, camera);
  }
  const intersectModel = () => ray.intersectObjects([...meshes.values()].map(({ mesh }) => mesh), false)
    .find(hit => hit.object.userData.id !== cutId || cutPlane.distanceToPoint(hit.point) >= -0.00001);
  const canvas = renderer.domElement;
  function pickBrush(x: number, y: number): SurfaceBrushSample | undefined {
    aim(x, y);
    const hit = intersectModel();
    if (!hit?.face || hit.object.userData.id !== brush?.id) return undefined;
    return { point: hit.point.toArray(), outward: worldNormal(hit.object, hit.face.normal), face: hit.faceIndex ?? -1 };
  }

  function sampleBrushPath(event: PointerEvent) {
    if (!brush || !stroke) return;
    const dx = event.clientX - stroke.x, dy = event.clientY - stroke.y;
    const steps = Math.max(1, Math.min(16, Math.ceil(Math.hypot(dx, dy) / 5)));
    for (let i = 1; i <= steps; i++) {
      const hit = pickBrush(stroke.x + dx * i / steps, stroke.y + dy * i / steps);
      if (!hit) continue;
      const previous = stroke.samples.at(-1);
      if (previous && (brush.mode === "sculpt" || previous.face === hit.face) &&
          Math.hypot(...hit.point.map((value, axis) => value - previous.point[axis])) < brush.radiusMm * 0.2) continue;
      if (stroke.samples.length === sculptSampleLimit) stroke.samples = stroke.samples.filter((_, index) => index % 2 === 0);
      stroke.samples.push(hit);
    }
    stroke.x = event.clientX;
    stroke.y = event.clientY;
  }

  function finishBrush(keep: boolean) {
    if (!stroke) return;
    const finished = stroke;
    stroke = undefined;
    controls.enabled = true;
    if (canvas.hasPointerCapture(finished.pointer)) canvas.releasePointerCapture(finished.pointer);
    if (keep) commitBrush(finished.target, finished.samples);
    draw();
  }

  canvas.addEventListener("pointerdown", event => {
    if (!brush || event.button !== 0) return;
    // Capture before OrbitControls, the transform handles, or viewport selection.
    event.stopImmediatePropagation();
    if (stroke) return;
    const hit = pickBrush(event.clientX, event.clientY);
    if (!hit) return;
    controls.enabled = false;
    stroke = { pointer: event.pointerId, target: brush.id, x: event.clientX, y: event.clientY, samples: [hit] };
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    hover = { x: event.clientX, y: event.clientY };
    draw();
  }, true);
  canvas.addEventListener("pointermove", event => {
    if (!brush) return;
    hover = { x: event.clientX, y: event.clientY };
    if (stroke?.pointer === event.pointerId) {
      event.stopImmediatePropagation();
      sampleBrushPath(event);
    }
    draw();
  }, true);
  canvas.addEventListener("pointerup", event => {
    if (stroke?.pointer !== event.pointerId) return;
    event.stopImmediatePropagation();
    sampleBrushPath(event);
    finishBrush(true);
  }, true);
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, event => {
      if (stroke?.pointer === event.pointerId) finishBrush(false);
    }, true);
  }
  const marquee = createBoxSelection(renderer.domElement, controls, event => {
    if (!allowMarquee || (!boxMode && !event.shiftKey)) return false;
    aim(event.clientX, event.clientY);
    return !intersectModel();
  }, (box, add) => {
    scene.updateMatrixWorld(true);
    const size = renderer.domElement.getBoundingClientRect();
    const ids = box.right === box.left && box.bottom === box.top ? []
      : boxHits(box, size, Array.from(meshes.values(), item => item.mesh), camera);
    onBoxSelect(ids, add);
  });
  function pickRulerPoint(x: number, y: number, snap = rulerSettings?.snap): RulerPoint | undefined {
    aim(x, y);
    const hit = intersectModel();
    if (hit?.face) {
      if (snap && hit.object instanceof Mesh) {
        const rect = renderer.domElement.getBoundingClientRect();
        const attr = hit.object.geometry.getAttribute("position");
        const vertices = [hit.face.a, hit.face.b, hit.face.c].flatMap(index => {
          const point = new Vector3().fromBufferAttribute(attr, index).applyMatrix4(hit.object.matrixWorld).toArray();
          const screen = projectViewportPoint(point, camera, rect);
          return screen ? [{ point, screen }] : [];
        });
        const snapped = closestRulerVertex({ x: x - rect.left, y: y - rect.top }, vertices, 12);
        if (snapped) return { point: snapped, kind: "vertex" };
      }
      return { point: hit.point.toArray(), kind: "surface" };
    }
    const raw = ray.ray.intersectPlane(workplane, new Vector3())?.toArray();
    if (!raw) return undefined;
    const onPlate = snapWorkplanePoint(raw, plate.toArray(), 0);
    const insideCircle = (point: Vec3) => !diameter ||
      Math.hypot(point[0] - plate.x / 2, point[1] - plate.y / 2) <= diameter / 2;
    if (!onPlate || !insideCircle(onPlate)) return undefined;
    const gridPoint = snap && snapWorkplanePoint(raw, plate.toArray(), 1);
    return gridPoint && insideCircle(gridPoint)
      ? { point: gridPoint, kind: "grid" } : { point: onPlate, kind: "workplane" };
  }
  function pickPlacement(x: number, y: number, mode: PlacementMode): PlacementTarget | null {
    aim(x, y);
    if (mode === "workplane") {
      if (faceWorkplane) return intersectFaceWorkplane(faceWorkplane, ray.ray.origin.toArray(),
        ray.ray.direction.toArray(), placementStep) ?? null;
      const raw = ray.ray.intersectPlane(workplane, new Vector3());
      const point = raw && snapWorkplanePoint(raw.toArray(), plate.toArray(), placementStep);
      return point ? { kind: mode, point } : null;
    }
    const hit = intersectModel();
    return hit?.face && (!facePickId || hit.object.userData.id === facePickId)
      ? { kind: mode, point: hit.point.toArray(), outward: worldNormal(hit.object, hit.face.normal) } : null;
  }
  function worldNormal(object: Object3D, normal: Vector3): Vec3 {
    return normal.clone().applyMatrix3(new Matrix3().getNormalMatrix(object.matrixWorld)).normalize().toArray();
  }
  const handleUp = (event: PointerEvent) => {
    const start = down;
    down = undefined;
    if (!start || Math.hypot(start.x - event.clientX, start.y - event.clientY) > 5) return;
    if (placingNote) {
      onNotePoint(pickRulerPoint(event.clientX, event.clientY, false)?.point);
      return;
    }
    if (choosingWorkplane) {
      aim(event.clientX, event.clientY);
      const hit = intersectModel();
      let pick: FaceWorkplanePick | null = null;
      if (hit?.face && (!facePickId || hit.object.userData.id === facePickId)) {
        const matrix = hit.object.matrixWorld;
        const size = new Box3().setFromObject(hit.object).getSize(new Vector3());
        const plane = makeFaceWorkplane(hit.point.toArray(), worldNormal(hit.object, hit.face.normal),
          new Vector3(1, 0, 0).transformDirection(matrix).toArray(),
          new Vector3(0, 1, 0).transformDirection(matrix).toArray(), Math.max(size.x, size.y, size.z));
        if (plane) pick = { id: hit.object.userData.id, plane, faceIndex: hit.faceIndex ?? undefined,
          barycentric: hit.barycoord?.toArray() };
      }
      onWorkplane(pick);
      hover = undefined;
      draw();
      return;
    }
    if (rulerSettings) {
      ruler.pick(pickRulerPoint(event.clientX, event.clientY));
      hover = undefined;
      draw();
      return;
    }
    if (placementMode) {
      onPlacement(pickPlacement(event.clientX, event.clientY, placementMode));
      draw();
      return;
    }
    aim(event.clientX, event.clientY);
    const hit = intersectModel();
    if (!hit?.face) { onPick(null, event.shiftKey); return; }
    // Resin drains store coordinates on the original source surface.
    const point = hit.object.worldToLocal(hit.point.clone());
    const outward = hit.face.normal.clone();
    if (hit.object.userData.mirroredX) { point.x *= -1; outward.x *= -1; }
    onPick({ id: hit.object.userData.id, point: point.toArray(), outward: outward.toArray() }, event.shiftKey);
  };
  const handleMove = (event: PointerEvent) => {
    if (!placementMode && !rulerSettings && !choosingWorkplane) return;
    hover = { x: event.clientX, y: event.clientY };
    draw();
  };
  const clearHover = () => {
    down = undefined;
    hover = undefined;
    if (placementMode || rulerSettings || choosingWorkplane || brush) draw();
  };
  const disposeMesh = (mesh: Mesh | LineSegments | GridHelper) => {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach(material => material.dispose());
  };
  const clearItem = (item: { mesh: Mesh; edges?: LineSegments }) => {
    if (item.edges) disposeMesh(item.edges);
    disposeMesh(item.mesh);
  };
  renderer.domElement.addEventListener("pointerdown", handleDown);
  renderer.domElement.addEventListener("pointerup", handleUp);
  renderer.domElement.addEventListener("pointermove", handleMove);
  renderer.domElement.addEventListener("pointerleave", clearHover);
  renderer.domElement.addEventListener("pointercancel", clearHover);
  const keyboard = (event: KeyboardEvent) => {
    const angle = event.key === "ArrowLeft" ? -0.14 : event.key === "ArrowRight" ? 0.14 : 0;
    const zoom = event.key === "+" || event.key === "=" ? 0.85 : event.key === "-" ? 1.18 : 1;
    if (event.key === "Home") {
      setView("fit");
    } else if (angle || zoom !== 1) {
      if (angle && principalView) return;
      if (camera === orthographic) {
        orthographic.zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, orthographic.zoom / zoom));
        orthographic.updateProjectionMatrix();
      }
      const offset = camera.position.clone().sub(controls.target)
        .applyAxisAngle(new Vector3(0, 0, 1), angle).multiplyScalar(camera === perspective ? zoom : 1);
      camera.position.copy(controls.target).add(offset);
      updateCamera();
    } else return;
    event.preventDefault();
    draw();
  };
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("aria-label", "3D viewport. Arrow keys orbit, plus and minus zoom, Home fits.");
  renderer.domElement.addEventListener("keydown", keyboard);

  function update(input: ViewportInput) {
    framingBounds = input.framingBounds;
    const inspection = input.inspectionCut;
    centerOfMass = input.centerOfMass;
    const probe = input.wallThickness;
    thicknessLine.visible = Boolean(probe);
    if (probe) {
      const points = thicknessLine.geometry.getAttribute("position");
      points.setXYZ(0, ...probe.entry);
      points.setXYZ(1, ...probe.exit);
      points.needsUpdate = true;
    }
    const map = input.wallThicknessMap;
    const minimum = input.minimumWall ?? 2;
    if (thicknessOverlay && (thicknessOverlay.source !== map || thicknessOverlay.minimum !== minimum)) {
      disposeMesh(thicknessOverlay.mesh);
      thicknessOverlay = undefined;
    }
    if (map && !thicknessOverlay) {
      const palette = thicknessColors.map(color => new Color(color));
      const colors = new Float32Array(map.positions.length);
      map.distancesMm.forEach((distance, i) => {
        const color = palette[thicknessBand(distance, minimum)];
        for (let n = 0; n < 3; n++) color.toArray(colors, i * 9 + n * 3);
      });
      const geometry = new BufferGeometry()
        .setAttribute("position", new Float32BufferAttribute(map.positions, 3))
        .setAttribute("color", new Float32BufferAttribute(colors, 3));
      const mesh = new Mesh(geometry, new MeshBasicMaterial({
        vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }));
      scene.add(mesh);
      thicknessOverlay = { source: map, minimum, mesh };
    }
    cutId = inspection?.id;
    if (inspection) {
      const sign = inspection.keepLower ? -1 : 1;
      cutPlane.normal.set(0, 0, 0).setComponent(inspection.axis, sign);
      cutPlane.constant = -inspection.offset * sign;
    }
    if (sectionOverlay && sectionOverlay.source !== inspection?.lines) {
      disposeMesh(sectionOverlay.lines);
      sectionOverlay = undefined;
    }
    if (!sectionOverlay && inspection?.lines?.length) {
      const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(inspection.lines, 3));
      const lines = new LineSegments(geometry, new LineBasicMaterial({ color: 0xa55222, depthTest: false }));
      lines.renderOrder = 3;
      scene.add(lines);
      sectionOverlay = { source: inspection.lines, lines };
    }
    activeIds = new Set(input.transformPattern?.memberIds ?? input.selection ?? (input.selected ? [input.selected] : []));
    ruler.configure(input.ruler, displayedObjects !== input.objects || displayedPlate !== input.plate);
    displayedObjects = input.objects;
    displayedPlate = input.plate;
    if (Boolean(rulerSettings) !== Boolean(input.ruler)) hover = undefined;
    rulerSettings = input.ruler;
    if (choosingWorkplane !== Boolean(input.choosingWorkplane)) hover = undefined;
    choosingWorkplane = Boolean(input.choosingWorkplane);
    facePickId = input.facePickId;
    if (highlightedPositions !== input.faceHighlight) {
      highlightedPositions = input.faceHighlight;
      faceHighlight.geometry.dispose();
      faceHighlight.geometry = new BufferGeometry();
      if (highlightedPositions) faceHighlight.geometry.setAttribute("position", new Float32BufferAttribute(highlightedPositions, 3));
      faceHighlight.visible = Boolean(highlightedPositions?.length);
    }
    if (brush?.id !== input.brush?.id || brush?.radiusMm !== input.brush?.radiusMm || brush?.mode !== input.brush?.mode) {
      finishBrush(false);
      hover = undefined;
    }
    brush = input.brush;
    brushRing.material.color.setHex(brush?.mode === "deselect" ? 0x057f91 : 0xd17424);
    placingNote = Boolean(input.placingNote);
    notes.update(input.notes ?? [], !(placingNote || choosingWorkplane || input.placementMode || rulerSettings || input.boxSelect || input.transformTool || brush));
    if (faceWorkplane !== input.faceWorkplane) {
      if (faceGrid) disposeMesh(faceGrid);
      faceWorkplane = input.faceWorkplane;
      faceGrid = undefined;
      if (faceWorkplane) {
        const width = faceWorkplane.halfSpanMm * 2;
        faceGrid = new GridHelper(width, width / 10, 0x8c412a, 0xbb7c58);
        faceGrid.position.set(...faceWorkplane.origin).addScaledVector(new Vector3(...faceWorkplane.outward), 0.05);
        faceGrid.quaternion.set(...faceWorkplane.rotation)
          .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2));
        scene.add(faceGrid);
      }
    }
    const canSelect = input.selection !== undefined && !input.placementMode && !rulerSettings && !choosingWorkplane && !placingNote && !inspection && !brush;
    if ((allowMarquee && !canSelect) || boxMode !== Boolean(input.boxSelect)) marquee.cancel();
    allowMarquee = canSelect;
    boxMode = Boolean(input.boxSelect);
    if (placementMode !== input.placementMode) hover = undefined;
    placementMode = input.placementMode;
    placementStep = input.placementStep ?? 1;
    if (lastMarkers !== input.surfaceMarkers) {
      markers.forEach(disposeMesh);
      lastMarkers = input.surfaceMarkers;
      markers = (lastMarkers ?? []).map(({ point, inward, diameterMm, selected }) => {
        const radius = diameterMm / 2;
        const outward = new Vector3(...inward).negate();
        const ring = new Mesh(new RingGeometry(radius * 0.78, radius, 32),
          new MeshBasicMaterial({ color: selected ? 0x57dbe2 : 0xf5a037 }));
        ring.position.set(...point).addScaledVector(outward, 0.07);
        ring.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), outward);
        scene.add(ring);
        return ring;
      });
    }
    if (!grid || diameter !== input.diameter || !plate.equals(new Vector3(...input.plate))) {
      if (grid) disposeMesh(grid);
      if (plane) disposeMesh(plane);
      plate = new Vector3(...input.plate);
      const width = Math.max(plate.x, plate.y);
      diameter = input.diameter;
      if (diameter) {
        const radius = diameter / 2, positions: number[] = [];
        for (let at = -radius + 10; at < radius; at += 10) {
          const end = Math.sqrt(radius * radius - at * at);
          positions.push(at, -end, 0, at, end, 0, -end, at, 0, end, at, 0);
        }
        const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3));
        grid = new LineSegments(geometry, new LineBasicMaterial({ color: 0xc3c3c3 }));
      } else {
        grid = new GridHelper(width, Math.min(80, Math.max(2, Math.round(width / 10))), 0xa6a6a6, 0xc3c3c3);
        grid.rotation.x = Math.PI / 2;
        grid.scale.set(plate.x / width, 1, plate.y / width);
      }
      grid.position.set(plate.x / 2, plate.y / 2, 0);
      plane = new Mesh(diameter ? new CircleGeometry(diameter / 2, 64) : new PlaneGeometry(plate.x, plate.y), new MeshStandardMaterial({
        color: 0xe1e1e1, roughness: 1,
      }));
      plane.position.copy(grid.position);
      plane.position.z = -0.13;
      scene.add(grid, plane);
      setView(currentView, true);
    }
    const hadObjects = meshes.size > 0;
    const ids = new Set(input.objects.map(object => object.id));
    for (const [id, item] of meshes) {
      if (!ids.has(id)) { clearItem(item); meshes.delete(id); }
    }
    input.objects.forEach((object, index) => {
      const source = object.source;
      const sourceKey = source.kind === "mesh" ? source.assetPath : JSON.stringify(source);
      const geometryId = `${sourceKey}/${Boolean(object.transform.mirroredX)}/${object.transform.shear?.join(",") ?? ""}`;
      const data = source.kind === "mesh" ? input.meshes[source.assetPath] : undefined;
      if (source.kind === "mesh" && !data) return;
      let item = meshes.get(object.id);
      if (!item || item.key !== geometryId) {
        if (item) clearItem(item);
        const geometry = objectGeometry(object, data);
        const material = new MeshStandardMaterial({ roughness: 0.71, metalness: 0.06 });
        const mesh = new Mesh(geometry, material);
        mesh.userData.id = object.id;
        mesh.userData.mirroredX = object.transform.mirroredX;
        item = { mesh, key: geometryId };
        scene.add(mesh);
        meshes.set(object.id, item);
      }
      const material = item.mesh.material as MeshStandardMaterial;
      const ghost = input.ghostId === object.id;
      const constructionAid = ghost || object.role === "hole";
      const opacity = ghost ? 0.65 : constructionAid ? 0.30 :
        input.designColors ? (object.opacityPercent ?? 100) / 100 : 1;
      const fallback = defaultDesignColor(index);
      const faceMembers = data?.groupFaceMembers;
      const facePalette = input.designColors && !constructionAid && faceMembers && designFacePalette(object, fallback);
      const paletteKey = facePalette ? facePalette.join("/") : undefined;
      if (item.facePalette !== paletteKey) {
        item.facePalette = paletteKey;
        if (facePalette && faceMembers) {
          const palette = facePalette.map(color => new Color(color));
          const values = new Float32Array(faceMembers.length * 9);
          faceMembers.forEach((member, face) => {
            const color = palette[member] ?? palette[0];
            for (let vertex = 0; vertex < 3; vertex++) color.toArray(values, face * 9 + vertex * 3);
          });
          item.mesh.geometry.setAttribute("color", new Float32BufferAttribute(values, 3));
        } else {
          item.mesh.geometry.deleteAttribute("color");
        }
        material.vertexColors = Boolean(facePalette);
        material.needsUpdate = true;
      }
      material.color.set(constructionAid ? 0x325a77 : facePalette ? "#ffffff" :
        (input.designColors ? object.color : undefined) ?? fallback);
      applyViewportAppearance(material, input.appearance ?? "shaded", opacity, ghost || input.wireframeId === object.id);
      const cutting = cutId === object.id;
      if (material.clippingPlanes !== (cutting ? cutPlanes : null)) {
        material.clippingPlanes = cutting ? cutPlanes : null;
        material.side = cutting ? DoubleSide : FrontSide;
        material.needsUpdate = true;
      }
      const active = activeIds.has(object.id);
      if (active && !item.edges && source.kind !== "mesh") {
        item.edges = new LineSegments(new EdgesGeometry(item.mesh.geometry, 25),
          new LineBasicMaterial({ color: 0x292929, opacity: 0.85, transparent: true }));
        item.mesh.add(item.edges);
      }
      if (item.edges) item.edges.visible = active && !cutting;
      const { translationMm, rotation, scale } = object.transform;
      item.mesh.position.set(...translationMm);
      item.mesh.quaternion.set(...rotation);
      item.mesh.scale.set(...scale);
      const warning = input.warningIds?.has(object.id);
      material.emissive.setHex(warning ? 0xa8520e : active ? 0x303030 : 0x000000);
      material.emissiveIntensity = warning ? 0.42 : active ? 0.28 : 0;
    });
    const selectedMesh = input.selected ? meshes.get(input.selected)?.mesh : undefined;
    const ordered = input.transformPattern?.memberIds.map(id => input.objects.find(object => object.id === id)) ?? input.objects;
    const members = ordered.flatMap(object => {
      const visual = object && activeIds.has(object.id) ? meshes.get(object.id)?.mesh : undefined;
      return object && visual ? [{ object, visual }] : [];
    });
    const hasAllMembers = !input.transformPattern || members.length === input.transformPattern.memberIds.length;
    handles.sync(hasAllMembers ? members : [], input.transformTool, input.transformPattern);
    if (issueLines && (issueLines.mesh !== selectedMesh || issueLines.data !== input.issuePoints)) {
      disposeMesh(issueLines.lines);
      issueLines = undefined;
    }
    if (!issueLines && selectedMesh && input.issuePoints?.length) {
      const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(input.issuePoints, 3));
      const lines = new LineSegments(geometry, new LineBasicMaterial({ color: 0xac360d, depthTest: false }));
      lines.renderOrder = 2;
      if (selectedMesh.userData.mirroredX) lines.scale.x = -1;
      selectedMesh.add(lines);
      issueLines = { mesh: selectedMesh, data: input.issuePoints, lines };
    }
    temporarilyHidePlate = Boolean(input.hidePlate);
    const scrollBounds = input.hidePlate ? new Box3() : new Box3(new Vector3(), new Vector3(plate.x, plate.y, 0));
    scene.updateMatrixWorld(true);
    for (const { mesh } of meshes.values()) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) scrollBounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
    }
    scrollbars.updateBounds(scrollBounds);
    if (!hadObjects && meshes.size) {
      const bounds = new Box3();
      scene.updateMatrixWorld(true);
      for (const { mesh } of meshes.values()) bounds.expandByObject(mesh);
      const scale = bounds.getSize(new Vector3()).length();
      if (scale > plate.length() * 0.25 || scale < 15) setView("fit");
    }
    draw();
  }
  return {
    update, capturePreview(format: RasterFormat, ids: readonly string[]) {
      const solids = ids.flatMap(id => {
        const mesh = meshes.get(id)?.mesh;
        return mesh ? [mesh] : [];
      });
      return renderPreviewImage(renderer, camera, solids, [ambient, key, rim], format);
    }, turntable(ids: readonly string[]) {
      return createTurntable(ids.flatMap(id => meshes.get(id)?.mesh ?? []), [ambient, key, rim], camera);
    }, view(view: View) { handles.cancel(); marquee.cancel(); setView(view); },
    dispose() {
      finishBrush(false);
      handles.dispose();
      marquee.dispose();
      ruler.dispose();
      scrollbars.dispose();
      notes.dispose();
      centerMarker.remove();
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      if (issueLines) disposeMesh(issueLines.lines);
      if (sectionOverlay) disposeMesh(sectionOverlay.lines);
      controls.dispose();
      for (const item of meshes.values()) clearItem(item);
      markers.forEach(disposeMesh);
      disposeMesh(placementMarker);
      disposeMesh(brushRing);
      disposeMesh(faceHighlight);
      disposeMesh(thicknessLine);
      if (thicknessOverlay) disposeMesh(thicknessOverlay.mesh);
      if (grid) disposeMesh(grid);
      if (faceGrid) disposeMesh(faceGrid);
      if (plane) disposeMesh(plane);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export type ViewportPreview = { capture(format: RasterFormat, ids: readonly string[]): Promise<Uint8Array>; turntable(ids: readonly string[]): Turntable };

export function Viewport({ command, previewRef, ...input }: ViewportInput & {
  command: { view: View; nonce: number } | null;
  previewRef?: Ref<ViewportPreview>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof createViewport> | null>(null);
  const callbacks = useRef({ select: input.onSelect, surface: input.onSurface, placement: input.onPlacement, transform: input.onTransform, box: input.onBoxSelect, workplane: input.onWorkplane, notePoint: input.onNotePoint, noteSelect: input.onNoteSelect, brush: input.onBrushStroke, viewChange: input.onViewChange });
  useImperativeHandle(previewRef, () => ({
    turntable(ids) {
      if (!instance.current) throw new Error("The 3D viewport is unavailable.");
      return instance.current.turntable(ids);
    },
    async capture(format, ids) {
      if (!instance.current) throw new Error("The 3D viewport is unavailable.");
      return instance.current.capturePreview(format, ids);
    },
  }), []);
  const [readout, setReadout] = useState<TransformReadout | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    callbacks.current = { select: input.onSelect, surface: input.onSurface, placement: input.onPlacement, transform: input.onTransform, box: input.onBoxSelect, workplane: input.onWorkplane, notePoint: input.onNotePoint, noteSelect: input.onNoteSelect, brush: input.onBrushStroke, viewChange: input.onViewChange };
  }, [input.onSelect, input.onSurface, input.onPlacement, input.onTransform, input.onBoxSelect, input.onWorkplane, input.onNotePoint, input.onNoteSelect, input.onBrushStroke, input.onViewChange]);
  useEffect(() => {
    if (!host.current) return;
    try {
      instance.current = createViewport(host.current, (hit, shift) => {
        const { select, surface } = callbacks.current;
        if (surface) { if (hit) surface(hit); }
        else select(hit?.id ?? null, shift);
      }, target => callbacks.current.placement?.(target), (ids, add) => callbacks.current.box?.(ids, add),
      pick => callbacks.current.workplane?.(pick),
      point => callbacks.current.notePoint?.(point), id => callbacks.current.noteSelect?.(id), setReadout,
      (original, next, edit) => callbacks.current.transform?.(original, next, edit),
      (id, samples) => callbacks.current.brush?.(id, samples), next => callbacks.current.viewChange?.(next));
    }
    catch { setError(true); }
    return () => { instance.current?.dispose(); instance.current = null; };
  }, []);
  useEffect(() => { instance.current?.update(input); }, [input.objects, input.meshes, input.designColors, input.appearance, input.framingBounds, input.hidePlate, input.selected, input.plate, input.diameter, input.warningIds, input.issuePoints, input.surfaceMarkers, input.placementMode, input.placementStep, input.transformTool, input.transformPattern, input.boxSelect, input.selection, input.ruler, input.inspectionCut, input.centerOfMass, input.wallThickness, input.wallThicknessMap, input.minimumWall, input.faceWorkplane, input.choosingWorkplane, input.facePickId, input.faceHighlight, input.notes, input.placingNote, input.brush, input.wireframeId]);
  useEffect(() => { if (command) instance.current?.view(command.view); }, [command]);
  return <div className={`viewport-host${input.onSurface || input.placementMode || input.boxSelect || input.ruler || input.choosingWorkplane || input.placingNote || input.brush ? " picking-surface" : ""}`} ref={host}>
    {!error && input.transformTool && readout && <div className="transform-readout" aria-label="Viewport transform readout">
      <strong>{readout.label}</strong>
      {readout.values.map((value, index) => <span key={index}>
        {readout.values.length > 1 && <b>{"XYZ"[index]} </b>}{Number(value.toFixed(3))}{readout.unit === "°" ? "°" : " mm"}
      </span>)}
    </div>}
    {error && <div className="viewport-unavailable" role="status">
      <strong>3D preview unavailable</strong><p>Your graphics driver could not start WebGL. You can still edit the object list, save projects and export models.</p>
    </div>}
  </div>;
}
