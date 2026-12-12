import type { MeshFaceBrushMode, SurfaceBrushSample } from "../create/mesh-face-selection";
import type { SurfaceShellOpenings } from "../create/mesh-shell";
import type { selectMeshFace } from "../geometry/mesh-face";
import type { ReliefMap } from "../create/image-relief";
import type { buildImageRelief } from "../geometry/image-relief";
import type { PackingSettings } from "../create/packing";
import type { packDesignParts } from "../prepare/packing";
import type { WallThicknessMap } from "../geometry/wall-thickness-map";
import type { MeshPatternSettings } from "../create/mesh-pattern";
import type { SculptBrush, SculptSample } from "../create/sculpt";
import type { buildDabbleRecipe } from "../geometry/dabble-recipe";
import type { DabbleRecipe } from "../create/dabble-recipe";
import type { DrawingSheetOptions } from "../interchange/drawing-sheet";
import type { MeshFormat } from "../interchange/formats";
import type { DesignMeasurements, SectionAxis, SectionMeasurement, WallThickness } from "../geometry/design-inspection";
import type { BooleanMode, ClearanceReading, booleanSolid, buildSolidGroup, cutMeshPattern, cutMeshShell, divideSolids, remeshSolid, sculptSolidStroke, separateSolidShells, simplifySolidMesh, splitSolid } from "../geometry/solid";
import type { overhangReport } from "../prepare/support";
import type { DesignBundle, ObjectNode, Transform, Vec3 } from "../create/design";
import type { MeshData } from "../geometry/mesh";
import type { MeshInspection } from "../geometry/topology";
import type { RepairPreview } from "../geometry/worker";
import type { FitReport, Placement } from "../prepare/plate";

let worker: Worker | undefined;
let sequence = 0;
const calls = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
function stop(next: Worker, message: string) {
  if (worker !== next) return;
  for (const call of calls.values()) call.reject(new Error(message));
  calls.clear();
  next.terminate();
  worker = undefined;
}
function start() {
  const next = new Worker(new URL("./geometry-worker.js", location.href), { type: "module" });
  next.onmessage = ({ data }) => {
    const call = calls.get(data.id);
    if (!call) return;
    calls.delete(data.id);
    if (data.error) call.reject(new Error(data.error));
    else call.resolve(data.value);
  };
  next.onerror = () => stop(next, "The geometry worker stopped. Try the operation again.");
  return next;
}
function call<T>(data: Record<string, unknown>, treatment = false): Promise<T> {
  return new Promise((resolve, reject) => {
    const next = worker ??= start();
    const id = ++sequence;
    const timer = treatment ? setTimeout(() =>
      stop(next, "The edge treatment exceeded 90 seconds. Use fewer treatment steps or a simpler input."), 90_000) : undefined;
    calls.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value as T); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    try { next.postMessage({ id, ...data }); }
    catch (error) { clearTimeout(timer); calls.delete(id); reject(error); }
  });
}
export const regenerateDabbleRecipe = (recipe: DabbleRecipe, rebuildSketch = false) =>
  call<Awaited<ReturnType<typeof buildDabbleRecipe>>>({ op: "dabble-recipe", recipe, rebuildSketch });
export const parseMesh = (bytes: Uint8Array) => call<MeshData>({ op: "parse", bytes });
export const createImageRelief = (map: ReliefMap, width: number, depth: number, base: number, rise: number) =>
  call<ReturnType<typeof buildImageRelief>>({ op: "image-relief", map, width, depth, base, rise });
