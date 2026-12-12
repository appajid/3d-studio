import { paintMeshFaces } from "./mesh-face-brush";
import type { MeshFaceBrushMode, SurfaceBrushSample } from "../create/mesh-face-selection";
import type { SurfaceShellOpenings } from "../create/mesh-shell";
import { hasNestedShellSurfaces, selectMeshFace } from "./mesh-face";
import { buildImageRelief } from "./image-relief";
import type { ReliefMap } from "../create/image-relief";
import { packDesignParts } from "../prepare/packing";
import type { PackingSettings } from "../create/packing";
import { measureWallThicknessMap } from "./wall-thickness-map";
import type { MeshPatternSettings } from "../create/mesh-pattern";
import type { SculptBrush, SculptSample } from "../create/sculpt";
import { buildDabbleRecipe } from "./dabble-recipe";
import type { DabbleRecipe } from "../create/dabble-recipe";
import type { SolidFinish } from "../create/solid-finish";
import { measureDesignObject, measureWallThickness, sectionDesignObject, type SectionAxis } from "./design-inspection";
import { exportDrawingSheet, type DrawingSheetOptions } from "../interchange/drawing-sheet";
import { exportGltf } from "../interchange/gltf-export";
import { exportStep } from "../interchange/step-export";
import { exportPly } from "../interchange/ply-export";
import { exportObj } from "../interchange/obj-export";
import { exportThreeMf } from "../interchange/three-mf";
import type { DesignBundle, GroupOperation, ObjectNode, Vec3 } from "../create/design";
import { overhangReport } from "../prepare/support";
import { checkFit, placeObject, placeObjectOnFace, type Placement } from "../prepare/plate";
import { exportDesignStl, exportStl, parseStl, type MeshData } from "./mesh";
import { proposeRepair, type RepairChanges } from "./repair";
import { booleanSolid, buildSolidGroup, cutMeshPattern, cutMeshShell, divideSolids, measureClearance, remeshSolid, sculptSolidStroke, separateSolidShells, simplifySolidMesh, solidStatus, splitSolid, type BooleanMode } from "./solid";
import { inspectEdges, topology, type MeshInspection, type MeshReport } from "./topology";

export interface RepairPreview {
  bytes: Uint8Array;
  mesh: MeshData;
  centerShiftMm: Vec3;
  changes: RepairChanges;
  before: MeshReport;
  after: MeshReport;
}
export type Request = { id: number } &
  ({ op: "parse"; bytes: Uint8Array } |
   { op: "image-relief"; map: ReliefMap; width: number; depth: number; base: number; rise: number } |
   { op: "dabble-recipe"; recipe: DabbleRecipe; rebuildSketch?: boolean } |
   { op: "export" | "export-3mf" | "export-obj" | "export-glb" | "export-gltf" | "export-ply" | "export-step"; objects: ObjectNode[]; meshes: Record<string, MeshData> } |
   { op: "drawing-sheet"; options: DrawingSheetOptions; objects: ObjectNode[]; meshes: Record<string, MeshData> } |
   { op: "slice-parts"; objects: ObjectNode[]; meshes: Record<string, MeshData> } |
   { op: "inspect"; mesh: MeshData } |
   { op: "measure-clearance"; objects: ObjectNode[]; meshes: Record<string, MeshData> } |
   { op: "measure-design"; object: ObjectNode; mesh?: MeshData } |
   { op: "wall-thickness-map"; object: ObjectNode; mesh?: MeshData } |
   { op: "measure-wall"; object: ObjectNode; entry: Vec3; outward: Vec3; mesh?: MeshData } |
   { op: "section-design"; object: ObjectNode; mesh?: MeshData; axis: SectionAxis; offset: number } |
   { op: "sculpt-solid"; object: ObjectNode; mesh?: MeshData; brush: SculptBrush; samples: SculptSample[] } |
   { op: "paint-mesh-faces"; object: ObjectNode; mesh: MeshData; mode: MeshFaceBrushMode; radiusMm: number; samples: SurfaceBrushSample[] } |
   { op: "mesh-face"; object: ObjectNode; mesh?: MeshData; face: number } |
   { op: "inspect-shell-stock"; mesh: MeshData } |
   { op: "mesh-shell"; object: ObjectNode; mesh?: MeshData; face: number | number[] | SurfaceShellOpenings; wallMm: number; originalMesh?: MeshData } |
   { op: "mesh-pattern"; object: ObjectNode; mesh?: MeshData; settings: MeshPatternSettings } |
   { op: "remesh"; object: ObjectNode; mesh: MeshData; targetMm: number } |
   { op: "simplify-solid"; object: ObjectNode; mesh: MeshData; toleranceMm: number } |
   { op: "separate-shells"; object: ObjectNode; mesh: MeshData; capacity: number } |
   { op: "split-solid"; object: ObjectNode; mesh?: MeshData; axis: SectionAxis; offset: number } |
   { op: "repair"; mesh: MeshData; object: ObjectNode; extended?: boolean } |
   { op: "solid-group"; objects: ObjectNode[]; meshes: Record<string, MeshData>; operation?: GroupOperation; finish?: SolidFinish } |
   { op: "divide-solids"; objects: [ObjectNode, ObjectNode]; meshes: Record<string, MeshData> } |
   { op: "boolean"; mode: BooleanMode; objects: [ObjectNode, ObjectNode]; meshes: Record<string, MeshData> } |
   { op: "overhang"; object: ObjectNode; mesh?: MeshData; angle: number } |
   { op: "pack-design"; objects: ObjectNode[]; bundles: DesignBundle[]; selected?: string[]; plate: Vec3; settings: PackingSettings; meshes: Record<string, MeshData>; diameter?: number } |
   { op: "check-plate"; objects: ObjectNode[]; plate: Vec3; diameter?: number; meshes: Record<string, MeshData> } |
   { op: "place-on-face"; object: ObjectNode; point: Vec3; outward: Vec3; mesh?: MeshData } |
   { op: "place"; object: ObjectNode; plate: Vec3; placement: Placement; mesh?: MeshData });