export function buildDrawingSheet(options: DrawingSheetOptions, objects: ObjectNode[], meshes: Record<string, MeshData>) {
  const active = Object.fromEntries(objects.flatMap(object => object.source.kind === "mesh" ?
    [[object.source.assetPath, meshes[object.source.assetPath]]] : []));
  return call<Uint8Array>({ op: "drawing-sheet", options, objects, meshes: active });
}
export function buildModel(format: MeshFormat, objects: ObjectNode[], meshes: Record<string, MeshData>) {
  const active = Object.fromEntries(objects.flatMap(object => object.source.kind === "mesh" ?
    [[object.source.assetPath, meshes[object.source.assetPath]]] : []));
  return call<Uint8Array>({ op: format === "stl" ? "export" : `export-${format}`, objects, meshes: active });
}

export function analyzeClearance(objects: readonly ObjectNode[], meshes: Record<string, MeshData>) {
  const active = Object.fromEntries(objects.flatMap(object => object.source.kind === "mesh" ?
    [[object.source.assetPath, meshes[object.source.assetPath]]] : []));
  return call<ClearanceReading>({ op: "measure-clearance", objects, meshes: active });
}

export const measureDesign = (object: ObjectNode, mesh?: MeshData) =>
  call<DesignMeasurements>({ op: "measure-design", object, mesh });
export const buildWallThicknessMap = (object: ObjectNode, mesh?: MeshData) =>
  call<WallThicknessMap>({ op: "wall-thickness-map", object, mesh });
export const probeWallThickness = (object: ObjectNode, entry: Vec3, outward: Vec3, mesh?: MeshData) =>
  call<WallThickness>({ op: "measure-wall", object, entry, outward, mesh });
export const sectionDesign = (object: ObjectNode, axis: SectionAxis, offset: number, mesh?: MeshData) =>
  call<SectionMeasurement>({ op: "section-design", object, axis, offset, mesh });
export const sculptMeshStroke = (object: ObjectNode, mesh: MeshData | undefined, brush: SculptBrush, samples: SculptSample[]) =>
  call<Awaited<ReturnType<typeof sculptSolidStroke>>>({ op: "sculpt-solid", object, mesh, brush, samples });
export const brushMeshFaces = (object: ObjectNode, mesh: MeshData, mode: MeshFaceBrushMode,
  radiusMm: number, samples: SurfaceBrushSample[]) =>
  call<number[] | null>({ op: "paint-mesh-faces", object, mesh, mode, radiusMm, samples });
export const pickMeshFace = (object: ObjectNode, mesh: MeshData | undefined, face: number) =>
  call<ReturnType<typeof selectMeshFace>>({ op: "mesh-face", object, mesh, face });
export const inspectShellStock = (mesh: MeshData) => call<boolean>({ op: "inspect-shell-stock", mesh });
export const applyMeshShell = (object: ObjectNode, mesh: MeshData | undefined, face: number | number[] | SurfaceShellOpenings, wallMm: number, originalMesh?: MeshData) =>
  call<Awaited<ReturnType<typeof cutMeshShell>>>({ op: "mesh-shell", object, mesh, face, wallMm, originalMesh });
export const applyMeshPattern = (object: ObjectNode, mesh: MeshData | undefined, settings: MeshPatternSettings) =>
  call<Awaited<ReturnType<typeof cutMeshPattern>>>({ op: "mesh-pattern", object, mesh, settings });
export const remeshMesh = (object: ObjectNode, mesh: MeshData, targetMm: number) =>
  call<Awaited<ReturnType<typeof remeshSolid>>>({ op: "remesh", object, mesh, targetMm });
export const simplifyMesh = (object: ObjectNode, mesh: MeshData, toleranceMm: number) =>
  call<Awaited<ReturnType<typeof simplifySolidMesh>>>({ op: "simplify-solid", object, mesh, toleranceMm });
export const separateMeshShells = (object: ObjectNode, mesh: MeshData, capacity: number) =>
  call<Awaited<ReturnType<typeof separateSolidShells>>>({ op: "separate-shells", object, mesh, capacity });
export const splitAtSection = (object: ObjectNode, axis: SectionAxis, offset: number, mesh?: MeshData) =>
  call<Awaited<ReturnType<typeof splitSolid>>>({ op: "split-solid", object, mesh, axis, offset });
export const inspectMesh = (mesh: MeshData) => call<MeshInspection>({ op: "inspect", mesh });
export const previewRepair = (object: ObjectNode, mesh: MeshData, extended = false) =>
  call<RepairPreview | null>({ op: "repair", object, mesh, extended });
export function packParts(objects: ObjectNode[], bundles: DesignBundle[], selected: string[] | undefined,
  plate: Vec3, settings: PackingSettings, meshes: Record<string, MeshData>, diameter?: number) {
  const active = Object.fromEntries(objects.flatMap(object => !object.hidden && !object.role && object.source.kind === "mesh" ?
    [[object.source.assetPath, meshes[object.source.assetPath]]] : []));
  return call<ReturnType<typeof packDesignParts>>({ op: "pack-design", objects, bundles, selected, plate, settings, meshes: active, diameter });
}

export const checkBuildPlate = (objects: ObjectNode[], plate: Vec3, meshes: Record<string, MeshData>, diameter?: number) => {
  const active: Record<string, MeshData> = {};
  for (const object of objects) {
    if (object.source.kind === "mesh") active[object.source.assetPath] = meshes[object.source.assetPath];
  }
  return call<FitReport[]>({ op: "check-plate", objects, plate, meshes: active, diameter });
};
export const layFlatOnFace = (object: ObjectNode, point: Vec3, outward: Vec3, mesh?: MeshData) =>
  call<Transform>({ op: "place-on-face", object, point, outward, mesh });
export const adjustPlacement = (object: ObjectNode, plate: Vec3, placement: Placement, mesh?: MeshData) =>
  call<Transform>({ op: "place", object, plate, placement, mesh });

export const buildSliceParts = (objects: ObjectNode[], meshes: Record<string, MeshData>) => {
  const active: Record<string, MeshData> = {};
  for (const object of objects) {
    if (object.source.kind === "mesh") active[object.source.assetPath] = meshes[object.source.assetPath];
  }
  return call<Uint8Array[]>({ op: "slice-parts", objects, meshes: active });
};


function selectedMeshes(objects: ObjectNode[], meshes: Record<string, MeshData>) {
  return Object.fromEntries(objects.flatMap(object => object.source.kind === "mesh" ?
    [[object.source.assetPath, meshes[object.source.assetPath]]] : []));
}

export const divideDesignSolids = (objects: [ObjectNode, ObjectNode], meshes: Record<string, MeshData>) =>
  call<Awaited<ReturnType<typeof divideSolids>>>({ op: "divide-solids", objects, meshes: selectedMeshes(objects, meshes) });

function bundleInputs(objects: ObjectNode[]): ObjectNode[] {
  return objects.flatMap(object => object.group?.operation === "bundle" ? bundleInputs(object.group.members) : [object]);
}

export function buildGroup(objects: ObjectNode[], meshes: Record<string, MeshData>, operation?: Parameters<typeof buildSolidGroup>[2],
  finish?: Parameters<typeof buildSolidGroup>[3]) {
  const inputs = selectedMeshes(operation === "bundle" || objects.length === 1 ? objects : bundleInputs(objects), meshes);
  return call<Awaited<ReturnType<typeof buildSolidGroup>>>({ op: "solid-group", objects, meshes: inputs, operation, finish }, Boolean(finish));
}

export const buildBoolean = (mode: BooleanMode, objects: [ObjectNode, ObjectNode], meshes: Record<string, MeshData>) => {
  const inputs = selectedMeshes(objects, meshes);
  return call<Awaited<ReturnType<typeof booleanSolid>>>({ op: "boolean", mode, objects, meshes: inputs });
};
export const checkOverhang = (object: ObjectNode, angle: number, mesh?: MeshData) =>
  call<ReturnType<typeof overhangReport>>({ op: "overhang", object, mesh, angle });