function objectMesh(object: ObjectNode, meshes: Record<string, MeshData>) {
  return object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined;
}
async function inspect(positions: Float32Array) {
  const data = topology(positions);
  try { data.report.manifold = await solidStatus(data); }
  catch (error) { console.warn("Manifold verification unavailable", error); }
  return data;
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    let value: unknown;
    const transfer: Transferable[] = [];
    switch (data.op) {
      case "dabble-recipe": {
        const result = await buildDabbleRecipe(data.recipe, { rebuildSketch: data.rebuildSketch === true });
        value = result;
        transfer.push(result.bytes.buffer, result.mesh.positions.buffer);
        break;
      }
      case "image-relief": {
        const result = buildImageRelief(data.map, data.width, data.depth, data.base, data.rise);
        value = result;
        transfer.push(result.bytes.buffer, result.mesh.positions.buffer);
        break;
      }
      case "parse": {
        const mesh = parseStl(data.bytes);
        value = mesh;
        transfer.push(mesh.positions.buffer);
        if (mesh.groupFaceMembers) transfer.push(mesh.groupFaceMembers.buffer as ArrayBuffer);
        break;
      }
      case "export-glb":
      case "export-gltf": {
        const bytes = exportGltf(data.op === "export-glb" ? "glb" : "gltf", data.objects, data.meshes);
        value = bytes;
        transfer.push(bytes.buffer);
        break;
      }
      case "export-ply":
      case "export-step": {
        const encode = data.op === "export-ply" ? exportPly : exportStep;
        const bytes = encode(data.objects, data.meshes);
        value = bytes;
        transfer.push(bytes.buffer);
        break;
      }
      case "export":
      case "export-obj":
      case "export-3mf": {
        const encode = data.op === "export" ? exportDesignStl : data.op === "export-obj" ? exportObj : exportThreeMf;
        const bytes = encode(data.objects, data.meshes);
        value = bytes;
        transfer.push(bytes.buffer);
        break;
      }
      case "drawing-sheet": {
        const bytes = exportDrawingSheet(data.options, data.objects, data.meshes);
        value = bytes;
        transfer.push(bytes.buffer);
        break;
      }
      case "slice-parts": {
        const parts = data.objects.map(object => exportDesignStl([object], data.meshes));
        value = parts;
        parts.forEach(part => transfer.push(part.buffer));
        break;
      }
      case "measure-clearance":
        value = await measureClearance(data.objects, data.meshes);
        break;
      case "measure-design":
        value = await measureDesignObject(data.object, data.mesh);
        break;
      case "wall-thickness-map": {
        const map = await measureWallThicknessMap(data.object, data.mesh);
        value = map;
        transfer.push(map.positions.buffer, map.distancesMm.buffer);
        break;
      }
      case "measure-wall":
        value = await measureWallThickness(data.object, data.entry, data.outward, data.mesh);
        break;
      case "section-design": {
        const section = sectionDesignObject(data.object, data.axis, data.offset, data.mesh);
        value = section;
        transfer.push(section.lines.buffer);
        break;
      }
      case "sculpt-solid": {
        const sculpted = await sculptSolidStroke(data.object, data.mesh, data.brush, data.samples);
        value = sculpted;
        if (sculpted) transfer.push(sculpted.bytes.buffer, sculpted.mesh.positions.buffer);
        break;
      }
      case "paint-mesh-faces":
        value = paintMeshFaces(data.object, data.mesh, data.mode, data.radiusMm, data.samples);
        break;
      case "mesh-face": {
        const result = selectMeshFace(data.object, data.mesh, data.face);
        value = result;
        transfer.push(result.positions.buffer);
        break;
      }
      case "inspect-shell-stock":
        value = hasNestedShellSurfaces(data.mesh);
        break;
      case "mesh-shell": {
        const result = await cutMeshShell(data.object, data.mesh, data.face, data.wallMm, data.originalMesh);
        value = result;
        transfer.push(result.bytes.buffer, result.mesh.positions.buffer);
        if (result.sourceBytes) transfer.push(result.sourceBytes.buffer);
        break;
      }
      case "mesh-pattern": {
        const pattern = await cutMeshPattern(data.object, data.mesh, data.settings);
        value = pattern;
        transfer.push(pattern.bytes.buffer, pattern.mesh.positions.buffer);
        if (pattern.sourceBytes) transfer.push(pattern.sourceBytes.buffer);
        break;
      }
      case "remesh": {
        const remeshed = await remeshSolid(data.object, data.mesh, data.targetMm);
        value = remeshed;
        if (remeshed) transfer.push(remeshed.bytes.buffer, remeshed.mesh.positions.buffer);
        break;
      }
      case "simplify-solid": {
        const simplified = await simplifySolidMesh(data.object, data.mesh, data.toleranceMm);
        value = simplified;
        if (simplified) transfer.push(simplified.bytes.buffer, simplified.mesh.positions.buffer);
        break;
      }
      case "separate-shells":
      case "split-solid": {
        const parts = data.op === "split-solid"
          ? await splitSolid(data.object, data.axis, data.offset, data.mesh)
          : await separateSolidShells(data.object, data.mesh, data.capacity);
        value = parts;
        parts.forEach(part => transfer.push(part.bytes.buffer, part.mesh.positions.buffer));
        break;
      }
      case "inspect": {
        const scanned = await inspect(data.mesh.positions);
        const overlay = inspectEdges(scanned);
        value = { report: scanned.report, ...overlay } satisfies MeshInspection;
        for (const points of Object.values(overlay.issueEdges)) transfer.push(points.buffer);
        break;
      }
      case "repair": {
        const result = proposeRepair(data.mesh.positions, data.extended);
        value = null;
        if (!result || data.object.source.kind !== "mesh") break;
        const path = data.object.source.assetPath;
        const neutral: ObjectNode = { ...data.object, transform: {
          translationMm: [0, 0, 0], scale: [1, 1, 1], rotation: [0, 0, 0, 1],
        } };
        const bytes = exportStl([neutral], {
          [path]: { positions: result.positions, dimensionsMm: data.mesh.dimensionsMm },
        });
        const mesh = parseStl(bytes);
        const after = (await inspect(mesh.positions)).report;
        if (after.boundaryEdges > result.before.boundaryEdges ||
            after.nonManifoldEdges > result.before.nonManifoldEdges ||
            after.windingConflicts > result.before.windingConflicts ||
            (result.changes.closedHoles && after.manifold !== "solid")) {
          throw new Error("The proposed repair could not be verified. The original model is intact.");
        }
        value = { bytes, mesh, centerShiftMm: result.centerShiftMm, changes: result.changes,
          before: result.before, after } satisfies RepairPreview;
        transfer.push(bytes.buffer, mesh.positions.buffer);
        break;
      }
      case "solid-group": {
        const result = await buildSolidGroup(data.objects, data.meshes, data.operation, data.finish);
        value = result;
        transfer.push(result.bytes.buffer, result.mesh.positions.buffer);
        if (result.mesh.groupFaceMembers) transfer.push(result.mesh.groupFaceMembers.buffer as ArrayBuffer);
        break;
      }
      case "divide-solids": {
        const parts = await divideSolids(data.objects, data.meshes);
        value = parts;
        parts.forEach(part => transfer.push(part.bytes.buffer, part.mesh.positions.buffer));
        break;
      }
      case "boolean": {
        const result = await booleanSolid(data.mode, data.objects, data.meshes);
        value = result;
        transfer.push(result.bytes.buffer, result.mesh.positions.buffer, ...result.operands.map(bytes => bytes.buffer));
        break;
      }
      case "overhang": {
        const report = overhangReport(data.object, data.mesh, data.angle);
        value = report;
        transfer.push(report.outlines.buffer);
        break;
      }
      case "pack-design":
        value = packDesignParts(data.objects, data.bundles, data.selected, data.plate, data.settings, data.meshes, data.diameter);
        break;
      case "check-plate":
        value = data.objects.map(object => checkFit(object, data.plate, objectMesh(object, data.meshes), data.diameter));
        break;
      case "place-on-face":
        value = placeObjectOnFace(data.object, data.point, data.outward, data.mesh);
        break;
      case "place":
        value = placeObject(data.object, data.plate, data.placement, data.mesh);
        break;
    }
    self.postMessage({ id: data.id, value }, { transfer });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : "Geometry operation failed." });
  }
};
