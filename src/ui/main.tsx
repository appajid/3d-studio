import { AssetPatternTransform } from "./asset-pattern-transform";
import { assetPatternAngleStep, type AssetPatternSettings } from "../create/asset-pattern";
import { componentLinkKey, componentRevision, copyComponentSource, detachComponentTree, linkedComponentChanges,
  linkedPlacementOffset, synchronizeComponentSources } from "../create/component-links";
import { guidesOnFace, guideInObject, rebaseGuides, maxLayoutGuides, type FaceGuide } from "../create/layout-guides";
import { linkedPatternMembers, type LinkedPattern } from "../create/linked-pattern";
import { maxPatternInstances } from "../create/pattern";
import { LinkedPatternEditor } from "./linked-pattern-editor";
import { DesignAssets } from "./design-assets";
import { ShapeIcon, catalogIconColor } from "./catalog-icon";
import { listSavedComponents, publishSavedComponent, readSavedComponent, saveLocalComponent, type SavedComponent } from "../library/design-assets";
import { applyDesignMaterial, inspectionMaterials, type DesignMaterial } from "../create/material-mass";
import { meshFaceIndices, type MeshFaceBrushMode, type SurfaceBrushSample } from "../create/mesh-face-selection";
import { meshFaceSelectionHighlight } from "../geometry/mesh-face-brush";
import { shellOpeningMarker } from "../geometry/mesh-face";
import { equalShellOpeningEntries, shelledObject, shellOpeningEntries, shellOpeningLimit, shellSourceObject, shellTriangleLimit, type IndividualShellOpenings, type MeshShell, type ShellOpeningEntry, type SurfaceShellOpenings, type ShellOpeningAnchor } from "../create/mesh-shell";
import { MeshShellEditor } from "./mesh-shell-editor";
import { GuidedLessons, isPracticeBox, LessonStep, practiceSize, type ModelLesson } from "./guided-lessons";
import { AnimationDialog } from "./animation-dialog";
import { reliefFootprint, type ReliefImage, type ReliefMap, type ReliefSettings } from "../create/image-relief";
import { ImageReliefDialog } from "./image-relief-dialog";
import type { ViewAppearance } from "./viewport-appearance";
import type { CameraView } from "./viewport-camera";
import { explodedPartCount, explodedSources } from "../create/exploded-view";
import { ExplodedViewDialog, type ExplodedViewData } from "./exploded-view-dialog";
import { TurntableDialog } from "./turntable-dialog";
import { prepareShowcase, ShowcaseDialog, type ShowcaseData } from "./showcase-dialog";
import type { Turntable } from "./viewport-turntable";
import { packingUnits, type PackingSettings } from "../create/packing";
import { PackingDialog } from "./packing-dialog";
import { ClearancePanel } from "./clearance-panel";
import type { WallThicknessMap } from "../geometry/wall-thickness-map";
import { WallThicknessLegend } from "./wall-thickness-legend";
import { defaultMeshPattern, patternedObject, type MeshPatternSettings } from "../create/mesh-pattern";
import { MeshPatternEditor } from "./mesh-pattern-editor";
import { sculptedObject, sculptRadiusRange, sculptStrengthRange, type SculptBrush, type SculptSample } from "../create/sculpt";
import { collectPartBundle, instantiatePartBundle, orderPublishedRoots, type PartBundle } from "../create/part-bundle";
import { defaultDesignColor, setDesignOpacity, transparentDesignOpacity } from "../create/appearance";
import { createHingeSet } from "../create/hinge";
import { instantiateStarter, starterPresets } from "../create/starter-presets";
import { createShapePreset, shapeCategories, shapePresets, type ShapePreset } from "../create/shape-presets";
import { isPrusaModel, prusaFilaments, prusaRoutes } from "../print/prusa-routes";
import { paintDirections, type SurfaceColors } from "../print/surface-paint";
import { MaterialControls } from "./material-controls";
import { calibrationTemplates, makeCalibrationPlate, type CalibrationTemplate } from "../print/calibration";
import type { SectionAxis, WallThickness } from "../geometry/design-inspection";
import type { BooleanMode, ClearanceReading } from "../geometry/solid";
import { extendedBambuModel, isLocalBambuModel } from "../printer/bambu-models";
import { filamentChannels, type FilamentChannel, type ImportedFilament } from "../print/filaments";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { FaceWorkplane } from "../create/face-workplane";
import { Quaternion, Vector3 } from "three";
import { activatePlate, applyEdit, assetPaths, designObjectCount, designTree, groupDepth, localDimensions, maxAssets, maxGroupDepth, maxGroupMembers, maxObjects, maxPlates, maxProjectAssetBytes, maxRepairSteps, maxDesignNotes, maxTranslationMm, newProject, validDesignNoteText,
  objectAssetPaths, objectKind, plateWorkspace, visibleDesignObjects, type Design, type DesignBundle, type Edit, type GroupOperation, type ModelAsset, type ObjectNode, type ObjectState, type Project, type Vec3 } from "../create/design";
import type { SolidFinish } from "../create/solid-finish";
import type { DabbleRecipe } from "../create/dabble-recipe";
import { DabbleRecipeEditor } from "./dabble-recipe-editor";
import { designMatrix, maxShear } from "../create/affine";
import { remapBundles } from "../create/design";
import { groupPathOnPlate, memberInGroup, memberOnPlate, rebuildGroupPath, replaceGroupMesh, replaceMember, resolveGroupPath, setHole, solidObjects } from "../create/groups";
import { DesignNotes, type NoteDraft } from "./design-notes";
import { commit, commitDuplicate, initialHistory, mapHistoryDesigns, redo, undo, type History } from "../create/history";
import type { MeshData } from "../geometry/mesh";
import type {} from "../desktop/bridge";
import { adjustPlacement, packParts, analyzeClearance, applyMeshPattern, applyMeshShell, brushMeshFaces, inspectShellStock, pickMeshFace, buildWallThicknessMap, buildBoolean, buildGroup, buildModel, buildDrawingSheet, createImageRelief, buildSliceParts, checkBuildPlate, divideDesignSolids, checkOverhang, layFlatOnFace, parseMesh, previewRepair, probeWallThickness, remeshMesh, sculptMeshStroke, separateMeshShells, simplifyMesh, splitAtSection, regenerateDabbleRecipe } from "./geometry-client";
import { Viewport, type FaceWorkplanePick, type SurfacePick, type View, type ViewportPreview } from "./viewport";
import { MeshSimplifyEditor, type SimplifyDraft } from "./mesh-simplify-editor";
import { DesignInspection, useDesignInspection } from "./design-inspection";
import { EdgeTreatmentEditor } from "./edge-treatment-editor";
import { edgeEditableObject, type EdgePrimitive } from "../create/edge-treatment";
import { LoftEditor } from "./loft-editor";
import { defaultLoft, type Loft } from "../create/loft";
import { changeLoftSections } from "../create/loft-placement";
import { SweepEditor } from "./sweep-editor";
import { defaultSweep, type Sweep } from "../create/sweep";
import { changeSweptProfile } from "../create/sweep-placement";
import { RevolveEditor } from "./revolve-editor";
import { defaultRevolve, type Revolve } from "../create/revolve";
import { changeRevolvedProfile } from "../create/revolve-placement";
import { PartEditor } from "./part-editor";
import { defaultPart, isPart, matchingNut, partCatalog, partDimensions, type Part, type PartKind } from "../create/parts";
import { SketchEditor } from "./sketch-editor";
import { FaceSketchEditor, type FaceSketchTool } from "./face-sketch-editor";
import { canDescribePath, pickDescribedHole, type DescribedEdit } from "../create/describe-edit";
import { DescribeEditDialog } from "./describe-edit-dialog";
import { faceSketchPlacement, faceSketchProfile, faceSketchReference, type FaceSketchReference } from "../create/face-sketch";
import { designImportFormats, designExportFormats, exchangeLabels, isReliefFormat, type ExchangeFormat, type MeshFormat } from "../interchange/formats";
import { DrawingSheetDialog } from "./drawing-sheet-dialog";
import type { DrawingSheetOptions } from "../interchange/drawing-sheet";
import { FormatDropdown } from "./format-dropdown";
import { isRasterFormat, type RasterFormat } from "../interchange/raster";
import { exportRaster, openRaster, openReliefRaster } from "./raster-io";
import { ArtworkImportDialog } from "./svg-import";
import { exportSketchSvg } from "../interchange/svg-export";
import { parseSvgProfiles, type SvgProfiles } from "../interchange/svg";
import { defaultSketch, sketchBounds, type Point2, type Sketch } from "../create/sketch";
import { changeExtrudedSketch } from "../create/sketch-placement";
import { DesignAlignment } from "./design-alignment";
import { DesignInspector } from "./design-inspector";
import { transformLabels, type AssetPatternCanvasEdit, type TransformTool, type ViewportTool } from "../create/viewport-transform";
import { expandBundleSelection, updateSelection } from "../create/selection";
import { duplicateObject, moveObjectBy, pasteDesignObjects, repeatedDuplicateTransform } from "../create/precision";
import { linearPattern, mirrorObject, type MirrorAxis, type PatternAxis } from "../create/pattern";
import { alignDesignObject, alignDesignSelection, placeDesignObject, placementSteps, type AlignmentAxes, type PlacementMode,
  type PlacementStep, type PlacementTarget } from "../create/workplane";
import { PreparePanel, PrepareTools, usePlateReport, useSurfaceReport, type ActiveRepair } from "./prepare";
import type { IssueEdge } from "../geometry/topology";
import { requirePlacement, type Placement } from "../prepare/plate";
import { CustomPrinterEditor } from "./custom-printer";
import { checkCustomMaterial } from "../print/custom-printer";
import { PrintOptions, PrintReview } from "./print-setup";
import { LayerPreview } from "./layer-preview";
import { defaultResinSetup, resinProfiles, type ResinExposure, type ResinFormat, type ResinPlateSetup, type ResinSummary } from "../print/resin";
import { drainDepth, drainDiameter, maxResinDrains, resinSourceKey, type HollowDraft } from "../print/resin-hollowing";
import { resolveResinDrains } from "../print/resin-placements";
import { ResinHollowControls } from "./resin-hollow";
import { ResinLayerPreview, ResinOptions, ResinReview } from "./resin";
import { LocalPrinterPanel } from "./local-printer";
import type { HandoffRequest, HandoffResult } from "../printer/bambu";
import type { EngineStatus, SliceSummary } from "../print/api";
import { defaultPrintSettings, isBambuOfflineModel, printPrinterFor, resolveSettings, type PrintSettings } from "../print/setup";
import { maxPrintObjects } from "../print/model";
import { AiAssistant, AiDesign, useAiStudio, type AiPreview } from "./ai-studio";
import { editablePlan } from "../ai/saved-plan";
import { layOutParts } from "../create/assembly";
import { CostingContext, useDesignTime } from "./cost-estimate";
import { LevelContext, LevelPicker, WelcomeDialog, saveLevel, savedLevel, type Level } from "./level";
import { plainError, readProjectNote, writeProjectNote } from "./preferences";
import { ErrorScreen, RecoveryDialog, useAutosave } from "./recovery";
import type { RecoveryInfo } from "../desktop/recovery";
import "./style.css";

const freshProject = () => newProject(crypto.randomUUID(), crypto.randomUUID(), new Date().toISOString());
const practiceBox = shapePresets.find(shape => shape.id === "box")!;
const noNotes = [] as const;
const partKinds = Object.keys(partCatalog) as PartKind[];
const units = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
type Workspace = "create" | "prepare" | "print";
const beginnerImports: readonly ExchangeFormat[] = ["stl", "3mf", "obj", "step", "svg", "png", "jpg"];
const beginnerExports: readonly ExchangeFormat[] = ["stl", "3mf", "preview-png"];
const technicalShapes = ["Paraboloid", "Icosahedron", "Dodecahedron", "Octahedron", "Tetrahedron"];
const technicalCategories: readonly string[] = ["Hardware", "Generators"];
const projectMark = (project: Project) => JSON.stringify([project.title, project.costing?.rates ?? null, project.costing?.job ?? null,
  ...[plateWorkspace(project), ...(project.otherPlates ?? [])].map(item =>
    [item.plate, item.design.revision, item.printSetup ?? null, item.filamentPlan ?? null, item.resinSetup ?? null])]);

function isTextEditing(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

async function loadDesignMeshes(objects: ObjectNode[], assets: ModelAsset[]) {
  const data: Record<string, MeshData> = {};
  const allObjects = [...designTree(objects)];
  const activeAssets = new Set(allObjects.flatMap(object =>
    object.source.kind === "mesh" ? [object.source.assetPath] : []));
  for (const asset of assets) {
    if (activeAssets.has(asset.path)) data[asset.path] = await parseMesh(asset.bytes);
  }
  for (const object of allObjects) {
    if (object.source.kind !== "mesh") continue;
    const mesh = data[object.source.assetPath];
    if (object.colorMode === "members" && (!mesh.groupFaceMembers ||
        mesh.groupFaceMembers.some(member => member > (object.group?.members.length ?? 0)))) {
      throw new Error("The model’s group colors do not match the project record.");
    }
    const declared = object.source.dimensionsMm;
    if (mesh.dimensionsMm.some((value, index) => Math.abs(value - declared[index]) > 0.0001)) {
      throw new Error("The model dimensions do not match the project record.");
    }
  }
  return data;
}

function Studio() {
  const [level, setLevel] = useState<Level | undefined>(savedLevel);
  const shownLevel = level ?? "beginner";
  const more = shownLevel !== "beginner", all = shownLevel === "advanced";
  function changeLevel(next: Level) {
    saveLevel(next);
    setLevel(next);
    if (next === "beginner" && technicalCategories.includes(shapeCategory)) setShapeCategory("Basic shapes");
  }
  const [recovery, setRecovery] = useState<{ ready: boolean; info?: RecoveryInfo }>({ ready: false });
  const [recovered, setRecovered] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [project, setProject] = useState(freshProject);
  const [history, setHistory] = useState(() => initialHistory(project.design));
  const otherHistories = useRef(new Map<string, History>());
  const linkBaseline = useRef<{ projectId: string; plateId: string; design: Design }>(undefined);
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const [lessonChoice, setLessonChoice] = useState<"model" | "measure" | "mounting">();
  const [modelLesson, setModelLesson] = useState<ModelLesson>();
  const [measurementComplete, setMeasurementComplete] = useState(false);
  const [meshes, setMeshes] = useState<Record<string, MeshData>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [alignmentSelection, setAlignmentSelection] = useState<string>();
  const [designClipboard, setDesignClipboard] = useState<{
    objects: ObjectNode[]; bundles: DesignBundle[]; cut: boolean; pastes: number;
  }>();
  function setChosen(id: string | null) { setSelectedIds(id ? [id] : []); }
  const [dabbleEditor, setDabbleEditor] = useState<{ recipe: DabbleRecipe; object: ObjectNode; member: boolean }>();
  const [edgeEditor, setEdgeEditor] = useState<{ object: ObjectNode & { source: EdgePrimitive }; member: boolean }>();
  const [loftEditor, setLoftEditor] = useState<{ loft: Loft; target?: ObjectNode; member?: boolean; placement?: PlacementTarget }>();
  const [sweepEditor, setSweepEditor] = useState<{ sweep: Sweep; target?: ObjectNode; member?: boolean; placement?: PlacementTarget }>();
  const [revolveEditor, setRevolveEditor] = useState<{ revolve: Revolve; target?: ObjectNode; member?: boolean; placement?: PlacementTarget }>();
  const previewRef = useRef<ViewportPreview>(null);
  const [animationOpen, setAnimationOpen] = useState(false);
  const [showcase, setShowcase] = useState<ShowcaseData>();
  const [explodedDraft, setExplodedDraft] = useState<ExplodedViewData>();
  const [turntableDraft, setTurntableDraft] = useState<{ view: Turntable; failure?: string }>();
  const [drawingSheet, setDrawingSheet] = useState(false);
  const [packing, setPacking] = useState<{ failure?: string }>();
  const [mountingLesson, setMountingLesson] = useState<{ projectId: string; plateId: string; stockId?: string }>();
  const [linkedPatternEditor, setLinkedPatternEditor] = useState<ObjectNode>();
  const [assetPatternAnchorId, setAssetPatternAnchorId] = useState<string>();
  const [assetPatternTransformId, setAssetPatternTransformId] = useState<string>();
  const [partEditor, setPartEditor] = useState<{ part: Part; target?: ObjectNode; member?: boolean; placeBeside?: ObjectNode }>();
  const [reliefImport, setReliefImport] = useState<{ name: string; image: ReliefImage; failure?: string }>();
  const [artworkImport, setArtworkImport] = useState<{ name: string; format: "SVG" | "PNG" | "JPG"; profiles: SvgProfiles; placement?: Point2 }>();
  const [describing, setDescribing] = useState<{
    path: ObjectNode[]; revision: typeof history.current; failure?: string;
  }>();
  const [faceSketch, setFaceSketch] = useState<{ target: ObjectNode; plane: FaceWorkplane; reference: FaceSketchReference }>();
  const [sketchEditor, setSketchEditor] = useState<{ sketch: Sketch; target?: ObjectNode; member?: boolean; placement?: PlacementTarget; plane: string }>();
  const [editingMember, setEditingMember] = useState<{ groupId: string; path: string[] }>();
  const [memberEditReset, setMemberEditReset] = useState(0);
  const [saved, setSaved] = useState<{ name: string; token: string; mark: string } | null>(null);
  const [assetDraft, setAssetDraft] = useState<{
    component: SavedComponent; rootIds: string[];
    suspended: { project: Project; meshes: Record<string, MeshData>; history: History; otherHistories: Map<string, History>;
      saved: typeof saved; title: string; selection: string[]; recovered: boolean };
  }>();
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [importNotice, setImportNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [intent, setIntent] = useState<"new" | "open" | "dabble" | null>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [viewAppearance, setViewAppearance] = useState<ViewAppearance>("shaded");
  const [cameraView, setCameraView] = useState<CameraView>("iso");
  const [view, setView] = useState<{ view: View; nonce: number } | null>(null);
  const [title, setTitle] = useState(project.title);
  const [edgeIssue, setEdgeIssue] = useState<{ mesh: MeshData; kind: IssueEdge } | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>("create");
  const [useClickPlacement, setUseClickPlacement] = useState(false);
  const [assetPanel, setAssetPanel] = useState(false);
  const [savedComponents, setSavedComponents] = useState<SavedComponent[]>([]);
  const [componentLibraryError, setComponentLibraryError] = useState("");
  useEffect(() => {
    if (!assetPanel) return;
    let current = true;
    void listSavedComponents().then(components => {
      if (current) { setSavedComponents(components); setComponentLibraryError(""); }
    }, error => { if (current) setComponentLibraryError(error instanceof Error ? error.message : "Could not open the local component library."); });
    return () => { current = false; };
  }, [assetPanel]);
  const [shapeSearch, setShapeSearch] = useState("");
  const [shapeCategory, setShapeCategory] = useState<typeof shapeCategories[number]>("Basic shapes");
  const searchTerm = shapeSearch.trim().toLowerCase();
  const shownCategories = shapeCategories.filter(category => more || !technicalCategories.includes(category));
  const visibleShapes = shapePresets.filter(shape => (more || !technicalShapes.includes(shape.name)) && shownCategories.includes(shape.category) && (searchTerm || shape.category === shapeCategory || shapeCategory === "All shapes") &&
    shape.name.toLowerCase().includes(searchTerm));
  const visibleParts = partKinds.filter(kind => shownCategories.some(category => category === partCatalog[kind].category) && (searchTerm || shapeCategory === "All shapes" || partCatalog[kind].category === shapeCategory) &&
    partCatalog[kind].name.toLowerCase().includes(searchTerm));
  const visibleStarters = starterPresets.filter(preset => (searchTerm || shapeCategory === "Starter designs" ||
    shapeCategory === "All shapes") && preset.name.toLowerCase().includes(searchTerm));
  const [designPlacementMode, setDesignPlacementMode] = useState<PlacementMode>("workplane");
  const [placementStep, setPlacementStep] = useState<PlacementStep>(1);
  const [pendingShape, setPendingShape] = useState<ShapePreset>();
  const [facePick, setFacePick] = useState<"workplane" | "face-sketch" | "lay-flat" | "thickness" | "thickness-map" | "mesh-face" | "surface-shell-opening" | "edit-shell-positions" | "mesh-brush" | "describe">();
  const [clearance, setClearance] = useState<{ objects: ObjectNode[]; reading: ClearanceReading }>();
  const [minimumClearance, setMinimumClearance] = useState(0.5);
  const [wallMap, setWallMap] = useState<{ object: ObjectNode; map: WallThicknessMap }>();
  const [minimumWall, setMinimumWall] = useState(2);
  const [thickness, setThickness] = useState<{ object: ObjectNode; reading: WallThickness }>();
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<NoteDraft>();
  const [notePick, setNotePick] = useState<"new" | "move">();
  const [faceWorkplane, setFaceWorkplane] = useState<{ anchor: ObjectNode; plane: FaceWorkplane }>();
  const [transformTool, setTransformTool] = useState<ViewportTool | "pattern-count">();
  const [boxSelect, setBoxSelect] = useState(false);
  const [inspectedId, setInspectedId] = useState<string>();
  const [simplifyDraft, setSimplifyDraft] = useState<SimplifyDraft>();
  const [meshFace, setMeshFace] = useState<{ object: ObjectNode; results: Awaited<ReturnType<typeof pickMeshFace>>[] }>();
  const [surfaceShellPicks, setSurfaceShellPicks] = useState<{ object: ObjectNode; points: (ShellOpeningAnchor & { plane: FaceWorkplanePick["plane"] })[] }>();
  const [shellPlacement, setShellPlacement] = useState<{
    target: ObjectNode; stock: ObjectNode; mesh: MeshData; entries: ShellOpeningEntry[];
    wallMm: number; index: number; action?: "add" | "move";
  }>();
  const [shellEditor, setShellEditor] = useState<{ target: ObjectNode; openings: number[] | SurfaceShellOpenings; wallMm: number; preserveCavities?: boolean; failure?: string }>();
  const [meshPatternEditor, setMeshPatternEditor] = useState<{ target: ObjectNode; settings: MeshPatternSettings; failure?: string }>();
  const [faceBrushMode, setFaceBrushMode] = useState<MeshFaceBrushMode>("select");
  const [faceBrushRadius, setFaceBrushRadius] = useState(5);
  const [sculpt, setSculpt] = useState<{ id: string; brush: SculptBrush }>();
  const [ruler, setRuler] = useState(false);
  const [snapRuler, setSnapRuler] = useState(true);
  const [keepRulerStart, setKeepRulerStart] = useState(false);
  const [rulerReset, setRulerReset] = useState(0);
  const placingShape = workspace === "create" && !busy ? pendingShape : undefined;
  const [printMethod, setPrintMethod] = useState<"filament" | "resin">("filament");
  const resinMode = workspace === "print" && printMethod === "resin";
  const resinSetup = project.resinSetup ?? defaultResinSetup;
  const { format: resinFormat, supports: resinSupports, hollow: hollowDraft, exposure: resinExposure } = resinSetup;
  const resinProfile = resinProfiles[resinFormat];
  const resinPlateKey = `${project.id}/${project.plate.id}`;
  const [placingOn, setPlacingOn] = useState<string>();
  const placingDrain = resinMode && hollowDraft.active && placingOn === resinPlateKey;
  useEffect(() => { if (!placingDrain && placingOn) setPlacingOn(undefined); }, [placingDrain, placingOn]);
  const [resinEngineCheck, setResinEngine] = useState<{ format: ResinFormat; status: EngineStatus }>();
  const resinEngine = resinEngineCheck?.format === resinFormat ? resinEngineCheck.status : undefined;
  const [resinJob, setResinJob] = useState<string | null>(null);
  const [resinResult, setResinResult] = useState<{
    summary: ResinSummary; projectId: string; plateId: string; design: Project["design"]; supports: boolean; draft: HollowDraft; exposure?: ResinExposure;
  } | null>(null);
  const [resinLayer, setResinLayer] = useState(1);
  const currentResin = resinResult?.projectId === project.id && resinResult.plateId === project.plate.id &&
    resinResult.design === history.current && resinResult.summary.format === resinFormat && resinResult.supports === resinSupports && resinResult.exposure === resinExposure && resinResult.draft === hollowDraft ? resinResult.summary : undefined;
  useEffect(() => {
    if (resinResult && !currentResin) {
      setResinResult(null);
      void window.studio.discardResin(resinResult.summary.id).catch(() => undefined);
    }
  }, [currentResin, resinResult]);
  useEffect(() => {
    if (!resinMode) return;
    let active = true;
    setResinEngine(undefined);
    void window.studio.resinEngine(resinFormat).then(status => {
      if (active) setResinEngine({ format: resinFormat, status });
    }, () => { if (active) setResinEngine({ format: resinFormat, status: { ready: false, message: "Could not check PrusaSlicer.", needs: "engine" } }); });
    return () => { active = false; };
  }, [resinMode, resinFormat]);
  const [repair, setRepair] = useState<(ActiveRepair & { original: ObjectNode; object: ObjectNode; asset: ModelAsset }) | null>(null);
  const plate = history.current.plateSizeMm ?? project.plate.sizeMm;
  const [engine, setEngine] = useState<EngineStatus>();
  const [printResult, setPrintResult] = useState<{ summary: SliceSummary; key: string; design: Project["design"] } | null>(null);
  const objectPalette = project.filamentPlan?.colors ?? {};
  const [filamentProfiles, setFilamentProfiles] = useState<ImportedFilament[]>([]);

  useEffect(() => {
    void window.studio.listFilamentProfiles().then(setFilamentProfiles).catch(() => undefined);
  }, []);
  const [sliceJob, setSliceJob] = useState<string | null>(null);
  const cancelledSlice = useRef(false);
  const printSettings = project.printSetup ?? defaultPrintSettings;
  const profileSelection = project.filamentPlan?.profiles[printSettings.material] ?? {};
  const [customEditor, setCustomEditor] = useState(false);
  useEffect(() => { setCustomEditor(false); }, [project.id]);
  const printPrinter = useMemo(() => printPrinterFor(printSettings), [printSettings]);
  const stagePlate = resinMode ? resinProfile.bounds : workspace === "print" && printPrinter ? printPrinter.bounds : plate;
  const vendorOffline = isBambuOfflineModel(printSettings.printer);
  const prusa = isPrusaModel(printSettings.printer) ? printSettings.printer : undefined;
  const prusaRoute = prusa && prusaRoutes[prusa];
  const prusaNames = prusa && prusaFilaments(prusa, printSettings.material, printSettings.secondPrintTool);
  const slicerName = prusa ? "PrusaSlicer" : vendorOffline ? "Bambu Studio" : "OrcaSlicer";
  const roundBed = !resinMode && printPrinter && "diameter" in printPrinter && printPrinter.bounds.every((value, axis) => stagePlate[axis] === value)
    ? printPrinter.diameter : undefined;
  const aceOffline = printSettings.printer === "kobra3";
  const supportsColors = (vendorOffline || aceOffline || (isLocalBambuModel(printSettings.printer) &&
    !extendedBambuModel(printSettings.printer))) && printSettings.material === "pla";
  const solids = useMemo(() => solidObjects(history.current.objects), [history.current.objects]);
  const objectSwatches = solids.map(object => supportsColors ? objectPalette[object.id] ?? 0 : 0);
  const canPaint = printSettings.printer === "p1s" && printSettings.material === "pla";
  const paintSwatches = canPaint ? solids.flatMap(object =>
    Object.values(printSettings.surfacePaint?.[object.id] ?? {})) : [];
  const activeSwatches = [...new Set([...objectSwatches, ...paintSwatches])].sort();
  const multicolor = activeSwatches.length > 1;
  const assignments = objectSwatches.map(swatch => activeSwatches.indexOf(swatch as FilamentChannel) as FilamentChannel);
  const availableProfiles = filamentProfiles.filter(profile => profile.material === printSettings.material);
  const filamentProfileIds = (activeSwatches.length ? activeSwatches : [0 as const]).map(swatch => {
    const key = profileSelection[swatch];
    return printSettings.printer === "p1s" ? key ?? null : null;
  });
  const printKey = JSON.stringify([project.id, project.plate.id, printSettings, objectSwatches, filamentProfileIds]);
  // Undo can branch into a different design with the same numeric revision.
  const readySlice = !customEditor && !sliceJob && printResult?.key === printKey && printResult.design === history.current
    ? printResult.summary : undefined;
  const savedPlan = project.filamentPlan && { ...project.filamentPlan, colors: Object.fromEntries(
    history.current.objects.flatMap(object => objectPalette[object.id] === undefined ? [] : [[object.id, objectPalette[object.id]]]),
  ) };
  const retainedDrains = project.resinSetup?.hollow.drains.filter(hole =>
    history.current.objects.some(object => object.id === hole.objectId));
  const savedResin = project.resinSetup && retainedDrains?.length !== project.resinSetup.hollow.drains.length
    ? { ...project.resinSetup, hollow: { ...project.resinSetup.hollow, drains: retainedDrains ?? [] } } : project.resinSetup;
  useEffect(() => {
    const before = linkBaseline.current;
    linkBaseline.current = { projectId: project.id, plateId: project.plate.id, design: history.current };
    if (!before || before.projectId !== project.id || before.plateId !== project.plate.id || !project.otherPlates?.length) return;
    const changes = linkedComponentChanges(before.design, history.current);
    if (!changes.size) return;
    const synchronize = (design: Design) => synchronizeComponentSources(design, changes);
    for (const [id, plateHistory] of otherHistories.current) {
      otherHistories.current.set(id, mapHistoryDesigns(plateHistory, synchronize));
    }
    setProject(previous => {
      const updated = previous.otherPlates?.map(plate => {
        const design = synchronize(plate.design);
        return design === plate.design ? plate : { ...plate, design };
      });
      return updated?.some((plate, index) => plate !== previous.otherPlates?.[index])
        ? { ...previous, otherPlates: updated } : previous;
    });
  }, [project.id, project.plate.id, project.otherPlates, history.current]);
  const printProject = { ...project, filamentPlan: savedPlan, resinSetup: savedResin, plate: { ...project.plate, sizeMm: plate }, design: history.current };
  const objects = workspace === "create" ? history.current.objects : solids;
  const notes = history.current.notes ?? noNotes;
  const totalObjects = designObjectCount(history.current.objects) + (project.otherPlates ?? []).reduce((sum, item) => sum + designObjectCount(item.design.objects), 0);
  const plates = [project.plate, ...(project.otherPlates ?? []).map(item => item.plate)].sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { numeric: true }));
  const bundleByMember = useMemo(() => {
    const index = new Map<string, DesignBundle>();
    if (workspace === "create") {
      for (const bundle of [...(history.current.bundles ?? [])].sort((a, b) => a.memberIds.length - b.memberIds.length)) {
        for (const id of bundle.memberIds) index.set(id, bundle);
      }
    }
    return index;
  }, [history.current.bundles, workspace]);
  const selection = useMemo(() => {
    const existing = new Set(objects.map(object => object.id));
    return expandBundleSelection(selectedIds.filter(id => existing.has(id)), bundleByMember);
  }, [objects, selectedIds, bundleByMember]);
  const selectedBundles = [...new Set(selection.flatMap(id => bundleByMember.get(id) ?? []))];
  const hasBundleSelection = selectedBundles.length > 0;
  const onlyBundle = selectedBundles.length === 1 && selectedBundles[0].memberIds.length === selection.length;
  const chosen = selection.at(-1) ?? null;
  const selected = objects.find(object => object.id === chosen);
  const groupSelection = useMemo(() => objects.filter(object => selection.includes(object.id)), [objects, selection]);
  const editableDesignSelection = groupSelection.length > 0 && groupSelection.every(object => !object.hidden && !object.locked);
  const selectedAssetPattern = selected && history.current.assetPatterns?.find(pattern => pattern.memberIds.includes(selected.id));
  const handlePattern = selection.length === 1 ? selectedAssetPattern : undefined;
  const patternHandleBlocked = Boolean(handlePattern && objects.some(object =>
    handlePattern.memberIds.includes(object.id) && (object.hidden || object.locked)));
  const transformedAssetPattern = history.current.assetPatterns?.find(pattern => pattern.memberIds[0] === assetPatternTransformId);
  const editedAssetPattern = history.current.assetPatterns?.find(pattern => pattern.memberIds[0] === assetPatternAnchorId);
  const assetPatternAnchor = objects.find(object => object.id === assetPatternAnchorId);
  const maxAssetPatternCount = assetPatternAnchor ? Math.min(maxPatternInstances,
    (editedAssetPattern?.settings.count ?? 1) + Math.floor((maxObjects - totalObjects) / designObjectCount([assetPatternAnchor]))) : 0;
  const countHandleAnchor = handlePattern && objects.find(object => object.id === handlePattern.memberIds[0]);
  const maxCanvasPatternCount = countHandleAnchor && handlePattern ? Math.min(maxPatternInstances,
    handlePattern.settings.count + Math.floor((maxObjects - totalObjects) / designObjectCount([countHandleAnchor]))) : 0;
  const duplicateStep = selected && history.duplicate?.copyId === selected.id ? history.duplicate : undefined;
  const canEditSelection = workspace === "create" && !editingMember;
  const solidSelection = groupSelection.filter(object => object.role !== "hole");
  const movableCount = useMemo(() => workspace === "create" ?
    packingUnits(objects, history.current.bundles ?? []).moving.flat().length : 0,
  [workspace, objects, history.current.bundles]);
  const selectedPackingCount = packing ? packingUnits(objects, history.current.bundles ?? [], [...selection]).moving.flat().length : 0;
  const canMeasureClearance = canEditSelection && groupSelection.length === 2 &&
    groupSelection.every(object => !object.hidden && object.role !== "hole");
  const activeClearance = canMeasureClearance && clearance && clearance.objects.every((object, index) =>
    groupSelection[index] === object) ? clearance : undefined;
  useEffect(() => {
    if (clearance && !activeClearance) setClearance(undefined);
  }, [clearance, activeClearance]);
  const canToggleTransparency = canEditSelection && editableDesignSelection && solidSelection.length > 0;
  const selectionIsTransparent = solidSelection.every(object => object.opacityPercent !== undefined);
  const canPaste = Boolean(canEditSelection && designClipboard &&
    totalObjects + designObjectCount(designClipboard.objects) <= maxObjects);
  const canSculpt = Boolean(canEditSelection && editableDesignSelection && selection.length === 1 &&
    selected && !selected.group && selected.role !== "hole");
  const activeSculpt = canSculpt && sculpt?.id === selected?.id ? sculpt : undefined;
  useEffect(() => {
    if (sculpt && !activeSculpt) setSculpt(undefined);
  }, [sculpt, activeSculpt]);
  const inspecting = workspace === "create" && !selected?.hidden && selection.length === 1 && chosen === inspectedId;
  const visibleObjects = useMemo(() => workspace === "create" ? visibleDesignObjects(objects) : objects, [objects, workspace]);
  const designSelection = workspace === "create" && !busy ? selection : undefined;
  const activeFaceWorkplane = faceWorkplane && visibleObjects.includes(faceWorkplane.anchor) ? faceWorkplane : undefined;
  const pickingWorkplane = Boolean(designSelection && facePick === "workplane");
  const pickingDescribedFace = workspace === "create" && facePick === "describe";
  const pickingSketchFace = Boolean(designSelection && facePick === "face-sketch");
  const pickingFlatFace = Boolean(designSelection?.length === 1 && editableDesignSelection && facePick === "lay-flat");
  const activeWallMap = facePick === "thickness-map" && workspace === "create" && selection.length === 1 &&
    !selected?.hidden && wallMap?.object === selected ? wallMap?.map : undefined;
  const probingThickness = Boolean(activeWallMap) ||
    (facePick === "thickness" && workspace === "create" && selection.length === 1 && !selected?.hidden);
  useEffect(() => {
    if (wallMap && !activeWallMap) {
      setWallMap(undefined);
      if (facePick === "thickness-map") setFacePick(undefined);
    }
  }, [wallMap, activeWallMap, facePick]);
  const selectedMesh = selected?.source.kind === "mesh" ? meshes[selected.source.assetPath] : undefined;
  const canBrushFaces = canSculpt && !!selectedMesh && selected?.source.kind === "mesh" &&
    selectedMesh.positions.length / 9 <= shellTriangleLimit;
  const brushingFaces = canBrushFaces && facePick === "mesh-brush";
  const brushedFaces = selected && meshFaceIndices(selected);
  const choosingMeshFace = canSculpt && facePick === "mesh-face";
  const activeMeshFace = choosingMeshFace && meshFace?.object === selected ? meshFace : undefined;
  const shellRecipe = selected?.source.kind === "mesh" ? selected.source.meshShell : undefined;
  const savedSurfaceShell = shellRecipe?.individual ?? shellRecipe?.surface ?? shellRecipe?.round;
  const activeShellPlacement = canSculpt && facePick === "edit-shell-positions" && shellPlacement?.target === selected
    ? shellPlacement : undefined;
  useEffect(() => {
    if (shellPlacement && !activeShellPlacement) setShellPlacement(undefined);
  }, [shellPlacement, activeShellPlacement]);
  const shellPlacementMarkers = useMemo(() => activeShellPlacement?.entries.flatMap(({ anchor }, index) => {
    const marker = shellOpeningMarker(activeShellPlacement.stock, activeShellPlacement.mesh, anchor, activeShellPlacement.index === index);
    return marker ? [marker] : [];
  }), [activeShellPlacement]);
  const meshFaceHighlight = useMemo(() => {
    if (!activeMeshFace?.results.length) return undefined;
    const positions = new Float32Array(activeMeshFace.results.reduce((size, face) => size + face.positions.length, 0));
    let offset = 0;
    for (const face of activeMeshFace.results) {
      positions.set(face.positions, offset);
      offset += face.positions.length;
    }
    return positions;
  }, [activeMeshFace]);
  const choosingSurfaceShellOpening = canSculpt && facePick === "surface-shell-opening";
  const surfaceShellPoints = choosingSurfaceShellOpening && surfaceShellPicks?.object === selected ? surfaceShellPicks?.points : undefined;
  const surfaceShellMarkers = useMemo(() => surfaceShellPoints?.map(({ plane }) => ({
    point: plane.origin, inward: new Vector3(...plane.outward).negate().toArray(), diameterMm: 2,
  })), [surfaceShellPoints]);
  const brushHighlight = useMemo(() => workspace === "create" && selected && selectedMesh && brushedFaces?.length &&
      !choosingMeshFace && !choosingSurfaceShellOpening && !activeShellPlacement && !activeSculpt && !inspecting
    ? meshFaceSelectionHighlight(selected, selectedMesh, brushedFaces) : undefined,
  [workspace, selected, selectedMesh, brushedFaces, choosingMeshFace, choosingSurfaceShellOpening, activeShellPlacement, activeSculpt, inspecting]);
  const pickingFace = pickingWorkplane || pickingDescribedFace || pickingSketchFace || pickingFlatFace || Boolean(designSelection && (probingThickness || choosingMeshFace || choosingSurfaceShellOpening || activeShellPlacement));
  const pickingNote = designSelection ? notePick : undefined;
  const canUseRuler = !brushingFaces && !activeSculpt && !inspecting && designSelection !== undefined && !pendingShape && !pickingFace && !pickingNote;
  const activeRuler = useMemo(() => canUseRuler && ruler
    ? { snap: snapRuler, keepStart: keepRulerStart, reset: rulerReset } : undefined,
  [canUseRuler, ruler, snapRuler, keepRulerStart, rulerReset]);
  const activeViewportTool = !brushingFaces && !activeSculpt && !inspecting && designSelection && editableDesignSelection && !pendingShape && !boxSelect && !activeRuler && !pickingFace && !pickingNote &&
    (!patternHandleBlocked || transformTool === "scale") &&
    ((transformTool !== "pattern-size" && transformTool !== "pattern-count") || handlePattern) &&
    (transformTool !== "pattern-sweep" || handlePattern?.settings.kind === "circular") ? transformTool : undefined;
  const activeTransform = activeViewportTool === "pattern-count" ? undefined : activeViewportTool;
  const activeBoxSelect = Boolean(!brushingFaces && !activeSculpt && !inspecting && designSelection && !pendingShape && boxSelect && !activeRuler && !pickingFace && !pickingNote);
  const thicknessReading = probingThickness && thickness?.object === selected ? thickness?.reading : undefined;
  useEffect(() => {
    if (thickness && !thicknessReading) setThickness(undefined);
  }, [thickness, thicknessReading]);
  const canBundle = canEditSelection && editableDesignSelection && !hasBundleSelection &&
    selection.length >= 2 && selection.length <= maxGroupMembers;
  const canUnbundle = canEditSelection && hasBundleSelection && selectedBundles.every(bundle =>
    bundle.memberIds.every(id => !objects.find(object => object.id === id)?.locked));
  const canAlign = editableDesignSelection && !hasBundleSelection && selection.length > 1;
  const canGroup = !hasBundleSelection && editableDesignSelection && groupSelection.length >= 2 && groupSelection.length <= maxGroupMembers &&
    groupSelection.every(object => groupDepth(object) < maxGroupDepth) && groupSelection.some(object => object.role !== "hole");
  const twoSelectedSolids = !hasBundleSelection && editableDesignSelection && groupSelection.length === 2 &&
    groupSelection.every(object => object.role !== "hole");
  const canIntersect = twoSelectedSolids && canGroup;
  const selectionKey = selection.join("/");
  const aligningSelection = canAlign && alignmentSelection === selectionKey;
  const memberPath = useMemo(() => selected && workspace === "create" && editableDesignSelection && selection.length === 1 &&
    selected.id === editingMember?.groupId ? resolveGroupPath(selected, editingMember.path) : [],
  [selected, workspace, editableDesignSelection, selection.length, editingMember]);
  const placedMemberPath = useMemo(() => groupPathOnPlate(memberPath), [memberPath]);
  const member = memberPath.length > 1 ? memberPath.at(-1) : undefined;
  const editMember = member ? placedMemberPath.at(-1) : undefined;
  const memberParent = memberPath.at(-2);
  const browsedGroup = (member?.group ? member : memberParent) ?? selected;
  const browsedPath = member ? memberPath.slice(1, member.group ? undefined : -1) : [];
  const svgSelection = editMember ? [editMember] : groupSelection;
  const canExportSvg = svgSelection.length > 0 && svgSelection.length <= 64 &&
    svgSelection.every(object => object.source.kind === "extrusion" && !object.hidden);
  const memberOverlay = editMember && { ...editMember, id: `member/${editMember.id}` };
  useEffect(() => {
    if (faceWorkplane && !activeFaceWorkplane) setFaceWorkplane(undefined);
  }, [faceWorkplane, activeFaceWorkplane]);
  useEffect(() => {
    if (selection.length !== selectedIds.length) setSelectedIds(selection);
  }, [selection, selectedIds.length]);
  const activeRepair = workspace === "prepare" && !selected?.locked && repair?.original === selected ? repair : null;
  const activeSimplify = workspace === "create" && editableDesignSelection && selection.length === 1 && simplifyDraft?.original === selected
    ? simplifyDraft : undefined;
  useEffect(() => {
    if (simplifyDraft && !activeSimplify) setSimplifyDraft(undefined);
  }, [simplifyDraft, activeSimplify]);
  const inspection = useDesignInspection(inspecting ? selected : undefined, inspecting ? selectedMesh : undefined);
  useEffect(() => {
    if (inspectedId && (!inspecting || selected?.role === "hole")) setInspectedId(undefined);
  }, [inspectedId, inspecting, selected?.role]);
  const surface = useSurfaceReport(workspace === "prepare" ? selectedMesh : undefined);
  const [supportAngle, setSupportAngle] = useState(45);
  const [supportScan, setSupportScan] = useState<{ object: ObjectNode; angle: number; report: Awaited<ReturnType<typeof checkOverhang>> }>();
  const [booleanTool, setBooleanTool] = useState("");
  const supportReport = supportScan?.object === selected && supportScan?.angle === supportAngle ? supportScan.report : undefined;
  const selectedIssue = edgeIssue && edgeIssue.mesh === selectedMesh ? edgeIssue.kind : null;
  const issuePoints = workspace === "prepare" && !activeRepair?.showAfter
    ? (selectedIssue ? surface?.inspection?.issueEdges[selectedIssue] : supportReport?.outlines) : undefined;
  const { fits, scanning, error: fitError, retry } = usePlateReport(workspace === "prepare" || (workspace === "print" && (resinMode || !!printPrinter)), solids, stagePlate, meshes, roundBed);
  const warningIds = useMemo(() => new Set(fits.filter(report => report.outside.some(Boolean) || report.floatingMm)
    .map(report => report.id)), [fits]);
  const activePlacementMode = visibleObjects.length ? designPlacementMode : "workplane";
  const comparison = activeRepair ?? activeSimplify?.preview;
  const aiActive = aiOpen && workspace === "create" && !assetDraft;
  const ai = useAiStudio(aiActive, project.plate.id, plate);
  const aiShown = ai.shown;
  const aiMeshes = useMemo(() => aiShown ? { ...meshes, ...aiShown.meshes } : meshes, [aiShown, meshes]);
  // A draft is shown by itself so models already on the plate do not cover it.
  const aiObjects = useMemo(() => aiShown?.objects ?? [], [aiShown]);
  const aiFramed = useRef<unknown>(undefined);
  useEffect(() => {
    const key = aiShown && ai.versions[ai.index]?.label;
    if (aiFramed.current === key) return;
    aiFramed.current = key;
    requestView("fit");
  }, [aiShown, ai.versions, ai.index]);
  useDesignTime(project.id, workspace === "create" && !assetDraft);
  const stageObjects = aiShown ? aiObjects : activeShellPlacement ? visibleObjects.map(object => object === activeShellPlacement.target ? activeShellPlacement.stock : object)
    : comparison?.showAfter ? visibleObjects.map(object => object === selected ? comparison.object : object)
    : memberOverlay ? [...visibleObjects, memberOverlay] : visibleObjects;
  const stageMeshes = aiShown ? aiMeshes : activeShellPlacement?.stock.source.kind === "mesh"
    ? { ...meshes, [activeShellPlacement.stock.source.assetPath]: activeShellPlacement.mesh }
    : comparison?.showAfter ? { ...meshes, [comparison.asset.path]: comparison.result.mesh } : meshes;
  const draftTitle = title.trim() || "Untitled project";
  const costingLink = useMemo(() => ({ costing: project.costing,
    change: (costing: Project["costing"]) => setProject(previous => ({ ...previous, costing })) }), [project.costing]);
  const mark = projectMark({ ...printProject, title: draftTitle });
  const fitIssue = !!printPrinter && !!objects.length && (warningIds.size > 0 || !!fitError);
  const checkIssue = printProblem();
  const resinDrains = useMemo(() => resolveResinDrains(hollowDraft, objects), [hollowDraft, objects]);
  const hollowIssue = hollowDraft.active && (resinDrains.length !== hollowDraft.drains.length
    ? "A model with a drain hole changed. Remove and place that hole again."
    : resinDrains.some(hole => hole.depthMm < hollowDraft.wallMm + 0.25)
      ? "Increase the drain depth so each hole extends past the wall."
      : undefined);
  const resinIssue = !objects.length ? "Add or import a model in Design first."
    : objects.length > maxPrintObjects ? `Slice up to ${maxPrintObjects} objects on one plate.`
    : fitError || (warningIds.size ? "Move or resize the flagged models in Print Studio." : undefined) ||
      (placingDrain ? "Click a surface to place the hole, or cancel placement." : hollowIssue || undefined);
  const checkingResinFit = scanning || (!!objects.length && !fitError && fits.length !== objects.length);
  const checkingPrintFit = scanning || (!!printPrinter && !!objects.length && !fitError && fits.length !== objects.length);
  const dirty = recovered || (saved ? mark !== saved.mark : history.current.revision !== 0 || draftTitle !== "Untitled project" || !!project.printSetup || !!savedResin || !!savedPlan || !!project.costing?.rates || !!project.costing?.job || !!project.otherPlates?.length);
  useEffect(() => { window.studio?.setDirty(dirty); }, [dirty]);
  function projectFile(): Project {
    const refs = new Set([printProject, ...(printProject.otherPlates ?? [])].flatMap(item => item.design.objects.flatMap(objectAssetPaths)));
    // Design time is counted on this computer and joins the project each time it is saved.
    const designSeconds = Number(readProjectNote("design-seconds", project.id)) || project.costing?.designSeconds;
    const costing = { ...project.costing, ...(designSeconds ? { designSeconds } : {}) };
    return { ...printProject, costing: Object.keys(costing).length ? costing : undefined, title: draftTitle, assets: project.assets.filter(asset => refs.has(asset.path)) };
  }
  // While an asset source is open, the suspended project already has its copy.
  useAutosave(recovery.ready && !assetDraft, dirty, mark, () => ({ project: projectFile(), fileName: saved?.name }), setImportNotice);
  useEffect(() => {
    let current = true;
    void window.studio.pendingRecovery().then(info => { if (current) setRecovery(info ? { ready: false, info } : { ready: true }); },
      () => { if (current) setRecovery({ ready: true }); });
    return () => { current = false; };
  }, []);
  function restoreWork() {
    void perform("Restoring your work…", async () => {
      try {
        const restored = await window.studio.restoreRecovery();
        const data = await loadDesignMeshes([restored, ...(restored.otherPlates ?? [])].flatMap(item => item.design.objects), restored.assets);
        replace(restored, data);
        setRecovered(true);
        setStatus("Restored your work. Save it to keep it.");
      } finally { setRecovery({ ready: true }); }
    });
  }
  function discardWork() {
    void perform("Deleting the automatic copy…", async () => { await window.studio.clearRecovery(); setRecovery({ ready: true }); });
  }
  useEffect(() => { if (intent) confirm.current?.showModal(); else confirm.current?.close(); }, [intent]);

  useEffect(() => {
    if (workspace !== "print" || resinMode) return;
    let active = true;
    setEngine(undefined);
    void window.studio.printEngine(printSettings.printer).then(result => {
      if (active) setEngine(result);
    }, () => {
      if (active) setEngine({ ready: false, message: "Could not check the local slicer.", needs: "engine" });
    });
    return () => { active = false; };
  }, [workspace, resinMode, printSettings.printer]);

  useEffect(() => {
    if (workspace !== "print" || resinMode || !engine?.updating) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    function scheduleCheck() {
      timer = setTimeout(async () => {
        try {
          const result = await window.studio.printEngine(printSettings.printer);
          if (!active) return;
          if (result.updating) scheduleCheck();
          else setEngine(result);
        } catch {
          if (active) setEngine({ ready: false, message: "Could not check the local slicer.", needs: "engine" });
        }
      }, 2500);
    }
    scheduleCheck();
    return () => { active = false; clearTimeout(timer); };
  }, [workspace, resinMode, printSettings.printer, engine?.updating]);

  function printProblem() {
    if (!objects.length) return "Add or import a model in Design first.";
    if (!printPrinter) return "Choose the printer and material you’ll use.";
    if (prusaRoute && objects.some(object => (printSettings.prusaAssignments?.[object.id] ?? 0) >= prusaRoute.channels)) {
      return "Choose a supported Prusa slot or tool for each model.";
    }
    if (vendorOffline && activeSwatches.length > 2) return "Assign the objects to at most two PLA colors before slicing.";
    if (objects.length > maxPrintObjects) return `This release slices up to ${maxPrintObjects} objects on one plate.`;
    if (filamentProfileIds.some(id => id !== null && !availableProfiles.some(profile => profile.id === id))) {
      return "Import the missing filament profile or select another profile before slicing.";
    }
    if (fitError) return fitError;
    if (warningIds.size) return "Move or resize the flagged objects before slicing with this printer.";
    try {
      resolveSettings(printSettings);
      if (printSettings.core?.adaptive && (objects.length !== 1 ||
          objects.some(object => printSettings.objectTuning?.[object.id]?.band))) {
        return "Use adaptive layers with one object and without a height-range modifier.";
      }
      if (printSettings.printer === "custom") checkCustomMaterial(printSettings.customPrinter!, printSettings.material);
    } catch (error) { return (error as Error).message; }
    return undefined;
  }
  function requestView(next: View) { setView(previous => ({ view: next, nonce: (previous?.nonce ?? 0) + 1 })); }
  function applySelection(ids: string[], mode: "replace" | "toggle" | "add") {
    if (busyRef.current || ids.some(id => id === memberOverlay?.id)) return;
    setEditingMember(undefined);
    const next = updateSelection(selection, expandBundleSelection(ids, bundleByMember), mode);
    if (facePick && facePick !== "workplane") setFacePick(undefined);
    setSelectedIds(next);
    setRepair(null);
    if (workspace === "create") setStatus(next.length ? `${next.length} selected` : "Selection cleared");
  }
  function selectObject(id: string | null, shift = false) {
    if (workspace === "create") {
      applySelection(id ? [id] : [], shift ? "toggle" : "replace");
    } else if (!busyRef.current) {
      if (id !== chosen) setRepair(null);
      setChosen(id);
    }
  }
  function edit(next: Edit) {
    if (busyRef.current) return;
    setRepair(null);
    setHistory(previous => commit(previous, next));
  }
  function switchPlate(id: string, snapshot = printProject) {
    if (busyRef.current || id === project.plate.id) return;
    const target = activatePlate(snapshot, id);
    setEdgeEditor(undefined);
    setLoftEditor(undefined);
    setSweepEditor(undefined);
    setSketchEditor(undefined);
    setFaceSketch(undefined);
    setEditingMember(undefined);
    cancelNote();
    setRuler(false);
    setFacePick(undefined);
    setFaceWorkplane(undefined);
    setPendingShape(undefined);
    if (printResult) void window.studio.discardSlice(printResult.summary.id).catch(() => undefined);
    otherHistories.current.set(project.plate.id, history);
    setProject(target);
    setHistory(otherHistories.current.get(id) ?? initialHistory(target.design));
    otherHistories.current.delete(id);
    setChosen(null);
    setSupportScan(undefined);
    setEdgeIssue(null);
    setBooleanTool("");
    setRepair(null);
    setCustomEditor(false);
    setPrintResult(null);
    setError("");
    setStatus(target.plate.title);
    requestView("fit");
  }
  function addPlate() {
    if (assetDraft || busyRef.current || plates.length >= maxPlates) return;
    const id = crypto.randomUUID();
    switchPlate(id, { ...printProject, otherPlates: [...(printProject.otherPlates ?? []), {
      plate: { id, title: `Plate ${plates.length + 1}`, sizeMm: [...plate] },
      design: { revision: 0, objects: [] },
    }] });
  }

  function addCalibration(template: CalibrationTemplate) {
    if (busyRef.current || !printPrinter || plates.length >= maxPlates || totalObjects >= maxObjects) return;
    const id = crypto.randomUUID();
    const calibration = makeCalibrationPlate(printProject, template, printSettings, id, crypto.randomUUID(), printPrinter.bounds);
    const profiles = savedPlan?.profiles;
    const next = { ...calibration, ...(profiles?.[printSettings.material]?.[0] ? { filamentPlan: { colors: {}, profiles } } : {}) };
    switchPlate(id, { ...printProject, otherPlates: [...(printProject.otherPlates ?? []), next] });
  }

  function add(shape: ShapePreset, placement?: PlacementTarget) {
    if (busyRef.current || totalObjects >= maxObjects) return;
    setSimplifyDraft(undefined);
    setInspectedId(undefined);
    cancelNotePlacement();
    setRuler(false);
    setFacePick(undefined);
    if (useClickPlacement && !placement) {
      setPendingShape(shape);
      setError("");
      return;
    }
    const primitive = createShapePreset(shape, printProject, crypto.randomUUID());
    const object = placement ? placeDesignObject(primitive, placement) : primitive;
    edit({ op: "insert", object });
    setChosen(object.id);
    if (shape === practiceBox) setModelLesson(lesson => lesson?.step === "add" &&
      lesson.projectId === project.id && lesson.plateId === project.plate.id
      ? { ...lesson, step: "resize", boxId: object.id } : lesson);
    if (!placement && !objects.length) requestView("fit");
    setStatus(`Added ${object.name}`);
  }
  function beginPart(part: Part, target?: ObjectNode, member = false) {
    if (busyRef.current || (!target && totalObjects + (part.kind === "hingeLeafA" ? 3 : 1) > maxObjects)) return;
    cancelNotePlacement();
    setPendingShape(undefined);
    setFacePick(undefined);
    setRuler(false);
    setPartEditor({ part, target, member });
  }
  function editPart(object: ObjectNode, member = false) {
    if (object.source.kind === "part") beginPart(object.source.part, object, member);
  }
  function beginMatchingLid(body: ObjectNode) {
    if (body.source.kind !== "part" || body.source.part.kind !== "enclosure" || totalObjects >= maxObjects) return;
    const { width, length, wall, height, floor } = body.source.part.values;
    const part = defaultPart("lid");
    const lip = Math.min(part.values.lip, height - floor);
    const clearance = Math.min(part.values.clearance, (Math.min(width, length) - 2 * wall - 2) / 4);
    setPartEditor({ part: { ...part, values: { ...part.values, width, length, wall, lip, clearance } }, placeBeside: body });
  }
  function beginMatchingNut(bolt: ObjectNode) {
    if (bolt.source.kind !== "part" || bolt.source.part.kind !== "bolt" || busyRef.current || totalObjects >= maxObjects) return;
    setPartEditor({ part: matchingNut(bolt.source.part.values), placeBeside: bolt });
  }
  function finishPart(part: Part) {
    if (!partEditor || busyRef.current || !isPart(part)) return;
    const { target, member, placeBeside } = partEditor;
    setPartEditor(undefined);
    setError("");
    if (target) {
      if (JSON.stringify(part) === JSON.stringify(partEditor.part)) return;
      const oldHeight = localDimensions(target)[2];
      const height = partDimensions(part)[2];
      const shift = new Vector3(0, 0, (height - oldHeight) * target.transform.scale[2] / 2)
        .applyQuaternion(new Quaternion(...target.transform.rotation));
      const translationMm = shift.add(new Vector3(...target.transform.translationMm)).toArray();
      try { requirePlacement(translationMm); } catch (error) {
        setError(error instanceof Error ? error.message : "The part could not be moved.");
        return;
      }
      const object: ObjectNode = { ...target, source: { kind: "part", part },
        transform: { ...target.transform, translationMm } };
      if (member) updateGroupMember(object);
      else {
        edit({ op: "update", object });
        setStatus(`Updated ${object.name}`);
      }
      return;
    }
    if (part.kind === "hingeLeafA") {
      if (totalObjects + 3 > maxObjects) return;
      const hinge = createHingeSet(part, printProject, () => crypto.randomUUID());
      edit({ op: "insert-many", objects: hinge });
      setSelectedIds(hinge.map(piece => piece.id));
      requestView("fit");
      setStatus("Added two hinge leaves and a pin.");
      return;
    }
    if (totalObjects >= maxObjects) return;
    const name = partCatalog[part.kind].name;
    const scale = placeBeside?.transform.scale ?? [1, 1, 1] as Vec3;
    const width = partDimensions(part)[0] * scale[0];
    const offset = placeBeside ? Math.min((width + localDimensions(placeBeside)[0] * scale[0]) / 2 + 5, plate[0] / 2 - width / 2) : 0;
    const x = placeBeside ? Math.max(width / 2, Math.min(plate[0] - width / 2, placeBeside.transform.translationMm[0] +
      (placeBeside.transform.translationMm[0] > plate[0] / 2 ? -offset : offset))) : plate[0] / 2;
    const object = placeDesignObject({
      id: crypto.randomUUID(), name, plateId: project.plate.id, source: { kind: "part", part },
      ...(part.kind === "countersink" || part.kind === "counterbore" ? { role: "hole" as const } : {}),
      transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale,
        ...(part.kind === "nut" && placeBeside?.transform.mirroredX ? { mirroredX: true as const } : {}) },
    }, { kind: "workplane", point: [x, plate[1] / 2, 0] });
    edit({ op: "insert", object });
    setEditingMember(undefined);
    setChosen(object.id);
    requestView("fit");
    setStatus(`Added ${name}`);
  }
  function beginEdgeTreatment(target: ObjectNode, member = false) {
    if (busyRef.current) return;
    const object = edgeEditableObject(target, maxTranslationMm);
    if (!object) return;
    setEdgeEditor({ object, member });
  }
  function finishEdgeTreatment(source: EdgePrimitive) {
    if (!edgeEditor || busyRef.current) return;
    const { object, member } = edgeEditor;
    setEdgeEditor(undefined);
    if (JSON.stringify(source) === JSON.stringify(object.source)) return;
    const updated = { ...object, source };
    if (member) updateGroupMember(updated);
    else {
      edit({ op: "update", object: updated });
      setStatus(source.edgeTreatment ? "Applied edge treatment" : "Removed edge treatment");
    }
  }
  function beginLoft(target?: ObjectNode, member = false) {
    if (busyRef.current || (!target && totalObjects >= maxObjects)) return;
    if (target?.source.kind === "loft") {
      setLoftEditor({ loft: target.source.loft, target, member });
      return;
    }
    cancelNotePlacement();
    setRuler(false);
    setPendingShape(undefined);
    setFacePick(undefined);
    const frame = activeFaceWorkplane?.plane;
    const placement: PlacementTarget = frame
      ? { kind: "face-workplane", point: frame.origin, outward: frame.outward, rotation: frame.rotation }
      : { kind: "workplane", point: [plate[0] / 2, plate[1] / 2, 0] };
    setLoftEditor({ loft: defaultLoft(), placement });
  }
  function finishLoft(loft: Loft) {
    if (!loftEditor || busyRef.current) return;
    const { target, member, placement } = loftEditor;
    setLoftEditor(undefined);
    setError("");
    try {
      if (target) {
        if (JSON.stringify(loft) === JSON.stringify(loftEditor.loft)) return;
        const object = changeLoftSections(target, loft);
        if (member) updateGroupMember(object);
        else {
          edit({ op: "update", object });
          setStatus(`Updated ${object.name}`);
        }
      } else if (placement && totalObjects < maxObjects) {
        const object = placeDesignObject({
          id: crypto.randomUUID(), name: "Loft", plateId: project.plate.id,
          source: { kind: "loft", loft },
          transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        }, placement);
        edit({ op: "insert", object });
        setEditingMember(undefined);
        setChosen(object.id);
        requestView("fit");
        setStatus("Created the loft. Use Properties to edit its sections.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "The loft could not be applied.");
    }
  }
  function beginSweep(target?: ObjectNode, member = false) {
    if (busyRef.current || (!target && totalObjects >= maxObjects)) return;
    if (target?.source.kind === "sweep") {
      setSweepEditor({ sweep: target.source.sweep, target, member });
      return;
    }
    cancelNotePlacement();
    setRuler(false);
    setPendingShape(undefined);
    setFacePick(undefined);
    const frame = activeFaceWorkplane?.plane;
    const placement: PlacementTarget = frame
      ? { kind: "face-workplane", point: frame.origin, outward: frame.outward, rotation: frame.rotation }
      : { kind: "workplane", point: [plate[0] / 2, plate[1] / 2, 0] };
    setSweepEditor({ sweep: defaultSweep(), placement });
  }
  function finishSweep(sweep: Sweep) {
    if (!sweepEditor || busyRef.current) return;
    const { target, member, placement } = sweepEditor;
    setSweepEditor(undefined);
    setError("");
    try {
      if (target) {
        if (JSON.stringify(sweep) === JSON.stringify(sweepEditor.sweep)) return;
        const object = changeSweptProfile(target, sweep);
        if (member) updateGroupMember(object);
        else {
          edit({ op: "update", object });
          setStatus(`Updated ${object.name}`);
        }
      } else if (placement && totalObjects < maxObjects) {
        const object = placeDesignObject({
          id: crypto.randomUUID(), name: "Swept profile", plateId: project.plate.id,
          source: { kind: "sweep", sweep },
          transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        }, placement);
        edit({ op: "insert", object });
        setEditingMember(undefined);
        setChosen(object.id);
        requestView("fit");
        setStatus("Swept the profile. Use Properties to edit it again.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "The swept profile could not be applied.");
    }
  }
  function beginRevolve(target?: ObjectNode, member = false) {
    if (busyRef.current || (!target && totalObjects >= maxObjects)) return;
    if (target?.source.kind === "revolve") {
      setRevolveEditor({ revolve: target.source.revolve, target, member });
      return;
    }
    cancelNotePlacement();
    setRuler(false);
    setPendingShape(undefined);
    setFacePick(undefined);
    const frame = activeFaceWorkplane?.plane;
    const placement: PlacementTarget = frame
      ? { kind: "face-workplane", point: frame.origin, outward: frame.outward, rotation: frame.rotation }
      : { kind: "workplane", point: [plate[0] / 2, plate[1] / 2, 0] };
    setRevolveEditor({ revolve: defaultRevolve(), placement });
  }
  function finishRevolve(revolve: Revolve) {
    if (!revolveEditor || busyRef.current) return;
    const { target, member, placement } = revolveEditor;
    setRevolveEditor(undefined);
    setError("");
    try {
      if (target) {
        if (JSON.stringify(revolve) === JSON.stringify(revolveEditor.revolve)) return;
        const object = changeRevolvedProfile(target, revolve);
        if (member) updateGroupMember(object);
        else {
          edit({ op: "update", object });
          setStatus(`Updated ${object.name}`);
        }
      } else if (placement && totalObjects < maxObjects) {
        const object = placeDesignObject({
          id: crypto.randomUUID(), name: "Revolved profile", plateId: project.plate.id,
          source: { kind: "revolve", revolve },
          transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        }, placement);
        edit({ op: "insert", object });
        setEditingMember(undefined);
        setChosen(object.id);
        requestView("fit");
        setStatus("Revolved the profile. Use Properties to edit it again.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "The revolved profile could not be applied.");
    }
  }
  function beginSketch(target?: ObjectNode, member = false, freehand = false) {
    if (busyRef.current) return;
    if (target?.source.kind === "extrusion") {
      setSketchEditor({ sketch: target.source.sketch, target, member, plane: "Part workplane" });
      return;
    }
    if (totalObjects >= maxObjects) return;
    cancelNotePlacement();
    setRuler(false);
    setPendingShape(undefined);
    setFacePick(undefined);
    const frame = activeFaceWorkplane?.plane;
    const placement: PlacementTarget = frame
      ? { kind: "face-workplane", point: frame.origin, outward: frame.outward, rotation: frame.rotation }
      : { kind: "workplane", point: [plate[0] / 2, plate[1] / 2, 0] };
    const sketch = defaultSketch();
    if (freehand) sketch.outline = { kind: "freehand", points: [] };
    setSketchEditor({ sketch, placement, plane: frame ? "Face workplane" : "Build plate workplane" });
  }
  function stockWithGuides(target: ObjectNode, plane: FaceWorkplane, added: FaceGuide[]) {
    if (!added.length) return target;
    if ((target.layoutGuides?.length ?? 0) + added.length > maxLayoutGuides) throw new Error("This object has reached its guide limit.");
    return { ...target, layoutGuides: [...(target.layoutGuides ?? []), ...added.map(guide => guideInObject(target, plane, guide))] };
  }

  function saveFaceGuides(added: FaceGuide[], clear = false) {
    if (!faceSketch || busyRef.current || !objects.includes(faceSketch.target)) return;
    const { layoutGuides: _, ...plain } = faceSketch.target;
    const updated = clear ? plain : stockWithGuides(faceSketch.target, faceSketch.plane, added);
    if (updated === faceSketch.target) return;
    edit({ op: "update", object: updated });
    setFaceSketch({ ...faceSketch, target: updated });
    setStatus(clear ? "Cleared the object’s layout guides." : "Saved layout guides on the object.");
  }

  function resolvedGroup(target: ObjectNode, members: ObjectNode[], result: Awaited<ReturnType<typeof buildGroup>>, assetPath: string): ObjectNode {
    const { faceSelection: _, linkedPattern: _pattern, ...rest } = target;
    const group: ObjectNode = { ...rest, source: { kind: "mesh", assetPath, dimensionsMm: result.mesh.dimensionsMm },
      transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      group: { members, centerMm: result.centerMm } };
    return { ...group, layoutGuides: rebaseGuides(target, group) };
  }

  function finishFaceSketch({ profile, anchor, size, depth, operation, offset, rim, addedGuides }: FaceSketchTool) {
    if (!faceSketch || busyRef.current || !objects.includes(faceSketch.target)) return;
    const { target, plane } = faceSketch;
    const separate = operation === "profile" || operation === "hole";
    const inward = operation === "push" || operation === "through" || operation === "hole";
    if (totalObjects + (separate ? 1 : 2) > maxObjects) { setError("This project has reached its object limit."); return; }
    if (!separate && (target.locked || target.linkedPattern)) { setError("Choose an unlocked solid outside a linked pattern."); return; }
    void perform("Building the face feature…", async () => {
      const stock = stockWithGuides(target, plane, addedGuides);
      const placed = faceSketchPlacement(plane, anchor, inward);
      const sourceMesh = target.source.kind === "mesh" ? meshes[target.source.assetPath] : undefined;
      const sample = separate ? undefined : await probeWallThickness(target, placed.point, plane.outward, sourceMesh);
      const distance = operation === "through" && sample ? sample.distanceMm : depth;
      const sketch: Sketch = { ...faceSketchProfile(profile, size, distance, offset, rim), centered: true };
      const tool = setHole(placeDesignObject({
        id: crypto.randomUUID(), name: operation === "through" ? "Through cut" : inward ? "Pushed profile" : "Pulled profile",
        plateId: project.plate.id, source: { kind: "extrusion", sketch },
        transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      }, placed), inward);
      if (separate) {
        const insert: Edit = { op: "insert", object: tool };
        setHistory(previous => {
          const next = commit(previous, insert);
          return stock === target ? next : { ...next, current: applyEdit(next.current, { op: "update", object: stock }) };
        });
        setChosen(tool.id);
      } else {
        const { layoutGuides: _, ...body } = stock;
        const members = [{ ...body, id: crypto.randomUUID() }, tool];
        const result = await buildGroup(members, meshes);
        const path = `assets/${crypto.randomUUID()}.stl`;
        const updated = resolvedGroup(stock, members, result, path);
        storeMeshAsset(path, target.name, result);
        setHistory(previous => commit(previous, { op: "update", object: updated }));
        setChosen(updated.id);
      }
      setRepair(null);
      setEditingMember(undefined);
      setFaceSketch(undefined);
      setStatus(separate ? "Created an editable face profile." : operation === "through" ?
        `Cut to the opposite face · ${units.format(distance)} mm` :
        `${inward ? "Pushed" : "Pulled"} the face profile · ${units.format(distance)} mm`);
    });
  }
  function finishSketch(sketch: Sketch) {
    if (!sketchEditor || busyRef.current) return;
    const { target, member, placement } = sketchEditor;
    setSketchEditor(undefined);
    setFaceSketch(undefined);
    setError("");
    try {
      if (target) {
        if (JSON.stringify(sketch) === JSON.stringify(sketchEditor.sketch)) return;
        const next = changeExtrudedSketch(target, sketch);
        if (member) updateGroupMember(next);
        else {
          edit({ op: "update", object: next });
          setStatus(`Updated ${target.name}`);
        }
      } else if (placement && totalObjects < maxObjects) {
        const object = placeDesignObject({
          id: crypto.randomUUID(), name: sketch.outline.kind === "bracket" ? "Sketch bracket" :
            sketch.outline.kind === "freehand" ? "Freehand extrusion" : "Sketch extrusion",
          plateId: project.plate.id,
          source: { kind: "extrusion", sketch },
          transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        }, placement);
        edit({ op: "insert", object });
        if (mountingLesson?.projectId === project.id && mountingLesson.plateId === project.plate.id && !mountingLesson.stockId) {
          setMountingLesson({ ...mountingLesson, stockId: object.id });
        }
        setEditingMember(undefined);
        setChosen(object.id);
        requestView("fit");
        setStatus("Extruded the sketch. Use Properties to edit it again.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "The sketch could not be applied.");
    }
  }
  function placePendingShape(target: PlacementTarget | null) {
    if (!placingShape || busyRef.current) return;
    if (!target) {
      setError(activePlacementMode === "surface" ? "Click a visible model face to place the shape."
        : activeFaceWorkplane ? "Click inside the face workplane grid." : "Click inside the build plate.");
      return;
    }
    try {
      add(placingShape, target);
      setError("");
      setPendingShape(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The shape could not be placed.");
    }
  }
  function applyPacking(settings: PackingSettings, selectedOnly: boolean) {
    if (!packing || !canEditSelection || busyRef.current) return;
    void perform("Packing parts…", async () => {
      const updates = await packParts(objects, history.current.bundles ?? [], selectedOnly ? [...selection] : undefined,
        stagePlate, settings, meshes, roundBed);
      const transforms = new Map(updates.map(({ id, transform }) => [id, transform]));
      const moved = objects.flatMap(object => {
        const transform = transforms.get(object.id);
        const changed = transform && (transform.translationMm.some((value, i) => Math.abs(value - object.transform.translationMm[i]) > 1e-8) ||
          transform.rotation.some((value, i) => Math.abs(value - object.transform.rotation[i]) > 1e-8));
        return changed ? [{ ...object, transform }] : [];
      });
      if (moved.length) setHistory(previous => commit(previous, { op: "update-many", objects: moved }));
      setStatus(moved.length ? `Packed ${updates.length} ${updates.length === 1 ? "part" : "parts"}` : "Parts already match this layout");
      setInspectedId(undefined);
      setClearance(undefined);
      setSculpt(undefined);
      setSimplifyDraft(undefined);
      setFacePick(undefined);
      setRuler(false);
      setBoxSelect(false);
      setTransformTool(undefined);
      cancelNotePlacement();
      setPendingShape(undefined);
      setPacking(undefined);
      requestView("top");
    }, failure => { setPacking({ failure }); setError(""); });
  }
  function alignSelection(referenceId: string, axes: AlignmentAxes) {
    const reference = objects.find(object => object.id === referenceId);
    if (!selected || !reference || reference === selected) return;
    setPendingShape(undefined);
    void perform("Aligning object…", async () => {
      const reports = await checkBuildPlate([selected, reference], plate, meshes);
      const moved = alignDesignObject(selected, referenceId, reports, axes);
      setHistory(previous => moved === selected ? previous : commit(previous, { op: "update", object: moved }));
      setRepair(null);
      setStatus(moved === selected ? "The selected edges already align." : `Aligned ${selected.name} to ${reference.name}`);
    });
  }
  function alignSelectedObjects(referenceId: string, axes: AlignmentAxes) {
    if (!canAlign) return;
    void perform("Aligning selected objects…", async () => {
      const reports = await checkBuildPlate(groupSelection, plate, meshes);
      const aligned = alignDesignSelection(groupSelection, referenceId, reports, axes);
      const moved = aligned.filter((object, index) => object !== groupSelection[index]);
      setHistory(previous => commit(previous, { op: "update-many", objects: moved }));
      setStatus(moved.length ? `Aligned ${moved.length} ${moved.length === 1 ? "object" : "objects"}`
        : "The selected objects already align on those axes.");
    });
  }
  function cancelNotePlacement() { setNotePick(undefined); }
  function cancelNote() { cancelNotePlacement(); setNoteDraft(undefined); }
  function beginNote(picking: "new" | "move") {
    if (busyRef.current || (picking === "new" && notes.length >= maxDesignNotes)) return;
    setSimplifyDraft(undefined);
    setInspectedId(undefined);
    setPendingShape(undefined);
    setFacePick(undefined);
    setBoxSelect(false);
    setRuler(false);
    setTransformTool(undefined);
    setError("");
    setNotePick(picking);
  }
  function receiveNotePoint(point: Vec3 | undefined) {
    if (!pickingNote || busyRef.current) return;
    if (!point || point.some(value => !Number.isFinite(value) || Math.abs(value) > maxTranslationMm)) {
      setError("Click the build plate or a model within the design space.");
      return;
    }
    setNoteDraft(pickingNote === "move" && noteDraft ? { ...noteDraft, point } : { text: "", point });
    cancelNotePlacement();
    setError("");
  }
  function chooseNote(id: string) {
    const note = notes.find(item => item.id === id);
    if (note && !busyRef.current) {
      setNotesOpen(true);
      setNoteDraft(note);
      cancelNotePlacement();
    }
  }
  function saveNote() {
    if (!noteDraft || busyRef.current) return;
    const text = noteDraft.text.trim();
    if (!validDesignNoteText(text)) { setError("Enter up to 400 characters of plain text."); return; }
    const previous = notes.find(item => item.id === noteDraft.id);
    if (previous?.text !== text || previous?.point !== noteDraft.point) {
      edit({ op: "save-note", note: { id: noteDraft.id ?? crypto.randomUUID(), point: noteDraft.point, text } });
      setStatus("Canvas note saved");
    }
    setError("");
    cancelNote();
  }
  function deleteNote() {
    if (!noteDraft?.id || busyRef.current) return;
    edit({ op: "remove-note", id: noteDraft.id });
    setStatus("Canvas note deleted");
    cancelNote();
  }
  function beginFacePick(mode: NonNullable<typeof facePick>) {
    if (busyRef.current || (mode !== "workplane" && mode !== "face-sketch" && mode !== "describe" && (!selected || selected.role === "hole" || selection.length !== 1))) return;
    if (mode !== "workplane") setEditingMember(undefined);
    setMeshFace(undefined);
    setSurfaceShellPicks(undefined);
    setSculpt(undefined);
    setThickness(undefined);
    setSimplifyDraft(undefined);
    setInspectedId(undefined);
    cancelNotePlacement();
    setPendingShape(undefined);
    setBoxSelect(false);
    setRuler(false);
    setTransformTool(undefined);
    setError("");
    setFacePick(mode);
    if (mode === "describe") setStatus("Click a part, or click the rim or wall of an editable circular hole.");
  }

  function beginDescribe(path: ObjectNode[]) {
    if (!canDescribePath(path) || busyRef.current) return;
    setFacePick(undefined);
    setError("");
    setChosen(path[0].id);
    setEditingMember(path.length > 1 ? { groupId: path[0].id, path: path.slice(1).map(object => object.id) } : undefined);
    setDescribing({ path, revision: history.current });
  }

  function applyDescribed(draft: DescribedEdit) {
    if (!describing || busyRef.current || describing.revision !== history.current || workspace !== "create") return;
    const { path } = describing;
    const parent = groupPathOnPlate(path).at(-2);
    void perform("Applying the described edit…", async () => {
      if (parent) await rebuildEditedMember(memberInGroup(parent, draft.object), false, [], {}, path);
      else {
        requireMemberTransform(draft.object);
        edit({ op: "update", object: draft.object });
        setStatus(`Updated ${draft.object.name}`);
      }
      setDescribing(undefined);
    }, failure => setDescribing(previous => previous && { ...previous, failure }));
  }

  function toggleClearance() {
    if (activeClearance) { setClearance(undefined); return; }
    if (!canMeasureClearance || busyRef.current) return;
    setFacePick(undefined);
    setInspectedId(undefined);
    setSculpt(undefined);
    setRuler(false);
    setTransformTool(undefined);
    setBoxSelect(false);
    cancelNotePlacement();
    const pair = groupSelection;
    void perform("Measuring clearance…", async () => {
      const reading = await analyzeClearance(pair, meshes);
      setClearance({ objects: pair, reading });
    });
  }
  function toggleWallMap() {
    if (activeWallMap) { setFacePick(undefined); return; }
    if (!selected || selected.role === "hole" || selected.hidden || selection.length !== 1 || busyRef.current) return;
    beginFacePick("thickness-map");
    void perform("Mapping wall thickness…", async () => {
      const map = await buildWallThicknessMap(selected, selectedMesh);
      setWallMap({ object: selected, map });
      requestView("fit");
    }, () => setFacePick(undefined));
  }
  function receiveFace(pick: FaceWorkplanePick | null) {
    if (busyRef.current || !pickingFace) return;
    if (pickingDescribedFace) {
      const root = pick && objects.find(object => object.id === pick.id);
      if (!pick || !root || !canDescribePath([root])) {
        setError("Click a visible, unlocked part or the rim of an editable hole.");
        return;
      }
      const path = pickDescribedHole(root, pick.plane.origin);
      if (root.group && !path) {
        setError("Click a circular hole rim or choose a group member in Properties.");
        return;
      }
      setError("");
      beginDescribe(path ?? [root]);
      return;
    }
    if (pickingSketchFace) {
      const target = pick && objects.find(object => object.id === pick.id && !object.hidden && !object.locked && !object.role);
      if (!target || !pick || pick.faceIndex === undefined) {
        setError("Choose a visible solid face to sketch on.");
        return;
      }
      const source = target.source.kind === "mesh" ? meshes[target.source.assetPath] : undefined;
      const faceIndex = pick.faceIndex;
      void perform("Preparing the face sketch…", async () => {
        const patch = await pickMeshFace(target, source, faceIndex);
        const reference = faceSketchReference(pick.plane, patch.positions);
        setFacePick(undefined);
        setFaceSketch({ target, plane: pick.plane, reference });
      });
      return;
    }
    if (activeShellPlacement) {
      if (!activeShellPlacement.action) return;
      if (pick?.id !== activeShellPlacement.target.id || pick.faceIndex === undefined || !pick.barycentric) {
        setError("Choose a point on the original shell surface.");
        return;
      }
      const [a, b, c] = pick.barycentric;
      const anchor: ShellOpeningAnchor = { face: pick.faceIndex,
        barycentric: activeShellPlacement.stock.transform.mirroredX ? [a, c, b] : [a, b, c] };
      const { action, index, entries } = activeShellPlacement;
      if (action === "add" && entries.length >= shellOpeningLimit) return;
      setShellPlacement({ ...activeShellPlacement, action: undefined, index: action === "add" ? entries.length : index,
        entries: action === "add" ? [...entries, { anchor, size: { diameterMm: 10 } }]
          : entries.map((entry, i) => i === index ? { ...entry, anchor } : entry) });
      setError("");
      return;
    }
    if (choosingSurfaceShellOpening) {
      if (!selected || selected.id !== pick?.id || pick.faceIndex === undefined || !pick.barycentric) {
        setError("Choose an opening center on the selected solid.");
        return;
      }
      const points = surfaceShellPoints ?? [];
      if (points.length >= shellOpeningLimit) { setError("Choose at most eight opening centers."); return; }
      setSurfaceShellPicks({ object: selected, points: [...points, {
        face: pick.faceIndex, barycentric: pick.barycentric, plane: pick.plane,
      }] });
      setError("");
      return;
    }
    if (choosingMeshFace) {
      if (!selected || selected.id !== pick?.id || pick.faceIndex === undefined) {
        setError("Choose a face on the selected solid.");
        return;
      }
      const face = pick.faceIndex;
      void perform("Selecting the mesh face…", async () => {
        const result = await pickMeshFace(selected, selectedMesh, face);
        const results = activeMeshFace?.results ?? [];
        const alreadySelected = results.some(existing => existing.face === result.face);
        if (!alreadySelected && results.length >= shellOpeningLimit) throw new Error("Choose at most eight opening faces.");
        setMeshFace({ object: selected, results: alreadySelected
          ? results.filter(existing => existing.face !== result.face) : [...results, result] });
      });
      return;
    }
    if (pickingFlatFace) {
      if (!selected || selected.id !== pick?.id) {
        setError("Choose a visible face on the selected solid.");
        return;
      }
      void perform("Aligning the selected face…", async () => {
        const transform = await layFlatOnFace(selected, pick.plane.origin, pick.plane.outward, selectedMesh);
        setFacePick(undefined);
        const unchanged = Math.abs(transform.translationMm[2] - selected.transform.translationMm[2]) < 0.000001 &&
          Math.abs(new Quaternion(...transform.rotation).dot(new Quaternion(...selected.transform.rotation))) > 0.99999999;
        if (unchanged) {
          setStatus("The selected face is already flat on the plate.");
          return;
        }
        setHistory(previous => commit(previous, { op: "update", object: { ...selected, transform } }));
        setStatus("Selected face placed on the build plate.");
      });
      return;
    }
    const anchor = pick && objects.find(object => object.id === pick.id);
    if (probingThickness) {
      if (!selected || selected.id !== pick?.id) {
        setError("Choose a visible face on the selected solid.");
        return;
      }
      void perform("Measuring wall thickness…", async () => {
        setThickness(undefined);
        const reading = await probeWallThickness(selected, pick.plane.origin, pick.plane.outward, selectedMesh);
        setThickness({ object: selected, reading });
      });
      return;
    }
    if (!pick || !anchor) {
      setError("Click a visible model face to set the workplane.");
      return;
    }
    setFaceWorkplane({ anchor, plane: pick.plane });
    setFacePick(undefined);
    setUseClickPlacement(true);
    setDesignPlacementMode("workplane");
    setError("");
    setStatus(`Face workplane set on ${anchor.name}`);
  }
  function resetFaceWorkplane() {
    setFaceWorkplane(undefined);
    setFacePick(undefined);
    setPendingShape(undefined);
    setDesignPlacementMode("workplane");
    setError("");
    setStatus("Build plate workplane active");
  }
  function toggleInspection() {
    setSculpt(undefined);
    if (inspecting) { setInspectedId(undefined); return; }
    if (!selected || selected.role === "hole" || selection.length !== 1 || busyRef.current) return;
    cancelNote();
    setPendingShape(undefined);
    setFacePick(undefined);
    setRuler(false);
    setBoxSelect(false);
    setTransformTool(undefined);
    setEditingMember(undefined);
    inspection.reset();
    setInspectedId(selected.id);
    requestView("fit");
  }
  function splitInspectedObject(axis: SectionAxis, offset: number) {
    if (!inspecting || !selected || totalObjects - designObjectCount([selected]) + 2 > maxObjects) return;
    void perform("Splitting and verifying both meshes…", async () => {
      const parts = await splitAtSection(selected, axis, offset, selectedMesh);
      const direction = ["X", "Y", "Z"][axis];
      replaceWithMeshes([selected], parts, index => `${selected.name.slice(0, 65)} · ${index ? "upper" : "lower"} ${direction}`);
      setStatus("Split into two independent meshes. Undo restores the original.");
    });
  }
  function commitBrushedFaces(target: ObjectNode, indices: number[]) {
    if (target.source.kind !== "mesh") return;
    const { faceSelection: _, ...object } = target;
    const changed = indices.length ? { ...object, faceSelection: { indices, meshPath: target.source.assetPath } } : object;
    setHistory(current => current.current.objects.includes(target) ? commit(current, { op: "update", object: changed }) : current);
    setStatus(indices.length ? `${indices.length} mesh faces selected.` : "Mesh face selection cleared.");
  }
  function finishFaceBrushStroke(id: string, samples: SurfaceBrushSample[]) {
    if (!brushingFaces || !selected || selected.id !== id || !selectedMesh || busyRef.current) return;
    const target = selected;
    void perform("Updating mesh face selection…", async () => {
      const indices = await brushMeshFaces(target, selectedMesh, faceBrushMode, faceBrushRadius, samples);
      if (indices) commitBrushedFaces(target, indices);
    });
  }
  function beginSculpt() {
    if (!canSculpt || !selected || busyRef.current) return;
    cancelNote();
    setPendingShape(undefined);
    setFacePick(undefined);
    setRuler(false);
    setBoxSelect(false);
    setTransformTool(undefined);
    setInspectedId(undefined);
    setSimplifyDraft(undefined);
    setError("");
    const size = localDimensions(selected).map((length, axis) => length * selected.transform.scale[axis]);
    const radiusMm = Math.max(1, Math.min(12, Math.round(Math.max(...size) / 4)));
    setSculpt({ id: selected.id, brush: { mode: "raise", radiusMm, strength: 35 } });
    requestView("fit");
  }
  function finishSculptStroke(id: string, samples: SculptSample[]) {
    if (!activeSculpt || !selected || selected.id !== id || busyRef.current) return;
    const original = selected;
    void perform("Applying sculpt stroke…", async () => {
      const result = await sculptMeshStroke(original, selectedMesh, activeSculpt.brush, samples);
      if (!result) {
        setStatus("This stroke did not reach any mesh vertices. Try a larger brush radius.");
        return;
      }
      requirePlacement(result.translationMm);
      ensureAssetCapacity(result.bytes);
      const asset = { path: `assets/${crypto.randomUUID()}.stl`, name: `${original.name} sculpted.stl`, bytes: result.bytes };
      const object = sculptedObject(original, asset.path, result.mesh.dimensionsMm, result.translationMm);
      setProject(previous => ({ ...previous, assets: [...previous.assets, asset] }));
      setMeshes(previous => ({ ...previous, [asset.path]: result.mesh }));
      setHistory(previous => commit(previous, { op: "update", object }));
      setStatus("Sculpt stroke applied. Undo restores the previous surface.");
    });
  }
  function beginMeshShell() {
    if (!canSculpt || !selected || busyRef.current) return;
    const faces = shellRecipe?.faces ?? (shellRecipe?.face === undefined
      ? activeMeshFace?.results.map(result => result.face) : [shellRecipe.face]);
    const surface = savedSurfaceShell ?? (surfaceShellPoints?.length ? {
      diameterMm: 10, anchors: surfaceShellPoints.map(({ face, barycentric }) => ({ face, barycentric })),
    } : undefined);
    const openings = surface ?? faces;
    if (!openings || (Array.isArray(openings) && !openings.length)) { beginFacePick("mesh-face"); return; }
    const target = selected;
    const openEditor = (preserveCavities?: boolean) => {
      if (preserveCavities && Array.isArray(openings)) {
        throw new Error("Use Place surface openings to open existing mesh cavities.");
      }
      setFacePick(undefined);
      setMeshFace(undefined);
      setSurfaceShellPicks(undefined);
      setError("");
      setShellEditor({ target, openings, wallMm: shellRecipe?.wallMm ?? 2, preserveCavities });
    };
    if (!shellRecipe && selectedMesh) {
      void perform("Checking the shell source…", async () => openEditor(await inspectShellStock(selectedMesh)));
    } else openEditor(shellRecipe?.preserveCavities);
  }

  function beginShellPositionEdit(wallMm?: number, draft?: IndividualShellOpenings) {
    if (!selected || !canSculpt || !shellRecipe || !savedSurfaceShell || busyRef.current) return;
    const target = selected;
    const source = shellRecipe;
    const entries = draft?.entries ?? shellOpeningEntries(savedSurfaceShell);
    beginFacePick("edit-shell-positions");
    void perform("Loading the original shell surface…", async () => {
      const retained = project.assets.find(asset => asset.path === source.sourcePath);
      if (!retained) throw new Error("The original shell source could not be found.");
      const mesh = meshes[retained.path] ?? await parseMesh(retained.bytes);
      const stock = shellSourceObject(target, source, mesh.dimensionsMm);
      setShellPlacement({ target, stock, mesh, entries, wallMm: wallMm ?? source.wallMm, index: 0 });
      setShellEditor(undefined);
    }, () => setFacePick(undefined));
  }
  function reviewShellPositions() {
    if (!activeShellPlacement || busyRef.current) return;
    const { target, entries, wallMm } = activeShellPlacement;
    setShellEditor({ target, openings: { entries }, wallMm, preserveCavities: shellRecipe?.preserveCavities });
    setShellPlacement(undefined);
    setFacePick(undefined);
    setError("");
  }
  function finishMeshShell(wallMm: number, individual?: IndividualShellOpenings) {
    if (!shellEditor || busyRef.current) return;
    const { target, openings: selectedOpenings, preserveCavities } = shellEditor;
    const openings = Array.isArray(selectedOpenings) ? selectedOpenings : individual;
    if (!openings) return;
    const previous = target.source.kind === "mesh" ? target.source.meshShell : undefined;
    const savedSurface = previous?.individual ?? previous?.surface ?? previous?.round;
    const sameSettings = Array.isArray(openings) ||
      (savedSurface && equalShellOpeningEntries(shellOpeningEntries(savedSurface), openings.entries));
    if (previous?.wallMm === wallMm && sameSettings) {
      setShellEditor(undefined);
      return;
    }
    void perform("Building and verifying the shell…", async () => {
      const retained = previous && project.assets.find(asset => asset.path === previous.sourcePath);
      if (previous && !retained) throw new Error("The original shell source could not be found.");
      const originalMesh = retained && (meshes[retained.path] ?? await parseMesh(retained.bytes));
      const mesh = target.source.kind === "mesh" ? meshes[target.source.assetPath] : undefined;
      const result = await applyMeshShell(target, mesh, openings, wallMm, originalMesh);
      const asset: ModelAsset = {
        path: `assets/${crypto.randomUUID()}.stl`, name: `${target.name.slice(0, 225)} shell.stl`, bytes: result.bytes,
      };
      const sourceAsset = result.sourceBytes && {
        path: `assets/${crypto.randomUUID()}.stl`, name: `${target.name.slice(0, 225)} shell source.stl`, bytes: result.sourceBytes,
      };
      const sourcePath = retained?.path ?? sourceAsset?.path;
      if (!sourcePath) throw new Error("The shell source could not be retained.");
      const additions = sourceAsset ? [sourceAsset, asset] : [asset];
      ensureAssetCapacity(...additions.map(addition => addition.bytes));
      const settings = { sourcePath, wallMm, centerMm: result.centerMm,
        ...(result.preserveCavities ? { preserveCavities: true as const } : {}) };
      const shell: MeshShell = Array.isArray(openings) ? { ...settings, faces: openings } : { ...settings, individual: openings };
      const edited = shelledObject(target, asset.path, result.mesh.dimensionsMm, shell, result.sourceCenterMm);
      requirePlacement(edited.transform.translationMm);
      setProject(current => ({ ...current, assets: [...current.assets, ...additions] }));
      setMeshes(current => ({ ...current, [asset.path]: result.mesh }));
      setHistory(current => commit(current, { op: "update", object: edited }));
      setShellEditor(undefined);
      setStatus("Shell applied. Undo restores the previous geometry.");
    }, failure => setShellEditor({ target, wallMm, openings, preserveCavities, failure }));
  }
  function beginMeshPattern() {
    if (!canSculpt || !selected || busyRef.current) return;
    setInspectedId(undefined);
    setSculpt(undefined);
    setError("");
    const previous = selected.source.kind === "mesh" ? selected.source.meshPattern : undefined;
    setMeshPatternEditor({ target: selected, settings: previous?.settings ?? defaultMeshPattern });
  }
  function finishMeshPattern(settings: MeshPatternSettings) {
    if (!meshPatternEditor || busyRef.current) return;
    const { target } = meshPatternEditor;
    const source = target.source.kind === "mesh" ? target.source : undefined;
    const previous = source?.meshPattern;
    void perform("Cutting and verifying the pattern…", async () => {
      const originalPath = previous?.sourcePath ?? source?.assetPath;
      const original = originalPath ? project.assets.find(asset => asset.path === originalPath) : undefined;
      if (originalPath && !original) throw new Error("The original pattern source could not be found.");
      const mesh = original && (meshes[original.path] ?? await parseMesh(original.bytes));
      const result = await applyMeshPattern(target, mesh, settings);
      const asset: ModelAsset = {
        path: `assets/${crypto.randomUUID()}.stl`, name: `${target.name.slice(0, 230)} patterned.stl`, bytes: result.bytes,
      };
      const sourceAsset = result.sourceBytes && {
        path: `assets/${crypto.randomUUID()}.stl`, name: `${target.name.slice(0, 230)} pattern source.stl`, bytes: result.sourceBytes,
      };
      const sourcePath = originalPath ?? sourceAsset?.path;
      if (!sourcePath) throw new Error("The pattern source could not be retained.");
      const additions = sourceAsset ? [sourceAsset, asset] : [asset];
      ensureAssetCapacity(...additions.map(addition => addition.bytes));
      const edited = patternedObject(target, asset.path, result.mesh.dimensionsMm, {
        sourcePath, centerMm: result.centerMm, settings,
      }, result.sourceCenterMm);
      requirePlacement(edited.transform.translationMm);
      setProject(current => ({ ...current, assets: [...current.assets, ...additions] }));
      setMeshes(current => ({ ...current, [asset.path]: result.mesh }));
      setHistory(current => commit(current, { op: "update", object: edited }));
      setMeshPatternEditor(undefined);
      setStatus("Pattern applied. Undo restores the previous solid.");
    }, failure => setMeshPatternEditor({ target, settings, failure }));
  }
  function beginSimplify(operation: SimplifyDraft["operation"]) {
    if (!selected || !selectedMesh || busyRef.current) return;
    cancelNote();
    setPendingShape(undefined);
    setFacePick(undefined);
    setRuler(false);
    setBoxSelect(false);
    setTransformTool(undefined);
    setInspectedId(undefined);
    setError("");
    const size = localDimensions(selected).map((length, axis) => length * selected.transform.scale[axis]);
    const target = Math.min(100, Math.max(0.1, Math.round(Math.max(...size) * 10 / 12) / 10));
    setSimplifyDraft({ original: selected, operation, tolerance: operation === "remesh" ? target : 0.05 });
  }
  function previewSimplification() {
    if (!activeSimplify || !selectedMesh) return;
    const { original, tolerance, operation } = activeSimplify;
    const remesh = operation === "remesh";
    if (original.source.kind !== "mesh") return;
    const source = original.source;
    void perform(remesh ? "Remeshing and checking the solid…" : "Simplifying and checking the mesh…", async () => {
      setSimplifyDraft({ original, tolerance, operation });
      const result = await (remesh ? remeshMesh : simplifyMesh)(original, selectedMesh, tolerance);
      if (!result) {
        setStatus(remesh ? "The target leaves the current triangulation unchanged." : "The mesh has no removable triangles at this tolerance.");
        return;
      }
      ensureAssetCapacity(result.bytes);
      const { transform } = original;
      const scale = new Vector3(...transform.scale);
      if (transform.mirroredX) scale.x *= -1;
      const shift = new Vector3(...result.centerMm).multiply(scale).applyQuaternion(new Quaternion(...transform.rotation));
      const translationMm = remesh
        ? new Vector3(...result.centerMm).applyMatrix4(designMatrix(transform)).toArray()
        : new Vector3(...transform.translationMm).add(shift).toArray();
      requirePlacement(translationMm);
      const asset = { path: `assets/${crypto.randomUUID()}.stl`, name: `${original.name} ${remesh ? "remeshed" : "simplified"}.stl`, bytes: result.bytes };
      const object: ObjectNode = { ...original,
        source: { ...source, dabbleRecipe: undefined, meshPattern: undefined, meshShell: undefined, assetPath: asset.path, dimensionsMm: result.mesh.dimensionsMm },
        transform: { ...transform, translationMm },
      };
      setSimplifyDraft({ original, tolerance, operation, preview: { object, asset, result, showAfter: true } });
      setStatus("Compare the meshes before applying.");
    });
  }
  function applySimplification() {
    const preview = activeSimplify?.preview;
    if (!preview || busyRef.current) return;
    const { asset, object, result } = preview;
    setProject(previous => ({ ...previous, assets: [...previous.assets, asset] }));
    setMeshes(previous => ({ ...previous, [asset.path]: result.mesh }));
    edit({ op: "update", object });
    setSimplifyDraft(undefined);
    setStatus(activeSimplify?.operation === "remesh" ? "Remesh applied. Undo restores the original mesh." : "Simplified mesh applied.");
  }
  function separateSelectedMesh() {
    if (!selected || !selectedMesh || selected.group || selected.role === "hole" || totalObjects >= maxObjects) return;
    void perform("Separating and verifying closed solids…", async () => {
      const parts = await separateMeshShells(selected, selectedMesh, maxObjects - totalObjects + 1);
      replaceWithMeshes([selected], parts, index => `${selected.name.slice(0, 70)} · part ${index + 1}`);
      setStatus(`Separated ${parts.length} independent solids. Undo restores the original.`);
    });
  }
  function divideSelection() {
    if (!twoSelectedSolids) return;
    const [first, second] = groupSelection;
    void perform("Dividing selected solids…", async () => {
      const parts = await divideDesignSolids([first, second], meshes);
      const labels = { first: `${first.name.slice(0, 70)} · only`, shared: "Shared volume", second: `${second.name.slice(0, 70)} · only` };
      replaceWithMeshes([first, second], parts, index => labels[parts[index].region]);
      setStatus(`Divided into ${parts.length} independent parts`);
    });
  }
  function replaceWithMeshes(originals: ObjectNode[], parts: Awaited<ReturnType<typeof splitAtSection>>,
    nameFor: (index: number) => string) {
    if (totalObjects - designObjectCount(originals) + parts.length > maxObjects) {
      throw new Error("This operation would exceed the project’s object limit.");
    }
    const [original] = originals;
    ensureAssetCapacity(...parts.map(part => part.bytes));
    const entries = parts.map((part, index) => {
      requirePlacement(part.centerMm);
      const name = nameFor(index);
      const asset = { path: `assets/${crypto.randomUUID()}.stl`, name: `${name}.stl`, bytes: part.bytes };
      const object: ObjectNode = {
        id: index ? crypto.randomUUID() : original.id,
        name, plateId: original.plateId,
        source: { kind: "mesh", assetPath: asset.path, dimensionsMm: part.mesh.dimensionsMm },
        transform: { translationMm: part.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      };
      return { asset, object, mesh: part.mesh };
    });
    const replacement = entries.map(entry => entry.object);
    setProject(previous => ({ ...previous, assets: [...previous.assets, ...entries.map(entry => entry.asset)] }));
    setMeshes(previous => ({ ...previous, ...Object.fromEntries(entries.map(entry => [entry.asset.path, entry.mesh])) }));
    setHistory(previous => commit(previous, { op: "replace-objects", removeIds: originals.map(object => object.id), objects: replacement }));
    setInspectedId(undefined);
    setSelectedIds(replacement.map(object => object.id));
  }
  function toggleRuler() {
    setSculpt(undefined);
    setSimplifyDraft(undefined);
    setInspectedId(undefined);
    cancelNotePlacement();
    setFacePick(undefined);
    setBoxSelect(false);
    setTransformTool(undefined);
    setRuler(previous => !previous);
  }
  function finishViewportTransform(originals: readonly ObjectNode[], updated: readonly ObjectNode[], patternEdit?: AssetPatternCanvasEdit) {
    if (busyRef.current) return;
    setHistory(previous => {
      if (originals.some(object => !previous.current.objects.includes(object))) return previous;
      return commit(previous, patternEdit ?? { op: "update-many", objects: [...updated] });
    });
    setStatus(updated.length === 1 ? `Updated ${updated[0].name}` : `Updated ${updated.length} objects`);
  }
  function mirrorSelection(axis: MirrorAxis) {
    if (!selected || busyRef.current) return;
    setPendingShape(undefined);
    setError("");
    edit({ op: "update", object: mirrorObject(selected, axis) });
    setStatus(`Mirrored ${selected.name} along ${axis}`);
  }
  function patternSelection(axis: PatternAxis, count: number, spacing: number) {
    if (!selected || busyRef.current) return;
    setPendingShape(undefined);
    setError("");
    try {
      const copies = linearPattern(selected, axis, count, spacing, Math.floor((maxObjects - totalObjects) / designObjectCount([selected])), () => crypto.randomUUID());
      edit({ op: "insert-many", objects: copies });
      setStatus(`Added ${copies.length} ${copies.length === 1 ? "copy" : "copies"} along ${axis}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The pattern could not be created.");
    }
  }
  function finishAssetPatternTransform(moveMm: Vec3, turnDeg: number) {
    if (!transformedAssetPattern || busyRef.current) return;
    try {
      const next = commit(history, { op: "transform-asset-pattern", anchorId: transformedAssetPattern.memberIds[0], moveMm, turnDeg });
      if (next === history) throw new Error("Show and unlock every member before transforming the pattern.");
      setHistory(next);
      setRepair(null);
      setError("");
      setStatus(`Updated placement of ${transformedAssetPattern.settings.count} linked instances.`);
      requestView("fit");
    } catch (error) {
      setError(error instanceof Error ? error.message : "The pattern could not be transformed.");
    }
    setAssetPatternTransformId(undefined);
  }
  function changeCanvasPatternCount(count: number) {
    if (!handlePattern || !countHandleAnchor || busyRef.current || patternHandleBlocked ||
        count < 2 || count > maxCanvasPatternCount) return;
    try {
      applyAssetPatternSettings(countHandleAnchor.id, handlePattern.memberIds, { ...handlePattern.settings, count });
      if (!chosen || !handlePattern.memberIds.slice(0, count).includes(chosen)) setChosen(countHandleAnchor.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The pattern count could not be changed.");
    }
  }
  function applyAssetPatternSettings(anchorId: string, previous: readonly string[], settings: AssetPatternSettings) {
    const memberIds = Array.from({ length: settings.count }, (_, index) => previous[index] ?? crypto.randomUUID());
    setHistory(commit(history, { op: "set-asset-pattern", pattern: { memberIds, settings } }));
    setRepair(null);
    setError("");
    setStatus(`${settings.count} linked instances in the ${settings.kind} pattern.`);
  }
  function finishAssetPattern(settings: AssetPatternSettings) {
    if (!assetPatternAnchor || busyRef.current || settings.count > maxAssetPatternCount) return;
    const previous = editedAssetPattern?.memberIds ?? [assetPatternAnchor.id];
    try {
      applyAssetPatternSettings(assetPatternAnchor.id, previous, settings);
      setAssetPatternAnchorId(undefined);
      setChosen(assetPatternAnchor.id);
      requestView("fit");
    } catch (error) {
      setAssetPatternAnchorId(undefined);
      setError(error instanceof Error ? error.message : "The pattern could not be applied.");
    }
  }
  function finishLinkedPattern(pattern: LinkedPattern) {
    const target = linkedPatternEditor;
    if (!target || busyRef.current || !objects.includes(target) || target.locked || target.role) return;
    const previous = target.linkedPattern ? target.group!.members : [];
    if (totalObjects + pattern.count - previous.length > maxObjects) return;
    setLinkedPatternEditor(undefined);
    void perform("Building linked copies…", async () => {
      const { layoutGuides: _, ...part } = target;
      const master = previous[0] ?? { ...part, id: crypto.randomUUID() };
      const members = linkedPatternMembers(master, pattern, previous, () => crypto.randomUUID());
      const result = await buildGroup(members, meshes);
      const path = `assets/${crypto.randomUUID()}.stl`;
      const updated = previous.length
        ? replaceGroupMesh(target, members, result.centerMm, path, result.mesh.dimensionsMm)
        : resolvedGroup(target, members, result, path);
      storeMeshAsset(path, target.name, result);
      setHistory(current => commit(current, { op: "update", object: {
        ...updated, linkedPattern: pattern, layoutGuides: rebaseGuides(target, updated),
      } }));
      setChosen(target.id);
      setEditingMember(undefined);
      requestView("fit");
      setStatus(`Pattern contains ${pattern.count} linked copies including the source.`);
    });
  }
  function duplicateSelection(mode: "beside" | "in-place" | "repeat") {
    if (!selected || !editableDesignSelection || editingMember || selection.length !== 1 ||
        totalObjects + designObjectCount([selected]) > maxObjects) return;
    const insertCopy = (copy: ObjectNode) => {
      setHistory(previous => commitDuplicate(previous, selected, copy));
      setRepair(null);
      setPendingShape(undefined);
      setChosen(copy.id);
      if (mode !== "in-place") requestView("fit");
      setStatus(mode === "repeat" ? "Repeated duplicate transform" : `Added ${copy.name}`);
    };
    if (mode === "beside") {
      void perform("Finding room for a copy…", async () => {
        const reports = await checkBuildPlate(objects, plate, meshes);
        const copy = duplicateObject(selected, crypto.randomUUID(), plate, reports);
        insertCopy(copy);
      });
      return;
    }
    if (busyRef.current) return;
    setError("");
    try {
      let transform = selected.transform;
      if (mode === "repeat") {
        const repeated = duplicateStep && repeatedDuplicateTransform(duplicateStep.reference, transform);
        if (!repeated) {
          setStatus("Move, rotate, or resize the copy before repeating.");
          return;
        }
        transform = repeated;
      }
      const [copy] = pasteDesignObjects([selected], selected.plateId, [0, 0, 0], () => crypto.randomUUID());
      const name = selected.name.replace(/ copy$/, "").slice(0, 75).trimEnd();
      insertCopy({ ...copy, name: `${name} copy`, transform });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The object could not be duplicated.");
    }
  }
  function changeDesignObjectState(ids: readonly string[], field: ObjectState, enabled: boolean) {
    if (workspace !== "create" || busyRef.current || !ids.length) return;
    setEditingMember(undefined);
    setFacePick(undefined);
    setTransformTool(undefined);
    edit({ op: "object-state", ids, field, enabled });
    const action = field === "hidden" ? (enabled ? "Hid" : "Showed") : (enabled ? "Locked" : "Unlocked");
    setStatus(`${action} ${ids.length} ${ids.length === 1 ? "object" : "objects"}`);
  }
  function toggleSelectionTransparency() {
    if (!canToggleTransparency || busyRef.current) return;
    const targets = selectionIsTransparent ? solidSelection : solidSelection.filter(object => object.opacityPercent === undefined);
    const opacity = selectionIsTransparent ? 100 : transparentDesignOpacity;
    const changed = targets.map(object => setDesignOpacity(object, opacity));
    edit({ op: "update-many", objects: changed });
  }
  function bundleSelection() {
    if (!canBundle || busyRef.current) return;
    const memberIds = groupSelection.map(object => object.id);
    edit({ op: "bundle", bundle: { id: crypto.randomUUID(), memberIds } });
    setAlignmentSelection(undefined);
    setStatus(`Bundled ${memberIds.length} objects`);
  }
  function unbundleSelection() {
    if (!canUnbundle || busyRef.current) return;
    edit({ op: "unbundle", ids: selectedBundles.map(bundle => bundle.id) });
    setStatus(selectedBundles.length === 1 ? "Bundle released" : `Released ${selectedBundles.length} bundles`);
  }
  function removeDesignObjects() {
    edit({ op: "replace-objects", removeIds: selection, objects: [] });
    setSelectedIds([]);
  }
  function copyDesignSelection(cut: boolean) {
    if (!canEditSelection || busyRef.current || !selection.length || (cut && !editableDesignSelection)) return;
    const selected = new Set(selection);
    const copied = history.current.objects.filter(object => selected.has(object.id));
    const bundles = (history.current.bundles ?? []).filter(bundle => bundle.memberIds.every(id => selected.has(id)));
    setDesignClipboard({ objects: structuredClone(copied), bundles: structuredClone(bundles), cut, pastes: 0 });
    if (cut) removeDesignObjects();
    setStatus(`${cut ? "Cut" : "Copied"} ${copied.length} ${copied.length === 1 ? "object" : "objects"}`);
  }
  function pasteDesignSelection() {
    if (!canPaste || !designClipboard || busyRef.current) return;
    const { objects: copied, bundles, cut, pastes } = designClipboard;
    const samePlateCopy = !cut && copied[0].plateId === project.plate.id;
    const shift = 5 * (pastes + Number(samePlateCopy));
    try {
      const pasted = pasteDesignObjects(copied, project.plate.id, [shift, 0, 0], () => crypto.randomUUID());
      const newIds = new Map(copied.map((object, index) => [object.id, pasted[index].id]));
      const pastedBundles = bundles.map(bundle => ({
        id: crypto.randomUUID(), memberIds: bundle.memberIds.map(id => newIds.get(id)!),
      }));
      edit({ op: "insert-many", objects: pasted, bundles: pastedBundles });
      setSelectedIds(pasted.map(object => object.id));
      setDesignClipboard({ ...designClipboard, pastes: pastes + 1 });
      setPendingShape(undefined);
      setError("");
      setStatus(`Pasted ${pasted.length} ${pasted.length === 1 ? "object" : "objects"}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The selection could not be pasted.");
    }
  }
  function deleteDesignSelection() {
    if (!canEditSelection || busyRef.current || !editableDesignSelection) return;
    removeDesignObjects();
    setStatus(`Deleted ${selection.length} ${selection.length === 1 ? "object" : "objects"}`);
  }
  function remove() {
    if (!selected || selected.locked) return;
    edit({ op: "remove", id: selected.id });
    setChosen(null);
    setStatus(`Deleted ${selected.name}`);
  }
  async function perform(label: string, operation: () => Promise<void>, onFailure?: (message: string) => void) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    setError("");
    setImportNotice("");
    try { await operation(); } catch (caught) {
      const message = plainError(caught);
      setError(message);
      onFailure?.(message);
    } finally { busyRef.current = false; setBusy(null); }
  }
  function replace(next: Project, data: Record<string, MeshData>, file?: { name: string; token: string }) {
    ai.reset();
    setRecovered(false);
    setDescribing(undefined);
    setAnimationOpen(false);
    setSculpt(undefined);
    setMeshPatternEditor(undefined);
    setShellEditor(undefined);
    setShellPlacement(undefined);
    setMeshFace(undefined);
    setPacking(undefined);
    otherHistories.current.clear();
    setDabbleEditor(undefined);
    setDesignClipboard(undefined);
    setEdgeEditor(undefined);
    setLoftEditor(undefined);
    setSketchEditor(undefined);
    setFaceSketch(undefined);
    setLinkedPatternEditor(undefined);
    setPartEditor(undefined);
    setRevolveEditor(undefined);
    setSweepEditor(undefined);
    setEditingMember(undefined);
    cancelNote();
    setFacePick(undefined);
    setFaceWorkplane(undefined);
    setPendingShape(undefined);
    setRuler(false);
    // Continue counting from whichever is further along: this computer or the file.
    const counted = Number(readProjectNote("design-seconds", next.id)) || 0;
    if ((next.costing?.designSeconds ?? 0) > counted) writeProjectNote("design-seconds", next.id, next.costing!.designSeconds);
    setProject(next);
    setTitle(next.title);
    setHistory(initialHistory(next.design));
    setMeshes(data);
    setChosen(null);
    setSupportScan(undefined);
    setBooleanTool("");
    setRepair(null);
    setPrintResult(null);
    setPrintMethod(next.resinSetup ? "resin" : "filament");
    if (next.resinSetup) setWorkspace("print");
    setPlacingOn(undefined);
    setSaved(file ? { ...file, mark: projectMark(next) } : null);
    requestView("iso");
  }
  function openOrNew(kind: "new" | "open" | "dabble", discard = false) {
    if (assetDraft || busyRef.current) return;
    if (dirty && !discard) { setIntent(kind); return; }
    if (kind === "new") { replace(freshProject(), {}); setStatus("New project"); setError(""); setImportNotice(""); return; }
    void perform("Opening project…", async () => {
      const result = await window.studio.openProject(kind === "dabble");
      if (!result) return;
      const allObjects = [result.project, ...(result.project.otherPlates ?? [])].flatMap(item => item.design.objects);
      const data = await loadDesignMeshes(allObjects, result.project.assets);
      replace(result.project, data, result.token ? { name: result.name, token: result.token } : undefined);
      if (result.token) {
        setModelLesson(lesson => {
          if (!lesson || (lesson.step !== "reopen" && lesson.step !== "export") || lesson.file?.name !== result.name ||
              lesson.file.revision !== result.project.revision || lesson.projectId !== result.project.id) return lesson;
          const plate = [result.project, ...(result.project.otherPlates ?? [])]
            .find(item => item.plate.id === lesson.plateId);
          if (!isPracticeBox(plate?.design.objects.find(object => object.id === lesson.boxId))) return lesson;
          return { ...lesson, step: "export" };
        });
        setStatus(`Opened ${result.name}`);
      } else {
        setWorkspace("create");
        requestView("fit");
        setStatus(`Imported ${result.name} · Save as a 3D Studio project`);
        if (result.warnings?.length) setImportNotice(result.warnings.join(" "));
      }
    });
  }
  function save(copy = false) {
    if (assetDraft) { if (!copy) publishAssetSource(); return; }
    void perform("Saving project…", async () => {
      const result = await window.studio.saveProject(projectFile(), saved?.token, copy);
      if (!result) return;
      setProject(previous => ({ ...previous, title: draftTitle, revision: result.revision,
        ...(savedResin ? { resinSetup: savedResin } : {}) }));
      setTitle(draftTitle);
      setSaved({ ...result, mark });
      setRecovered(false);
      setModelLesson(lesson => {
        if (!lesson || (lesson.step !== "save" && lesson.step !== "reopen") ||
            lesson.projectId !== project.id || lesson.plateId !== project.plate.id ||
            !isPracticeBox(objects.find(object => object.id === lesson.boxId))) return lesson;
        return { ...lesson, step: "reopen", file: { name: result.name, revision: result.revision } };
      });
      setStatus(`Saved ${result.name}`);
    });
  }
  async function insertComponent(bundle: PartBundle, label: string, linkedAsset?: SavedComponent) {
    const { objects: imported, bundles, assets } = instantiatePartBundle(bundle, project.plate.id, () => crypto.randomUUID());
    let instances = imported;
    let importedAssets = assets;
    let data: Record<string, MeshData>;
    if (linkedAsset) {
      const definitions = new Map<string, ObjectNode>();
      for (const object of [history.current, ...(project.otherPlates ?? []).map(item => item.design)].flatMap(design => design.objects)) {
        if (object.componentLink) definitions.set(componentLinkKey(object.componentLink), object);
      }
      const originalMeshes = await loadDesignMeshes(imported, assets);
      instances = imported.map((object, slot) => {
        const componentLink = { assetId: linkedAsset.id, name: linkedAsset.name, slot, revision: linkedAsset.revision ?? 1 };
        const prototype = definitions.get(componentLinkKey(componentLink));
        const instance = { ...object, componentLink };
        return prototype ? copyComponentSource(instance, prototype) : instance;
      });
      const activeAssetPaths = new Set(instances.flatMap(objectAssetPaths));
      importedAssets = assets.filter(asset => activeAssetPaths.has(asset.path));
      data = Object.fromEntries(Object.entries(originalMeshes).filter(([path]) => activeAssetPaths.has(path)));
      const [snapshot, fits, obstacles] = await Promise.all([
        checkBuildPlate(imported, plate, originalMeshes),
        checkBuildPlate(instances, plate, { ...meshes, ...data }),
        checkBuildPlate(objects, plate, meshes),
      ]);
      const offset = linkedPlacementOffset(fits, obstacles, plate, Math.min(...snapshot.map(report => report.min[2])));
      instances = instances.map(object => moveObjectBy(object, offset));
    } else {
      data = await loadDesignMeshes(imported, assets);
    }
    if (totalObjects + designObjectCount(instances) > maxObjects) throw new Error("This component would exceed the project’s object limit.");
    ensureAssetCapacity(...importedAssets.map(asset => asset.bytes));
    const next = commit(history, { op: "insert-many", objects: instances, bundles });
    setProject(previous => ({ ...previous, assets: [...previous.assets, ...importedAssets] }));
    setMeshes(previous => ({ ...previous, ...data }));
    setHistory(next);
    setEditingMember(undefined);
    setPendingShape(undefined);
    setSelectedIds(instances.map(object => object.id));
    requestView("fit");
    setStatus(`${label} · ${instances.length} ${instances.length === 1 ? "object" : "objects"}`);
  }

  function importPartBundle() {
    if (workspace !== "create" || totalObjects >= maxObjects) return;
    void perform("Importing part bundle…", async () => {
      const result = await window.studio.importPartBundle();
      if (result) await insertComponent(result.bundle, `Imported ${result.name}`);
    });
  }

  function insertSavedComponent(component: SavedComponent, linked = false) {
    if (!canEditSelection || totalObjects + component.objectCount > maxObjects) return;
    void perform(`Inserting ${component.name}…`, async () => {
      const current = await readSavedComponent(component.id);
      await insertComponent(current.bundle, linked ? `Inserted linked ${current.component.name}` : `Inserted ${current.component.name}`,
        linked ? current.component : undefined);
    });
  }

  function editAssetSource(component: SavedComponent) {
    if (assetDraft || !canEditSelection) return;
    void perform("Opening saved asset source…", async () => {
      const latest = await readSavedComponent(component.id);
      const { bundle } = latest;
      const design: Design = { revision: 0, objects: bundle.objects, ...(bundle.bundles.length ? { bundles: bundle.bundles } : {}) };
      const data = await loadDesignMeshes(design.objects, bundle.assets);
      setAssetDraft({
        component: latest.component, rootIds: bundle.objects.map(object => object.id),
        suspended: { project: printProject, meshes, history, otherHistories: new Map(otherHistories.current), saved, title, selection, recovered },
      });
      replace({ ...freshProject(), title: bundle.title, plate: bundle.plate, design, assets: bundle.assets }, data);
      setSelectedIds(design.objects.slice(0, 1).map(object => object.id));
      requestView("fit");
      setStatus(`Editing ${bundle.title} · revision ${latest.component.revision ?? 1}`);
    });
  }

  function restoreAssetProject(draft: NonNullable<typeof assetDraft>) {
    const { suspended } = draft;
    replace(suspended.project, suspended.meshes);
    setWorkspace("create");
    setRecovered(suspended.recovered);
    otherHistories.current = new Map(suspended.otherHistories);
    setHistory(suspended.history);
    setTitle(suspended.title);
    setSaved(suspended.saved);
    setSelectedIds(suspended.selection);
    setAssetDraft(undefined);
    requestView("fit");
  }

  function closeAssetSource() {
    if (!assetDraft || busyRef.current) return;
    if (history.current.revision && !window.confirm("Close the asset source editor and discard this draft?")) return;
    restoreAssetProject(assetDraft);
    setStatus("Closed the asset source editor.");
  }

  function publishAssetSource() {
    if (!assetDraft || busyRef.current) return;
    const draft = assetDraft;
    void perform("Publishing the saved asset source…", async () => {
      const objects = orderPublishedRoots(draft.rootIds, history.current.objects);
      const bundle = collectPartBundle(draft.component.name, printProject.plate, { ...history.current, objects },
        draft.rootIds, project.assets);
      const updated = await publishSavedComponent(draft.component, bundle);
      restoreAssetProject(draft);
      setSavedComponents(items => items.map(item => item.id === updated.id ? updated : item));
      setStatus(`Published ${updated.name} · revision ${updated.revision}.`);
    });
  }

  function refreshAssetCopies(assetId: string) {
    if (assetDraft || !canEditSelection || busyRef.current) return;
    void perform("Checking the saved asset source…", async () => {
      const { component, bundle } = await readSavedComponent(assetId);
      const revision = component.revision ?? 1;
      const plates = [plateWorkspace(printProject), ...(project.otherPlates ?? [])];
      const matching = plates.flatMap(item => item.design.objects).filter(object => object.componentLink?.assetId === assetId);
      const outdated = matching.filter(object => componentRevision(object.componentLink) < revision);
      if (!outdated.length) {
        setStatus(matching.length ? `${component.name} is up to date in this project.` : "This project has no linked instances of that asset.");
        return;
      }
      const template = instantiatePartBundle(bundle, project.plate.id, () => crypto.randomUUID());
      const targets = outdated.map(object => {
        const source = template.objects[object.componentLink!.slot];
        if (!source) throw new Error("The source no longer contains a matching component object.");
        return copyComponentSource(object, { ...source, componentLink: { ...object.componentLink!, revision } });
      });
      const rootCount = targets.reduce((total, object, index) =>
        total + designObjectCount([object]) - designObjectCount([outdated[index]]), totalObjects);
      if (rootCount > maxObjects) throw new Error("Refreshing would exceed the project’s object limit.");
      const usedAssets = new Set(targets.flatMap(objectAssetPaths));
      const assets = template.assets.filter(asset => usedAssets.has(asset.path));
      ensureAssetCapacity(...assets.map(asset => asset.bytes));
      const data = await loadDesignMeshes(targets, assets);
      const [oldFit, newFit] = await Promise.all([
        checkBuildPlate(outdated, plate, meshes),
        checkBuildPlate(targets, plate, { ...meshes, ...data }),
      ]);
      const nextObjects = targets.map((object, index) =>
        moveObjectBy(object, [0, 0, oldFit[index].min[2] - newFit[index].min[2]]));
      const changes = new Map<string, History>();
      for (const item of plates) {
        const id = item.plate.id;
        const changed = nextObjects.filter(object => object.plateId === id);
        if (!changed.length) continue;
        const previous = id === project.plate.id ? history : otherHistories.current.get(id) ?? initialHistory(item.design);
        changes.set(id, commit(previous, { op: "refresh-components", objects: changed }));
      }
      const active = changes.get(project.plate.id);
      if (active) {
        // This transaction already applies all affected plates using each instance’s own base.
        linkBaseline.current = { projectId: project.id, plateId: project.plate.id, design: active.current };
        setHistory(active);
      }
      for (const [id, next] of changes) if (id !== project.plate.id) otherHistories.current.set(id, next);
      setProject(previous => ({
        ...previous, assets: [...previous.assets, ...assets],
        otherPlates: previous.otherPlates?.map(item => {
          const next = changes.get(item.plate.id);
          return next ? { ...item, design: next.current } : item;
        }),
      }));
      setMeshes(previous => ({ ...previous, ...data }));
      setEditingMember(undefined);
      setRepair(null);
      setStatus(`Refreshed ${outdated.length} linked ${outdated.length === 1 ? "object" : "objects"} to revision ${revision}.`);
    });
  }

  function detachSelectedComponent() {
    if (!selected?.componentLink || busyRef.current) return;
    edit({ op: "update", object: detachComponentTree(selected, true) });
    setStatus(`${selected.name} is now independent.`);
  }

  function saveSelectedComponent(label: string) {
    if (assetDraft) return;
    if (!canEditSelection || !selection.length || comparison) return;
    void perform("Saving component to Assets…", async () => {
      const saved = await saveLocalComponent(collectPartBundle(label, project.plate, history.current, selection, project.assets));
      setSavedComponents(previous => [...previous, saved].sort((a, b) => a.name.localeCompare(b.name)));
      setStatus(`Saved ${saved.name} to Assets.`);
    });
  }

  function applyAssetMaterial(material: DesignMaterial) {
    if (!canEditSelection || !editableDesignSelection || !solidSelection.length || busyRef.current) return;
    const modified = solidSelection.map(object => applyDesignMaterial(object, material));
    if (modified.some((object, index) => object !== solidSelection[index])) {
      edit({ op: "update-many", objects: modified });
      setStatus(`Applied ${inspectionMaterials[material].label} to ${modified.length} ${modified.length === 1 ? "object" : "objects"}.`);
    }
  }

  function exportPartBundle() {
    if (workspace !== "create" || !selection.length || comparison) return;
    void perform("Exporting part bundle…", async () => {
      const title = groupSelection.length === 1 ? groupSelection[0].name : draftTitle;
      const bundle = collectPartBundle(title.trim() || "Part bundle", project.plate, history.current, selection, project.assets);
      const name = await window.studio.exportPartBundle(bundle);
      if (name) setStatus(`Exported ${name}`);
    });
  }

  function importModel(format: MeshFormat, practice?: NonNullable<ModelLesson["exported"]>) {
    if (totalObjects >= maxObjects) return;
    void perform("Importing model…", async () => {
      const result = await window.studio.importModel(format);
      if (!result) return;
      if (practice && (result.format !== "stl" || result.asset.bytes.length !== practice.bytes.length ||
          !result.asset.bytes.every((byte, index) => byte === practice.bytes[index]))) {
        throw new Error(`Choose the STL you exported in this lesson (${practice.name}).`);
      }
      const parts = result.format !== "stl" ? result.parts : await (async () => {
        const { asset } = result;
        const mesh = await parseMesh(asset.bytes);
        const name = asset.name.replace(/\.stl$/i, "").slice(0, 80) || "Imported model";
        const center: Vec3 = [plate[0] / 2, plate[1] / 2, mesh.dimensionsMm[2] / 2];
        return [{ name, asset, mesh, center }];
      })();
      if (practice && (parts.length !== 1 ||
          parts[0].mesh.dimensionsMm.some((size, axis) => Math.abs(size - practiceSize[axis]) > 0.001))) {
        throw new Error("The imported box must measure 40 × 24 × 26 mm along X, Y and Z. Return to the saved model, check its rotation and export it again.");
      }
      if (totalObjects + parts.length > maxObjects) throw new Error("This import would exceed the project's object limit.");
      const assets = parts.map(part => part.asset);
      ensureAssetCapacity(...assets.map(asset => asset.bytes));
      const imported: ObjectNode[] = parts.map(({ name, asset, mesh, center }) => ({
        id: crypto.randomUUID(), name, plateId: project.plate.id,
        source: { kind: "mesh", assetPath: asset.path, dimensionsMm: mesh.dimensionsMm },
        transform: { translationMm: center, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      }));
      setProject(previous => ({ ...previous, assets: [...previous.assets, ...assets] }));
      setMeshes(previous => ({ ...previous, ...Object.fromEntries(parts.map(part => [part.asset.path, part.mesh])) }));
      setHistory(previous => commit(previous, { op: "insert-many", objects: imported }));
      setChosen(imported[0].id);
      requestView("fit");
      const subject = imported.length === 1 ? imported[0].name : `${imported.length} objects`;
      setStatus(`Imported ${subject} · millimetres`);
      if (practice) setModelLesson(lesson => lesson?.step === "reimport" && lesson.exported === practice
        ? { ...lesson, step: "complete" } : lesson);
      if (result.format !== "stl" && result.warnings.length) setImportNotice(result.warnings.join(" "));
    });
  }
  function importSvg() {
    if (workspace !== "create" || totalObjects >= maxObjects) return;
    void perform("Reading SVG artwork…", async () => {
      const file = await window.studio.importSvg();
      if (!file) return;
      const profiles = parseSvgProfiles(file.text);
      if (totalObjects + profiles.regions.length > maxObjects) throw new Error("This SVG would exceed the project’s object limit.");
      setArtworkImport({ name: file.name, format: "SVG", profiles });
    });
  }

  function importRaster(format: RasterFormat) {
    if (workspace !== "create" || totalObjects >= maxObjects) return;
    void perform(`Tracing ${exchangeLabels[format]} artwork…`, async () => {
      const file = await window.studio.importRaster(format);
      if (!file) return;
      const { profiles, placement } = await openRaster(file.bytes, format);
      if (totalObjects + profiles.regions.length > maxObjects) throw new Error("This image would exceed the project’s object limit.");
      setArtworkImport({ name: file.name, format: format === "png" ? "PNG" : "JPG", profiles, placement });
    });
  }

  function importImageRelief(format: RasterFormat) {
    if (workspace !== "create" || totalObjects >= maxObjects) return;
    void perform("Reading image for relief…", async () => {
      const file = await window.studio.importRaster(format);
      if (!file) return;
      setReliefImport({ name: file.name, image: await openReliefRaster(file.bytes, format) });
    });
  }

  function finishImageRelief(map: ReliefMap, settings: ReliefSettings) {
    if (!reliefImport || busyRef.current || workspace !== "create" || totalObjects >= maxObjects) return;
    const draft = reliefImport;
    setReliefImport({ ...draft, failure: undefined });
    void perform("Creating image relief…", async () => {
      const [width, depth] = reliefFootprint(draft.image, settings.longestMm);
      const result = await createImageRelief(map, Math.max(0.1, width), Math.max(0.1, depth), settings.baseMm, settings.heightMm);
      const name = draft.name.replace(/\.(?:png|jpe?g)$/i, "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 68) || "Image";
      const assetPath = `assets/${crypto.randomUUID()}.stl`;
      const object: ObjectNode = { id: crypto.randomUUID(), name: `${name} relief`, plateId: project.plate.id,
        source: { kind: "mesh", assetPath, dimensionsMm: result.mesh.dimensionsMm },
        transform: { translationMm: [plate[0] / 2, plate[1] / 2, result.mesh.dimensionsMm[2] / 2],
          rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      };
      storeMeshAsset(assetPath, object.name, result);
      setRepair(null);
      setHistory(previous => commit(previous, { op: "insert", object }));
      setEditingMember(undefined);
      setPendingShape(undefined);
      setChosen(object.id);
      setReliefImport(undefined);
      requestView("fit");
      setStatus(`Created ${object.name}`);
    }, failure => setReliefImport({ ...draft, failure }));
  }

  function extrudeArtwork(depth: number) {
    if (!artworkImport || busyRef.current || workspace !== "create") return;
    const { name, profiles, placement, format } = artworkImport;
    if (totalObjects + profiles.regions.length > maxObjects) {
      setError("This artwork would exceed the project’s object limit.");
      return;
    }
    const label = name.replace(/\.(?:svg|png|jpe?g)$/i, "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 72) || `${format} extrusion`;
    const startX = placement?.[0] ?? (plate[0] - profiles.dimensionsMm[0]) / 2;
    const startY = placement?.[1] ?? (plate[1] - profiles.dimensionsMm[1]) / 2;
    const imported = profiles.regions.map(({ sketch, origin }, index): ObjectNode => {
      const { center } = sketchBounds(sketch.outline);
      return { id: crypto.randomUUID(), name: profiles.regions.length === 1 ? label : `${label} · ${index + 1}`,
        plateId: project.plate.id, source: { kind: "extrusion", sketch: { ...sketch, depth } },
        transform: { translationMm: [startX + origin[0] + center[0], startY + origin[1] + center[1], depth / 2],
          rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
    });
    edit({ op: "insert-many", objects: imported });
    setEditingMember(undefined);
    setPendingShape(undefined);
    setChosen(imported[0].id);
    setArtworkImport(undefined);
    requestView("fit");
    setStatus(`Extruded ${imported.length} ${format} ${imported.length === 1 ? "profile" : "profiles"}`);
  }

  function ensureAssetCapacity(...bytes: Uint8Array[]) {
    if (project.assets.length + bytes.length > maxAssets ||
        project.assets.reduce((sum, item) => sum + item.bytes.length, 0) +
        bytes.reduce((sum, value) => sum + value.byteLength, 0) > maxProjectAssetBytes) {
      throw new Error("This project has reached its model storage limit.");
    }
  }
  function openStudio(studio: "design" | "ai" | "print") {
    if (assetDraft || busyRef.current) return;
    if (studio === "print") { if (workspace === "create") changeWorkspace("prepare"); }
    else changeWorkspace("create");
    if (studio === "ai") {
      cancelNote();
      setTransformTool(undefined); setBoxSelect(false); setRuler(false); setFacePick(undefined); setPendingShape(undefined);
      setInspectedId(undefined); setEditingMember(undefined); setSculpt(undefined); setSimplifyDraft(undefined); setClearance(undefined);
    }
    setAiOpen(studio === "ai");
  }
  const aiEditableSelection = useMemo(() => selected && selection.length === 1 ? editablePlan(selected, history.current.objects, plate) : undefined,
    [selected, selection.length, plate]);
  function acceptAi(draft: AiPreview) {
    if (busyRef.current) return;
    const targets = (ai.source?.ids ?? []).flatMap(id => history.current.objects.find(item => item.id === id) ?? []);
    if (ai.source && targets.length !== ai.source.ids.length) { setError("The part you were changing is no longer in the project. Start again to add this as a new part."); return; }
    if (totalObjects + designObjectCount(draft.objects) - designObjectCount(targets) > maxObjects) {
      setError("This design would exceed the project’s object limit.");
      return;
    }
    void perform("Adding the design…", async () => {
      const all = { ...meshes, ...draft.meshes }, several = draft.objects.length > 1;
      let placed = draft.objects, note = "";
      if (several) {
        const fits = await checkBuildPlate(placed, plate, all);
        placed = layOutParts(placed.map((object, index) => ({ object, bounds: fits[index], flip: draft.flip[index] })), plate);
      }
      const others = objects.filter(object => !targets.includes(object));
      if (others.length && (several || !targets.length)) {
        const [fits, obstacles] = await Promise.all([checkBuildPlate(placed, plate, all), checkBuildPlate(others, plate, meshes)]);
        try {
          const offset = linkedPlacementOffset(fits, obstacles, plate, 0);
          placed = placed.map(object => moveObjectBy(object, offset));
        } catch { note = " There was no free space, so it overlaps another object. Move it before printing."; }
      }
      if (several && !note && (await checkBuildPlate(placed, plate, all)).some(fit => fit.exceeds.some(Boolean))) {
        note = " The parts do not all fit on this plate together. Move some to another plate before printing.";
      }
      for (const object of placed) requirePlacement(object.transform.translationMm);
      const target = targets.length === 1 && !several ? targets[0] : undefined;
      const { opacityPercent, designMaterial } = targets[0] ?? {};
      const added = placed.map((object): ObjectNode => ({ ...object, ...(target ? { id: target.id, name: target.name } : {}),
        ...(opacityPercent === undefined ? {} : { opacityPercent }), ...(designMaterial ? { designMaterial } : {}) }));
      for (const { path, name, bytes, mesh } of draft.assets) storeMeshAsset(path, name, { bytes, mesh });
      setHistory(commit(history, target ? { op: "update", object: added[0] } : targets.length
        ? { op: "replace-objects", removeIds: targets.map(object => object.id), objects: added }
        : several ? { op: "insert-many", objects: added } : { op: "insert", object: added[0] }));
      ai.reset();
      setAiOpen(false);
      // With nothing chosen, the view shows every part.
      setChosen(several ? null : added[0].id);
      requestView("fit");
      const what = several ? draft.plan.title : added[0].name;
      setStatus(targets.length ? `Updated ${what}. Undo brings the old version back.${note}`
        : `Added ${what}.${note || (several ? ` Its ${added.length} parts lie side by side for printing. See it for real shows them together.` : " Change it here, or open Print Studio.")}`);
    });
  }
  function changeWorkspace(next: Workspace) {
    if (assetDraft || workspace === next) return;
    setEdgeEditor(undefined);
    setLoftEditor(undefined);
    setSketchEditor(undefined);
    setFaceSketch(undefined);
    setLinkedPatternEditor(undefined);
    setPartEditor(undefined);
    setRevolveEditor(undefined);
    setSweepEditor(undefined);
    setEditingMember(undefined);
    cancelNote();
    if (next !== "create" && selection.length > 1) setChosen(chosen);
    setBoxSelect(false);
    setRuler(false);
    setFacePick(undefined);
    setPendingShape(undefined);
    setWorkspace(next);
    setRepair(null);
    if (next === "prepare" && (!selected || selected.role === "hole") && solids[0]) setChosen(solids[0].id);
  }
  function repairSelection(extended = false) {
    if (!selected || selected.locked || selected.group || selected.source.kind !== "mesh" || !selectedMesh) return;
    const current = selected.source;
    void perform("Preparing a repair preview…", async () => {
      if ((current.repairInputs?.length ?? 0) >= maxRepairSteps) {
        throw new Error("This object reached its repair history limit.");
      }
      const result = await previewRepair(selected, selectedMesh, extended);
      if (!result) {
        setStatus("No supported automatic repair was found.");
        return;
      }
      const path = `assets/${crypto.randomUUID()}.stl`;
      const asset = { path, name: `${selected.name} repaired.stl`, bytes: result.bytes };
      ensureAssetCapacity(asset.bytes);
      const { rotation, scale, translationMm } = selected.transform;
      const sourceScale = new Vector3(...scale);
      if (selected.transform.mirroredX) sourceScale.x *= -1;
      const shift = new Vector3(...result.centerShiftMm).multiply(sourceScale)
        .applyQuaternion(new Quaternion(...rotation));
      const shiftedPosition = new Vector3(...translationMm).add(shift).toArray();
      requirePlacement(shiftedPosition);
      const object: ObjectNode = { ...selected,
        source: { ...current, dabbleRecipe: undefined, meshPattern: undefined, meshShell: undefined, assetPath: path, dimensionsMm: result.mesh.dimensionsMm,
          repairInputs: [...(current.repairInputs ?? []), current.assetPath] },
        transform: { ...selected.transform, translationMm: shiftedPosition },
      };
      setRepair({ original: selected, object, asset, result, showAfter: true });
      setStatus("Compare the original and repaired model before applying.");
    });
  }
  function applyRepair() {
    if (!activeRepair || busyRef.current) return;
    const { asset, object, result } = activeRepair;
    setProject(previous => ({ ...previous, assets: [...previous.assets, asset] }));
    setMeshes(previous => ({ ...previous, [asset.path]: result.mesh }));
    edit({ op: "update", object });
    setStatus("Repair applied. Your original model is preserved.");
  }
  function combineSelection(mode: BooleanMode) {
    const tool = objects.find(object => object.id === booleanTool);
    if (!selected || selected.locked || selected.group || !tool || tool.locked || tool.group || tool === selected) return;
    void perform("Combining closed solids…", async () => {
      const result = await buildBoolean(mode, [selected, tool], meshes);
      const path = () => `assets/${crypto.randomUUID()}.stl`;
      const originals = result.operands.map((bytes, index) => ({
        path: path(), name: `${[selected, tool][index].name} operand.stl`, bytes,
      }));
      const inputs = [...new Set([...[selected, tool].flatMap(object => assetPaths(object.source)),
        ...originals.map(asset => asset.path)])];
      if (inputs.length > maxRepairSteps) throw new Error("The result would exceed the project’s stored geometry history limit.");
      ensureAssetCapacity(result.bytes, ...result.operands);
      requirePlacement(result.centerMm);
      const name = { union: "Union", difference: "Difference", intersection: "Intersection" }[mode];
      const resultPath = path();
      const object: ObjectNode = { ...selected, name,
        source: { kind: "mesh", assetPath: resultPath, dimensionsMm: result.mesh.dimensionsMm, constructionInputs: inputs },
        transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      };
      const asset = { path: resultPath, name: `${name}.stl`, bytes: result.bytes };
      setProject(previous => ({ ...previous, assets: [...previous.assets, ...originals, asset] }));
      setMeshes(previous => ({ ...previous, [asset.path]: result.mesh }));
      setHistory(previous => commit(previous, { op: "combine", object, toolId: tool.id }));
      setBooleanTool("");
      setStatus(`${name} created · ${units.format(result.volumeMm3)} mm³`);
    });
  }
  function storeMeshAsset(assetPath: string, name: string, result: { bytes: Uint8Array; mesh: MeshData }) {
    ensureAssetCapacity(result.bytes);
    const asset = { path: assetPath, name: `${name}.stl`, bytes: result.bytes };
    setProject(previous => ({ ...previous, assets: [...previous.assets, asset] }));
    setMeshes(previous => ({ ...previous, [assetPath]: result.mesh }));
  }

  function addStarter(preset: typeof starterPresets[number]) {
    if (busyRef.current || totalObjects + preset.members.length + 1 > maxObjects) return;
    void perform(`Building ${preset.name}…`, async () => {
      const members = instantiateStarter(preset, printProject, () => crypto.randomUUID());
      const result = await buildGroup(members, {});
      requirePlacement(result.centerMm);
      const assetPath = `assets/${crypto.randomUUID()}.stl`;
      const object: ObjectNode = { id: crypto.randomUUID(), name: preset.name, plateId: project.plate.id,
        source: { kind: "mesh", assetPath, dimensionsMm: result.mesh.dimensionsMm },
        transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        group: { members, centerMm: result.centerMm },
      };
      storeMeshAsset(assetPath, preset.name, result);
      setHistory(previous => commit(previous, { op: "insert", object }));
      setChosen(object.id);
      setStatus(`Added ${preset.name}. Select a group member to edit it.`);
      if (!objects.length) requestView("fit");
    });
  }

  function createGroup(operation: Exclude<GroupOperation, "bundle">) {
    const intersect = operation === "intersection";
    if (intersect ? !canIntersect : !canGroup) return;
    void perform(intersect ? "Building editable intersection…" : "Building editable group…", async () => {
      const members = groupSelection.map(object => object.color || object.role === "hole" ? object :
        { ...object, color: defaultDesignColor(visibleObjects.indexOf(object)) });
      const result = await buildGroup(members, meshes, operation);
      const assetPath = `assets/${crypto.randomUUID()}.stl`;
      requirePlacement(result.centerMm);
      const name = intersect ? "Intersect group" : "Union group";
      const object: ObjectNode = { id: crypto.randomUUID(), name, plateId: project.plate.id,
        source: { kind: "mesh", assetPath, dimensionsMm: result.mesh.dimensionsMm },
        transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        group: { members, centerMm: result.centerMm, ...(intersect ? { operation: "intersection" as const } : {}) },
      };
      storeMeshAsset(assetPath, name, result);
      setHistory(previous => commit(previous, { op: "replace-objects", removeIds: selection, objects: [object] }));
      setEditingMember(undefined);
      setChosen(object.id);
      setStatus(intersect ? "Intersection created. Select a member to edit its original shape." :
        "Group created. Select a member to edit its original shape.");
    });
  }

  function setGroupColorMode(useMembers: boolean) {
    if (!selected?.group || !editableDesignSelection || busyRef.current) return;
    const { colorMode, ...object } = selected;
    if (!useMembers) {
      edit({ op: "update", object });
      return;
    }
    const colored: ObjectNode = { ...object, colorMode: "members" };
    if (selectedMesh?.groupFaceMembers) {
      edit({ op: "update", object: colored });
      return;
    }
    // Projects saved before face ownership was recorded need one updated group mesh.
    const { members } = selected.group;
    void perform("Preparing group colors…", async () => {
      const result = await buildGroup(members, meshes, selected.group?.operation, selected.group?.finish);
      const assetPath = `assets/${crypto.randomUUID()}.stl`;
      const updated = replaceGroupMesh(colored, members, result.centerMm, assetPath, result.mesh.dimensionsMm);
      requirePlacement(updated.transform.translationMm);
      storeMeshAsset(assetPath, object.name, result);
      setHistory(previous => commit(previous, { op: "update", object: updated }));
      setStatus("Group displays member colors");
    });
  }

  function requireMemberTransform(object: ObjectNode) {
    requirePlacement(object.transform.translationMm);
    if (object.transform.scale.some(value => !Number.isFinite(value) || value < 0.001 || value > 100) ||
        object.transform.shear?.some(value => !Number.isFinite(value) || Math.abs(value) > maxShear)) {
      throw new Error("This member is outside the supported size range. Adjust the group size first.");
    }
  }

  function updateGroupMember(next: ObjectNode, refreshMemberMesh = false) {
    const placedParent = placedMemberPath.at(-2);
    if (!selected?.group || !member || !editMember || !placedParent || next.id !== member.id || busyRef.current) return;
    const changesGeometry = refreshMemberMesh || memberPath.slice(0, -1).some(node => node.linkedPattern) || next.transform !== editMember.transform ||
      next.source !== editMember.source || next.role !== editMember.role;
    const replacement = next.transform === editMember.transform ? { ...next, transform: member.transform } : memberInGroup(placedParent, next);
    if (!changesGeometry) {
      const root = memberPath.slice(0, -1).reduceRight((result, parent) => replaceMember(parent, result), replacement);
      edit({ op: "update", object: root });
      return;
    }
    void perform("Updating editable groups…", () => rebuildEditedMember(replacement, refreshMemberMesh),
      () => setMemberEditReset(previous => previous + 1));
  }

  async function rebuildEditedMember(replacement: ObjectNode, refreshMemberMesh: boolean,
    assets: ModelAsset[] = [], newMeshes: Record<string, MeshData> = {}, originalPath = memberPath) {
    requireMemberTransform(replacement);
    const rebuild = async (group: ObjectNode) => {
      const sourceMembers = group.group!.members;
      const members = group.linkedPattern ? linkedPatternMembers(sourceMembers[0], group.linkedPattern, sourceMembers, () => crypto.randomUUID()) : sourceMembers;
      const result = await buildGroup(members, { ...meshes, ...newMeshes }, group.group?.operation, group.group?.finish);
      const path = `assets/${crypto.randomUUID()}.stl`;
      const moved = replaceGroupMesh(group, members, result.centerMm, path, result.mesh.dimensionsMm);
      const updated = { ...moved, layoutGuides: rebaseGuides(group, moved) };
      requireMemberTransform(updated);
      assets.push({ path, name: `${group.name}.stl`, bytes: result.bytes });
      newMeshes[path] = result.mesh;
      return updated;
    };
    const updatedMember = refreshMemberMesh ? await rebuild(replacement) : replacement;
    const root = await rebuildGroupPath(originalPath, updatedMember, rebuild);
    ensureAssetCapacity(...assets.map(asset => asset.bytes));
    setProject(previous => ({ ...previous, assets: [...previous.assets, ...assets] }));
    setMeshes(previous => ({ ...previous, ...newMeshes }));
    setHistory(previous => commit(previous, { op: "update", object: root }));
    setStatus(`Updated ${replacement.name}`);
  }

  function beginDabbleRecipe(object: ObjectNode, member = false) {
    if (object.source.kind !== "mesh" || !object.source.dabbleRecipe || !editableDesignSelection || busyRef.current) return;
    setDabbleEditor({ recipe: object.source.dabbleRecipe, object, member });
  }

  async function editDabbleRecipe(recipe: DabbleRecipe) {
    if (!dabbleEditor || busyRef.current || !editableDesignSelection) return "The object is unavailable for editing.";
    const object = dabbleEditor.member ? editMember : selected;
    const parent = dabbleEditor.member ? placedMemberPath.at(-2) : undefined;
    const original = dabbleEditor.recipe;
    if (!object || object.id !== dabbleEditor.object.id || object.source.kind !== "mesh" ||
        object.source.dabbleRecipe !== original || (dabbleEditor.member && !parent)) return "The object changed while editing.";
    if (JSON.stringify(recipe) === JSON.stringify(original)) {
      setDabbleEditor(undefined);
      return;
    }
    const source = object.source;
    let issue: string | undefined;
    await perform("Rebuilding DabbleCAD shape…", async () => {
      const rebuildSketch = recipe.sketch !== undefined && (recipe.params.mode !== original.params.mode ||
        JSON.stringify(recipe.sketch.items) !== JSON.stringify(original.sketch?.items));
      const { bytes, mesh, recipe: rebuilt } = await (recipe.systemFontSha256
        ? window.studio.regenerateDabbleText(recipe) : regenerateDabbleRecipe(recipe, rebuildSketch));
      const path = `assets/${crypto.randomUUID()}.stl`;
      const offsetZ = (mesh.dimensionsMm[2] - source.dimensionsMm[2]) / 2;
      const translationMm = new Vector3(0, 0, offsetZ).applyMatrix4(designMatrix(object.transform)).toArray();
      requirePlacement(translationMm);
      const asset = { path, name: `${object.name}.stl`.slice(0, 256), bytes };
      const next: ObjectNode = { ...object, transform: { ...object.transform, translationMm },
        source: { ...source, assetPath: path, dimensionsMm: mesh.dimensionsMm, dabbleRecipe: rebuilt } };
      if (parent) {
        await rebuildEditedMember(memberInGroup(parent, next), false, [asset], { [path]: mesh });
      } else {
        ensureAssetCapacity(bytes);
        setProject(previous => ({ ...previous, assets: [...previous.assets, asset] }));
        setMeshes(previous => ({ ...previous, [path]: mesh }));
        setHistory(previous => commit(previous, { op: "update", object: next }));
        setStatus(`Updated ${object.name}`);
      }
      setDabbleEditor(undefined);
    }, message => { issue = message; setError(""); });
    return issue;
  }

  function updateLegacyFinish(finish: SolidFinish, nested = false) {
    const target = nested ? editMember : selected;
    if (!target?.group?.finish || !editableDesignSelection || busyRef.current) return;
    const changed = { ...target, group: { ...target.group, finish } };
    if (nested) {
      updateGroupMember(changed, true);
      return;
    }
    void perform("Rebuilding edge treatments…", async () => {
      const { members, operation } = changed.group;
      const result = await buildGroup(members, meshes, operation, finish);
      const assetPath = `assets/${crypto.randomUUID()}.stl`;
      const object = replaceGroupMesh(changed, members, result.centerMm, assetPath, result.mesh.dimensionsMm);
      requireMemberTransform(object);
      storeMeshAsset(assetPath, object.name, result);
      setHistory(previous => commit(previous, { op: "update", object }));
      setStatus(`Updated edge treatments on ${object.name}`);
    }, () => setMemberEditReset(previous => previous + 1));
  }

  function setMemberGroupColorMode(useMembers: boolean) {
    if (!editMember?.group || editMember.source.kind !== "mesh") return;
    const { colorMode, ...rest } = editMember;
    const next: ObjectNode = useMembers ? { ...rest, colorMode: "members" } : rest;
    updateGroupMember(next, useMembers && !meshes[editMember.source.assetPath]?.groupFaceMembers);
  }

  function ungroup() {
    if (!selected?.group || busyRef.current) return;
    try {
      const liveIds = new Set([history.current, ...(project.otherPlates ?? []).map(item => item.design)]
        .flatMap(design => design.objects.map(object => object.id)));
      const restored = selected.group.members.map(member => {
        const restored = memberOnPlate(selected, member);
        const object = selected.role === "hole" && selected.group?.members.length === 1 ? setHole(restored, true) : restored;
        requireMemberTransform(object);
        return liveIds.has(object.id) ? { ...object, id: crypto.randomUUID() } : object;
      });
      setError("");
      const ids = new Map(selected.group.members.map((member, index) => [member.id, restored[index].id]));
      const bundles = selected.group.bundles && remapBundles(selected.group.bundles, ids, () => crypto.randomUUID());
      edit({ op: "replace-objects", removeIds: [selected.id], objects: restored, bundles });
      setEditingMember(undefined);
      setSelectedIds(restored.map(object => object.id));
      setStatus(selected.group.operation === "bundle" ? "Bundle released. Its original members are editable." :
        "Ungrouped. The original solids and holes are editable.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "The group could not be separated.");
    }
  }

  function scanSupports() {
    if (!selected) return;
    void perform("Checking downward-facing surfaces…", async () => {
      const report = await checkOverhang(selected, supportAngle, selectedMesh);
      setEdgeIssue(null);
      setSupportScan({ object: selected, angle: supportAngle, report });
      setStatus(report.faces ? "Overhangs highlighted in the viewport." : "No overhangs found at this angle.");
    });
  }
  function placeSelection(placement: Placement) {
    if (!selected || selected.locked) return;
    void perform(placement === "lay-flat" ? "Finding a flat face…" : "Moving model…", async () => {
      const transform = await adjustPlacement(selected, plate, placement, selectedMesh);
      const initial = selected.transform;
      const unchanged = transform.translationMm.every((value, index) => Math.abs(value - initial.translationMm[index]) < 0.000001) &&
        Math.abs(new Quaternion(...transform.rotation).dot(new Quaternion(...initial.rotation))) > 0.99999999;
      if (unchanged) { setStatus("The model is already in that position."); return; }
      setRepair(null);
      setHistory(previous => commit(previous, { op: "update", object: { ...selected, transform } }));
      setStatus(placement === "center" ? "Centered on the plate" : placement === "drop" ? "Placed on the plate" : "Orientation updated");
    });
  }
  function refreshEngine() {
    void perform("Checking the local slicer…", async () => { setEngine(await window.studio.printEngine(printSettings.printer)); });
  }
  function configureSlicer(type: "engine" | "profiles") {
    void perform(`Locating ${slicerName} files…`, async () => {
      setEngine(await (type === "profiles" ? window.studio.choosePrintProfiles(printSettings.printer) : window.studio.choosePrintEngine(printSettings.printer)));
    });
  }
  function updatePrintSettings(settings: PrintSettings) {
    if (!busyRef.current) setProject(previous => ({ ...previous, printSetup: settings }));
  }
  function prepareForPrinter() {
    if (!printPrinter) return;
    if (plate.some((value, index) => value !== printPrinter.bounds[index])) {
      edit({ op: "plate-size", sizeMm: [...printPrinter.bounds] });
    }
    changeWorkspace("prepare");
    setStatus(`Build space set to ${printPrinter.label}`);
  }
  function prepareForResin() {
    if (plate.some((value, index) => value !== resinProfile.bounds[index])) {
      edit({ op: "plate-size", sizeMm: [...resinProfile.bounds] });
    }
    changeWorkspace("prepare");
    setStatus(`Build space set to ${resinProfile.printer}`);
  }
  function updateResin(patch: Partial<ResinPlateSetup>) {
    if (busyRef.current) return;
    setProject(previous => ({ ...previous, resinSetup: { ...(previous.resinSetup ?? defaultResinSetup), ...patch } }));
  }
  function updateHollowing(next: HollowDraft) { updateResin({ hollow: next }); }
  function placeDrain(hit: SurfacePick) {
    const model = objects.find(object => object.id === hit.id);
    if (!placingDrain || busyRef.current || !model || hollowDraft.drains.length >= maxResinDrains) return;
    updateHollowing({ ...hollowDraft, drains: [...hollowDraft.drains, {
      id: crypto.randomUUID(), objectId: model.id, sourceKey: resinSourceKey(model.source), point: hit.point, outward: hit.outward,
      diameterMm: drainDiameter.initial, depthMm: Math.max(drainDepth.initial, hollowDraft.wallMm + 1),
    }] });
    setPlacingOn(undefined);
    setStatus(`Drain hole placed on ${model.name}`);
  }
  function sliceResin() {
    if (busyRef.current || !resinEngine?.ready || resinIssue || checkingResinFit) return;
    const id = crypto.randomUUID();
    cancelledSlice.current = false;
    setResinJob(id);
    if (currentResin) void window.studio.discardResin(currentResin.id).catch(() => undefined);
    setResinResult(null);
    void perform("Preparing resin model geometry…", async () => {
      try {
        const parts = await buildSliceParts(objects, meshes);
        if (cancelledSlice.current) { setStatus("Resin slicing cancelled."); return; }
        setBusy("Slicing resin plate with PrusaSlicer…");
        const result = await window.studio.sliceResin({ id, parts, supports: resinSupports, format: resinFormat,
          ...(resinExposure ? { exposure: resinExposure } : {}),
          ...(hollowDraft.active ? { hollowing: { wallMm: hollowDraft.wallMm, drains: resinDrains } } : {}) });
        if ("cancelled" in result || cancelledSlice.current) {
          if (!("cancelled" in result)) await window.studio.discardResin(id);
          setStatus("Resin slicing cancelled.");
          return;
        }
        setResinResult({ summary: result, projectId: project.id, plateId: project.plate.id,
          design: history.current, supports: resinSupports, draft: hollowDraft, exposure: resinExposure });
        setResinLayer(1);
        setStatus(`Resin preview ready · ${result.layers} layers`);
      } finally { setResinJob(null); }
    });
  }
  function cancelResin() {
    if (!resinJob || cancelledSlice.current) return;
    cancelledSlice.current = true;
    setBusy("Cancelling resin slice…");
    void window.studio.cancelResin(resinJob).catch(() => undefined);
  }
  function saveResin() {
    if (!currentResin || placingDrain) return;
    void perform(`Exporting .${resinProfiles[currentResin.format].extension} file…`, async () => {
      const name = await window.studio.exportResin(currentResin.id, plates.length > 1 ? `${draftTitle} – ${project.plate.title}` : draftTitle);
      if (name) setStatus(`Exported ${name}`);
    });
  }
  function sliceCurrent(packageForBambu = false) {
    packageForBambu ||= multicolor && !vendorOffline && !aceOffline;
    if (busyRef.current || customEditor || !engine?.ready || !printPrinter || checkIssue || scanning || fits.length !== objects.length) return;
    const id = crypto.randomUUID();
    cancelledSlice.current = false;
    setSliceJob(id);
    if (!packageForBambu) setPrintResult(null);
    void perform("Preparing model geometry…", async () => {
      try {
        const parts = await buildSliceParts(objects, meshes);
        if (cancelledSlice.current) { setStatus("Slicing cancelled."); return; }
        setBusy(packageForBambu ? "Preparing a connected print preview…" : "Generating the layer preview…");
        const result = await window.studio.slicePlate({ id, plateTitle: project.plate.title, settings: printSettings, parts, objectIds: objects.map(object => object.id), packageForBambu,
          ...(prusa ? { prusaTools: objects.map(object => printSettings.prusaAssignments?.[object.id] ?? 0) }
            : { ...(multicolor ? { objectColors: assignments, channelPalette: activeSwatches } : { materialChannel: activeSwatches[0] }),
              filamentProfileIds }) });
        if ("cancelled" in result || cancelledSlice.current) {
          setStatus("Slicing cancelled.");
          return;
        }
        setPrintResult({ summary: result, key: printKey, design: history.current });
        setStatus(`${result.partial ? "Partial toolpath" : "Preview ready"} · ${result.layers} layers`);
      } finally { setSliceJob(null); }
    });
  }
  function cancelPrint() {
    if (!sliceJob || cancelledSlice.current) return;
    cancelledSlice.current = true;
    setBusy("Cancelling…");
    void window.studio.cancelSlice(sliceJob).catch(() => {});
  }
  function savePrint() {
    if (!readySlice || readySlice.partial) return;
    void perform("Exporting G-code…", async () => {
      const name = await window.studio.exportGcode(readySlice.id, plates.length > 1 ? `${draftTitle} – ${project.plate.title}` : draftTitle);
      if (name) setStatus(`Exported ${name}`);
    });
  }
  function sendToBambu(request: HandoffRequest, finish: (result: HandoffResult) => void) {
    if (!readySlice || readySlice.id !== request.sliceId || readySlice.partial) return;
    void perform("Preparing Bambu Connect handoff…", async () => {
      const result = await window.studio.reviewBambuHandoff(request);
      finish(result);
      if (result.state === "handed-off") setStatus("Handed off to Bambu Connect");
    });
  }
  function exportModel(format: MeshFormat, practice?: { lesson: ModelLesson; box: ObjectNode }) {
    const models = practice ? [practice.box] : solids;
    if (!models.length || comparison) return;
    void perform(`Building ${exchangeLabels[format]}…`, async () => {
      const model = await buildModel(format, models, meshes);
      const name = await window.studio.exportModel(format, model, title);
      if (!name) return;
      setStatus(`Exported ${name}`);
      if (practice) setModelLesson(lesson => lesson === practice.lesson
        ? { ...lesson, step: "reimport", exported: { name, bytes: model } } : lesson);
    });
  }
  const drawingObjects = solids.filter(object => !object.hidden && (!selection.length || selection.includes(object.id)));
  function exportDrawing(options: DrawingSheetOptions) {
    setDrawingSheet(false);
    if (workspace !== "create" || comparison || !drawingObjects.length) return;
    void perform("Building dimensioned drawing…", async () => {
      const bytes = await buildDrawingSheet(options, drawingObjects, meshes);
      const name = await window.studio.exportModel("pdf", bytes, options.title);
      if (name) setStatus(`Exported ${name}`);
    });
  }
  const previewObjects = visibleObjects.filter(object => object.role !== "hole");
  function openExplodedView() {
    if (workspace !== "create" || comparison || busyRef.current) return;
    const chosenSolids = groupSelection.filter(object => !object.hidden && object.role !== "hole");
    const assembled = explodedPartCount(chosenSolids) > 1 ? chosenSolids : previewObjects;
    if (explodedPartCount(assembled) < 2) return;
    void perform("Preparing exploded view…", async () => {
      const parts = explodedSources(assembled);
      const bounds = await checkBuildPlate(parts, stagePlate, meshes);
      if (bounds.some(part => [...part.min, ...part.max].some(value => !Number.isFinite(value)))) {
        throw new Error("An assembly part has no usable bounds.");
      }
      setExplodedDraft({ assembled, parts, bounds, meshes, plate: stagePlate, diameter: roundBed });
    });
  }
  function openShowcase() {
    if (workspace !== "create" || comparison || busyRef.current) return;
    const draft = aiActive ? ai.preview : undefined;
    const shown = draft ? draft.objects : previewObjects;
    if (!shown.length) return;
    void perform("Getting your design ready to view…", async () =>
      setShowcase(await prepareShowcase(draft?.plan.title ?? (draftTitle.trim() || "Design"), shown, draft ? aiMeshes : meshes, stagePlate)));
  }
  function openTurntable() {
    if (workspace !== "create" || comparison || !previewObjects.length || busyRef.current) return;
    try {
      if (!previewRef.current) throw new Error("The 3D viewport is unavailable.");
      setError("");
      setTurntableDraft({ view: previewRef.current.turntable(previewObjects.map(object => object.id)) });
    } catch (error) { setError((error as Error).message); }
  }
  function saveTurntable(duration: number, progress: (fraction: number) => void) {
    if (!turntableDraft) return;
    setTurntableDraft({ view: turntableDraft.view });
    void perform("Rendering turntable video…", async () => {
      const bytes = await turntableDraft.view.encode(duration, progress);
      const name = await window.studio.exportModel("webm", bytes, `${draftTitle.trim() || "Design"}-turntable`);
      if (name) setStatus(`Exported ${name}`);
    }, failure => { setTurntableDraft({ view: turntableDraft.view, failure }); setError(""); });
  }
  function exportPreview(format: RasterFormat) {
    if (workspace !== "create" || comparison || !previewObjects.length) return;
    void perform(`Rendering 3D preview ${exchangeLabels[format]}…`, async () => {
      if (!previewRef.current) throw new Error("The 3D viewport is unavailable.");
      const bytes = await previewRef.current.capture(format, previewObjects.map(object => object.id));
      const name = await window.studio.exportModel(format, bytes, `${draftTitle.trim() || "Design"}-3d-preview`);
      if (name) setStatus(`Exported ${name}`);
    });
  }

  function exportRasterArtwork(format: RasterFormat) {
    if (workspace !== "create" || !solids.length || comparison) return;
    void perform(`Building ${exchangeLabels[format]} silhouette…`, async () => {
      const surface = await buildModel("stl", solids, meshes);
      const name = await window.studio.exportModel(format, await exportRaster(surface, format), title);
      if (name) setStatus(`Exported ${name}`);
    });
  }
  function exportSelectedSvg() {
    if (workspace !== "create" || !canExportSvg) return;
    void perform("Building SVG from selected sketches…", async () => {
      const name = await window.studio.exportModel("svg", exportSketchSvg(svgSelection), draftTitle);
      if (name) setStatus(`Exported ${name}`);
    });
  }
  function revert(isRedo: boolean) {
    if (busyRef.current) return;
    cancelNote();
    setRepair(null);
    const next = isRedo ? redo(history) : undo(history);
    if (workspace === "create" && next.duplicate !== history.duplicate) {
      if (next.duplicate) setChosen(next.duplicate.copyId);
      else if (history.duplicate) setChosen(history.duplicate.sourceId);
    }
    setHistory(next);
    setStatus(isRedo ? "Redid last edit" : "Undid last edit");
  }
  useEffect(() => {
    const onClipboard = (event: ClipboardEvent) => {
      if (event.defaultPrevented || aiActive || !canEditSelection || busyRef.current || document.querySelector("dialog[open]") ||
          isTextEditing(event.target) || window.getSelection()?.isCollapsed === false) return;
      if (event.type === "paste") {
        if (!canPaste) return;
        event.preventDefault();
        pasteDesignSelection();
      } else if (selection.length && (event.type !== "cut" || editableDesignSelection)) {
        event.preventDefault();
        copyDesignSelection(event.type === "cut");
      }
    };
    window.addEventListener("copy", onClipboard);
    window.addEventListener("cut", onClipboard);
    window.addEventListener("paste", onClipboard);
    return () => {
      window.removeEventListener("copy", onClipboard);
      window.removeEventListener("cut", onClipboard);
      window.removeEventListener("paste", onClipboard);
    };
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || intent || artworkImport || reliefImport || animationOpen || drawingSheet || busyRef.current) return;
      const key = event.key.toLowerCase();
      if (key === "escape" && (activeClearance || activeSculpt || activeSimplify || inspecting || placingShape || activeBoxSelect || activeRuler || brushingFaces || pickingFace || pickingNote || noteDraft)) {
        event.preventDefault();
        if (activeClearance) setClearance(undefined);
        else if (activeSculpt) setSculpt(undefined);
        else if (activeSimplify) setSimplifyDraft(undefined);
        else if (inspecting) setInspectedId(undefined);
        else if (pickingNote) cancelNotePlacement();
        else if (noteDraft) cancelNote();
        else if (placingShape) setPendingShape(undefined);
        else if (activeRuler) setRuler(false);
        else if (brushingFaces || pickingFace) setFacePick(undefined);
        else setBoxSelect(false);
        setError("");
        return;
      }
      // An open dialog owns the keyboard. Shortcuts must not change the design behind it.
      if (document.querySelector("dialog[open]")) return;
      if (aiActive && !event.metaKey && !event.ctrlKey && event.key.toLowerCase() !== "f") return;
      const typing = isTextEditing(event.target);
      if (event.metaKey || event.ctrlKey) {
        if (key === "s") { event.preventDefault(); save(event.shiftKey); }
        if (key === "o") { event.preventDefault(); openOrNew("open"); }
        if (key === "z" && !typing) { event.preventDefault(); revert(event.shiftKey); }
        if (key === "d" && !typing && workspace === "create" && !aiActive && selected && selection.length === 1 &&
            !event.repeat) {
          event.preventDefault();
          duplicateSelection(event.shiftKey ? "in-place" : duplicateStep ? "repeat" : "beside");
        }
        if (key === "b" && !typing && workspace === "create" && !aiActive && !event.altKey && !event.repeat) {
          const action = event.shiftKey ? canUnbundle && unbundleSelection : canBundle && bundleSelection;
          if (action) { event.preventDefault(); action(); }
        }
        if (key === "y" && !typing) { event.preventDefault(); revert(true); }
      } else if (!typing) {
        if ((key === "delete" || key === "backspace") && selection.length) {
          if (canEditSelection) { event.preventDefault(); deleteDesignSelection(); }
          else if (workspace !== "create" && selection.length === 1) { event.preventDefault(); remove(); }
        }
        if (key === "t" && !event.altKey && !event.repeat && canToggleTransparency && !pendingShape) {
          event.preventDefault();
          toggleSelectionTransparency();
        }
        if (key === "f") { event.preventDefault(); requestView("fit"); }
        if (key === "u" && workspace === "create" && !placingShape && !event.repeat) {
          event.preventDefault();
          toggleRuler();
        }
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  });

  function rename(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const name = title.trim() || "Untitled project";
    setTitle(name);
    if (name !== project.title) setProject(previous => ({ ...previous, title: name }));
  }

  function startModelLesson() {
    setAssetPanel(false);
    setModelLesson({ projectId: project.id, plateId: project.plate.id, step: "add" });
    setLessonChoice("model");
  }

  function renderMountingLesson() {
    const active = mountingLesson?.projectId === project.id && mountingLesson.plateId === project.plate.id;
    const stock = active && objects.find(object => object.id === mountingLesson.stockId);
    const holes = stock ? [...designTree([stock])].filter(object => object.name === "Through cut" && object.role === "hole").length : 0;
    const step = !stock ? 1 : holes === 0 ? 2 : holes === 1 ? 3 : 4;
    const descriptions = [
      "Start a rectangle sketch. Use 60 mm width, 40 mm length and 5 mm extrusion depth, then extrude the plate.",
      "Choose Sketch on face, then click the top of the plate. Choose Circle, snap near the centre, enter Centre X 15 and Centre Y 20, and type diameter 8. Choose Cut to opposite face and apply.",
      "Sketch on the top face again. Use Centre X 45 and Centre Y 20 with the same 8 mm diameter, then cut to the opposite face.",
      "Both through-cuts are editable. Save the project and reopen it to see the two circular sketches in the group members.",
    ];
    return <LessonStep step={step === 4 ? "Plate complete" : `Step ${step} of 3`} title="Design a mounting plate"
      actions={step === 1 ? <button type="button" disabled={Boolean(busy)} onClick={() => {
        setMountingLesson({ projectId: project.id, plateId: project.plate.id });
        beginSketch();
      }}>Sketch the plate</button> : step < 4 ? <button type="button" disabled={Boolean(busy)}
        onClick={() => beginFacePick("face-sketch")}>Sketch a hole on the plate</button> : undefined}>
      <p>{descriptions[step - 1]}</p>
    </LessonStep>;
  }

  function renderModelLesson(lesson: ModelLesson) {
    const matchingPlate = project.id === lesson.projectId && project.plate.id === lesson.plateId;
    const box = matchingPlate ? objects.find(object => object.id === lesson.boxId) : undefined;
    const practiceReady = isPracticeBox(box);
    if (lesson.step === "complete") return <LessonStep step="Lesson complete" title="You verified the exported model">
      <p>{lesson.exported?.name} reimported at {practiceSize.join(" × ")} mm. Your editable box is saved in {lesson.file?.name}.</p>
    </LessonStep>;
    if (lesson.step === "reimport" && lesson.exported) {
      const exported = lesson.exported;
      const blankProject = project.id !== lesson.projectId && !dirty && !saved && !objects.length;
      return <LessonStep step="Step 6 of 6" title="Reimport and check the size" focusKey={blankProject ? "import" : "new"} actions={<>
        {blankProject
          ? <button type="button" disabled={Boolean(busy)} onClick={() => importModel("stl", exported)}>Reimport practice STL</button>
          : <button type="button" disabled={Boolean(busy)} onClick={() => openOrNew("new")}>Open a blank project</button>}
        <button type="button" disabled={Boolean(busy)} onClick={() => setModelLesson({ ...lesson, step: "reopen", exported: undefined })}>
          Return to the saved model
        </button>
      </>}>
        <p>{blankProject ? <>Choose <strong>{exported.name}</strong> from the folder where you exported it. The lesson checks for {practiceSize.join(" × ")} mm.</>
          : <>Open a blank project to inspect the exported mesh on its own. Your editable project remains in <strong>{lesson.file?.name}</strong>.</>}</p>
      </LessonStep>;
    }
    if (lesson.step === "export" && practiceReady) return <LessonStep step="Step 5 of 6" title="Export the practice box" actions={
      <button type="button" disabled={Boolean(busy || comparison)} onClick={() => exportModel("stl", { lesson, box })}>
        Export practice STL
      </button>
    }>
      <p>The editable box reopened at {practiceSize.join(" × ")} mm. Save an STL mesh in a folder you can find again. 3D Studio uses millimetres for STL.</p>
    </LessonStep>;
    if (lesson.step === "reopen" || lesson.step === "export") return <LessonStep step="Step 4 of 6" title="Reopen the project" actions={
      <button type="button" disabled={Boolean(busy)} onClick={() => openOrNew("open")}>Open practice project</button>
    }>
      <p>Open <strong>{lesson.file?.name}</strong> from the folder where you saved it. The lesson checks your box in the reopened file.</p>
    </LessonStep>;
    if (!matchingPlate) return <LessonStep step="Lesson paused" title="Return to the practice plate">
      <p>Continue on the original project and plate, or choose another lesson.</p>
    </LessonStep>;
    if (lesson.step === "add" || !box) return <LessonStep step="Step 1 of 6" title="Add a box" actions={
      <button type="button" disabled={Boolean(busy) || placingShape === practiceBox || totalObjects >= maxObjects}
        onClick={() => {
          setModelLesson(previous => previous ? { ...previous, step: "add", boxId: undefined } : previous);
          add(practiceBox);
        }}>Add practice box</button>
    }>
      <p>{placingShape === practiceBox ? "Click the build plate to place the box." :
        "Add a box to the build plate with the button below or choose Box from Basic shapes."}</p>
      {lesson.step !== "add" && <p>The practice box is missing. Undo its removal or add a new one here.</p>}
    </LessonStep>;
    const resize = lesson.step === "resize" || !practiceReady;
    return resize ? <LessonStep step="Step 2 of 6" title="Set an exact size" actions={<>
      {(chosen !== box.id || selection.length !== 1 || inspecting) &&
        <button type="button" disabled={Boolean(busy)} onClick={() => {
          setInspectedId(undefined);
          setEditingMember(undefined);
          setChosen(box.id);
        }}>Select practice box</button>}
      <button type="button" disabled={!practiceReady || Boolean(busy)}
        onClick={() => setModelLesson({ ...lesson, step: "save" })}>Continue to save</button>
    </>}>
      <p>In Properties under Size, set Width (X) to <strong>40</strong> and Depth (Y) to <strong>24</strong>. Press Enter after each entry. Keep Height (Z) at <strong>26</strong> and leave Keep proportions off.</p>
    </LessonStep> : <LessonStep step="Step 3 of 6" title="Save an editable project" actions={
      <button type="button" disabled={Boolean(busy)} onClick={() => save()}>Save practice project</button>
    }>
      <p>Enter a name in Project name at the top, then save the .3dstudio file in a folder you can find again.</p>
    </LessonStep>;
  }

  const canStartModelLesson = !dirty && !saved && !objects.length;
  const measured = inspection.current?.value;
  const canInspectLesson = !!selected && selection.length === 1 && !selected.hidden && !selected.role && !placingShape;
  const plateControls = <div className="plate-controls">
    <label className="print-field">Build plate
      <select aria-label="Active build plate" disabled={Boolean(busy) || !!activeRepair} value={project.plate.id}
        onChange={event => switchPlate(event.currentTarget.value)}>
        {plates.map(plate => <option value={plate.id} key={plate.id}>{plate.title}</option>)}
      </select>
    </label>
    <button type="button" disabled={Boolean(busy) || !!activeRepair || plates.length >= maxPlates}
      onClick={addPlate}>Add plate</button>
  </div>;

  const methodControl = <label className="print-field">{level === "beginner" ? "What does your printer use?" : "Print technology"}
    <select disabled={Boolean(busy)} value={printMethod} onChange={event => {
      const method = event.currentTarget.value === "resin" ? "resin" : "filament";
      if (method === "resin" && !project.resinSetup) updateResin(defaultResinSetup);
      setPrintMethod(method);
      requestView("fit");
    }}>
      <option value="filament">{level === "beginner" ? "Plastic filament on a spool" : "Filament (FFF)"}</option>
      <option value="resin">{level === "beginner" ? "Liquid resin" : "Resin (SLA)"}</option>
    </select>
  </label>;

  const printSteps = <nav className="print-steps" aria-label="Print Studio steps">
    <button type="button" aria-current={workspace === "prepare" ? "step" : undefined} disabled={Boolean(busy)}
      onClick={() => changeWorkspace("prepare")}>1. Arrange</button>
    <button type="button" aria-current={workspace === "print" ? "step" : undefined} disabled={Boolean(busy)}
      onClick={() => changeWorkspace("print")}>{level === "beginner" ? "2. Print" : "2. Slice and print"}</button>
  </nav>;

  return <LevelContext.Provider value={shownLevel}><CostingContext.Provider value={costingLink}><div className="app" data-level={shownLevel}>
    <header className="topbar">
      <div className="brand"><span className="brand-icon" aria-hidden="true">3D</span><span>3D Studio</span></div>
      <div className="project-caption">
        <form onSubmit={event => { rename(event); (document.activeElement as HTMLElement | null)?.blur(); }}>
          <input value={title} onChange={event => setTitle(event.target.value)} onBlur={rename}
            aria-label="Project name" maxLength={80} disabled={Boolean(busy)} />
        </form>
        <span className={dirty ? "save-state unsaved" : "save-state"}>{dirty ? "Unsaved changes" : saved ? "Saved locally" : "New project"}</span>
      </div>
      {assetDraft ? <div className="file-actions" aria-label="Asset source actions">
        <span>Asset source · revision {assetDraft.component.revision ?? 1}</span>
        <button type="button" disabled={Boolean(busy)} onClick={closeAssetSource}>Cancel source edit</button>
        <button type="button" className="primary" disabled={Boolean(busy) || history.current.revision === 0}
          onClick={publishAssetSource}>Publish source</button>
      </div> : <>
      <nav className="workspace-nav" aria-label="Workspace">
        <button aria-current={workspace === "create" && !aiActive ? "page" : undefined} disabled={Boolean(busy)}
          onClick={() => openStudio("design")}>Design Studio</button>
        <button aria-current={aiActive ? "page" : undefined} disabled={Boolean(busy)}
          onClick={() => openStudio("ai")}>AI Studio</button>
        <button aria-current={workspace !== "create" ? "page" : undefined} disabled={Boolean(busy)}
          onClick={() => openStudio("print")}>Print Studio</button>
      </nav>
      <div className="file-actions" aria-label="Project actions">
        <LevelPicker level={shownLevel} change={changeLevel} />
        {workspace !== "create" && !resinMode && <LocalPrinterPanel job={readySlice} settings={printSettings} disabled={Boolean(busy)} />}
        <button disabled={Boolean(busy)} onClick={() => openOrNew("new")}>New</button>
        <button disabled={Boolean(busy)} onClick={() => openOrNew("open")}>Open</button>
        <button disabled={Boolean(busy)} onClick={() => save()}>Save</button>
        <button className="minor-action" aria-label="Save a copy" title="Save a copy" disabled={Boolean(busy)} onClick={() => save(true)}>⋯</button>
        {workspace === "create" && !aiActive && <FormatDropdown label="Import" formats={more ? designImportFormats : beginnerImports}
          disabled={Boolean(busy)} blocked={format => format !== "dabble" && totalObjects >= maxObjects}
          onChoose={format => format === "dabble" ? openOrNew("dabble") : format === "part-bundle" ? importPartBundle() : format === "svg" ? importSvg() :
            isReliefFormat(format) ? importImageRelief(format === "relief-png" ? "png" : "jpg") : isRasterFormat(format) ? importRaster(format) : format !== "pdf" && format !== "webm" && format !== "preview-png" && format !== "preview-jpg" && importModel(format)} />}
        <FormatDropdown label="Export" formats={workspace !== "create" ? ["stl", "3mf"] : more ? designExportFormats : beginnerExports}
          disabled={Boolean(busy)} blocked={format => format === "preview-png" || format === "preview-jpg" || format === "webm" ? !previewObjects.length || !!comparison :
            format === "pdf" ? !drawingObjects.length || !!comparison : format === "part-bundle" ? !selection.length || !!comparison :
            format === "svg" ? !canExportSvg : !solids.length || !!comparison}
          onChoose={format => format === "preview-png" || format === "preview-jpg" ? exportPreview(format === "preview-png" ? "png" : "jpg") :
            format === "webm" ? openTurntable() : format === "pdf" ? setDrawingSheet(true) : format === "part-bundle" ? exportPartBundle() : format === "svg" ? exportSelectedSvg() :
            isRasterFormat(format) ? exportRasterArtwork(format) : format !== "dabble" && !isReliefFormat(format) && exportModel(format)} />
      </div>
      </>}
    </header>

    <main className={`workbench${workspace === "prepare" ? " prepare-workbench" : workspace === "print" ? " print-workbench" : ""}`}>
      {aiActive ? <aside className="tools ai-tools" aria-label="AI Studio">
        <AiAssistant ai={ai} busy={Boolean(busy)} editable={aiEditableSelection && selected?.name}
          change={() => aiEditableSelection && selected && ai.start(aiEditableSelection.plan, "Your design", { ids: aiEditableSelection.ids, name: aiEditableSelection.ids.length > 1 ? aiEditableSelection.plan.title : selected.name })} />
      </aside> : resinMode ? <aside className="tools" aria-label="Resin print settings">
        {printSteps}
        {plateControls}
        {methodControl}
        <ResinOptions format={resinFormat} select={format => { updateResin({ format, exposure: undefined }); requestView("fit"); }}
          exposure={resinExposure} expose={exposure => updateResin({ exposure })} supports={resinSupports} change={supports => updateResin({ supports })} disabled={Boolean(busy)} />
        <ResinHollowControls draft={hollowDraft} change={updateHollowing} disabled={Boolean(busy)} placing={placingDrain}
          togglePlacement={() => setPlacingOn(placingDrain ? undefined : resinPlateKey)} objects={objects} />
      </aside> : workspace === "print" ? <aside className="tools" aria-label="Print settings">
        {printSteps}
        {plateControls}
        {methodControl}
        {customEditor ? <CustomPrinterEditor profile={printSettings.customPrinter} close={() => setCustomEditor(false)}
          save={profile => { updatePrintSettings({ ...printSettings, printer: "custom", customPrinter: profile }); setCustomEditor(false); }} />
          : <PrintOptions objects={objects} settings={printSettings} change={updatePrintSettings} disabled={Boolean(busy)}
              editCustom={() => setCustomEditor(true)}
              importCustom={() => void perform("Importing printer profile…", async () => {
                const profile = await window.studio.importPrinterProfile();
                if (profile) {
                  setProject(previous => ({ ...previous, printSetup: { ...printSettings, printer: "custom", customPrinter: profile } }));
                  setStatus(`Imported ${profile.name}`);
                }
              })}
              exportCustom={() => void perform("Exporting printer profile…", async () => {
                if (printSettings.customPrinter) {
                  const file = await window.studio.exportPrinterProfile(printSettings.customPrinter);
                  if (file) setStatus(`Exported ${file}`);
                }
              })} />}
        {more && !customEditor && printPrinter && <details className="print-resolved">
          <summary>Calibration prints</summary>
          <p className="prepare-detail">Add a test model on a separate plate. Review it before exporting or printing.</p>
          {(Object.entries(calibrationTemplates) as [CalibrationTemplate, { title: string }][]).map(([template, item]) =>
            <button type="button" key={template} disabled={Boolean(busy) || plates.length >= maxPlates || totalObjects >= maxObjects}
              onClick={() => addCalibration(template)}>{item.title}</button>)}
        </details>}
        {more && !customEditor && printSettings.printer === "p1s" &&
          <MaterialControls settings={printSettings} swatches={activeSwatches} change={updatePrintSettings} disabled={Boolean(busy)} />}
        {prusaRoute && prusaNames && objects.length > 0 && <fieldset className="local-color-plan" disabled={Boolean(busy)}>
          <legend>{prusaRoute.singleNozzle ? "MMU3 filament slots" : "XL tool assignment"}</legend>
          <p className="prepare-detail">{prusaRoute.singleNozzle
            ? "Assign objects to slots 1–5. These slots share one nozzle and use the same material type."
            : "Assign each object to one of the two nozzles. Set the second tool’s filament below."}</p>
          {!prusaRoute.singleNozzle && <label className="print-field">Tool 2 material
            <select value={printSettings.secondPrintTool ?? ""} onChange={event => {
              const { secondPrintTool, ...rest } = printSettings;
              updatePrintSettings(event.currentTarget.value === "petg" ? { ...rest, secondPrintTool: "petg" } : rest);
            }}>
              <option value="">{printSettings.material.toUpperCase()} · same type as Tool 1</option>
              <option value="petg">PETG</option>
            </select>
          </label>}
          {objects.map(object => <label key={object.id} className="print-field">{object.name}
            <select value={printSettings.prusaAssignments?.[object.id] ?? 0} onChange={event => {
              updatePrintSettings({ ...printSettings, prusaAssignments: {
                ...printSettings.prusaAssignments, [object.id]: Number(event.currentTarget.value),
              } });
            }}>
              {(printSettings.prusaAssignments?.[object.id] ?? 0) >= prusaRoute.channels &&
                <option value={printSettings.prusaAssignments![object.id]}>Choose a supported assignment</option>}
              {prusaNames.map((name, channel) => <option key={channel} value={channel}>
                {prusaRoute.singleNozzle ? "Slot" : "Tool"} {channel + 1} · {name.split(" @")[0]}
              </option>)}
            </select>
          </label>)}
        </fieldset>}
        {supportsColors && objects.length > 1 &&
          <fieldset disabled={Boolean(busy)} className="local-color-plan">
            <legend>{vendorOffline ? "PrintTool assignment by object" : "PLA colors by object"}</legend>
            <p className="prepare-detail">{vendorOffline
              ? "Use up to two assignments. Each has its own nozzle. Check the materials below."
              : aceOffline ? "Assign up to four colors for offline export. Match the filament channels to the ACE Pro slots on your printer."
                : "Assign up to four colors. Choose the matching AMS slots in the Printer panel after slicing."}</p>
            {vendorOffline && multicolor && <label className="print-field">PrintTool 2 material
              <select value={printSettings.secondPrintTool ?? ""} onChange={event => {
                const { secondPrintTool, ...rest } = printSettings;
                updatePrintSettings(event.currentTarget.value === "petg" ? { ...rest, secondPrintTool: "petg" } : rest);
              }}>
                <option value="">PLA Matte</option><option value="petg">PETG HF</option>
              </select>
            </label>}
            {vendorOffline && activeSwatches.length <= 2 && <ul className="prepare-detail">{activeSwatches.map((swatch, index) =>
              <li key={swatch}>{filamentChannels[swatch].name} · PrintTool {index + 1} · {index === 0 ? "PLA Basic" : printSettings.secondPrintTool === "petg" ? "PETG HF" : "PLA Matte"}</li>)}</ul>}
            {objects.map(object => <label className="print-field" key={object.id}>{object.name}
              <select value={objectPalette[object.id] ?? 0} onChange={event => {
                const swatch = Number(event.currentTarget.value) as FilamentChannel;
                setProject(previous => ({
                  ...previous, filamentPlan: { colors: { ...previous.filamentPlan?.colors, [object.id]: swatch },
                    profiles: previous.filamentPlan?.profiles ?? {} },
                }));
              }}>
                {filamentChannels.map((channel, index) => <option value={index} key={channel.name}>{channel.name}</option>)}
              </select>
            </label>)}
          </fieldset>}
        {canPaint && objects.length > 0 && <details className="print-resolved">
          <summary>Paint model surfaces</summary>
          <p className="prepare-detail">Assign PLA colors by facing direction on the plate. Check the result using the filament view in Review.</p>
          {objects.map(object => <details key={object.id} className="print-resolved">
            <summary>{object.name}</summary>
            <fieldset disabled={Boolean(busy)} className="local-color-plan">
              {(Object.entries(paintDirections) as [keyof SurfaceColors, string][]).map(([face, label]) =>
                <label key={face} className="print-field">{label}
                  <select value={printSettings.surfacePaint?.[object.id]?.[face] ?? ""} onChange={event => {
                    const raw = event.currentTarget.value;
                    const { surfacePaint: stored, ...rest } = printSettings;
                    const surfacePaint = { ...stored };
                    const colors = { ...surfacePaint[object.id] };
                    if (raw === "") delete colors[face]; else colors[face] = Number(raw) as FilamentChannel;
                    if (Object.keys(colors).length) surfacePaint[object.id] = colors; else delete surfacePaint[object.id];
                    updatePrintSettings(Object.keys(surfacePaint).length ? { ...rest, surfacePaint } : rest);
                  }}>
                    <option value="">Object color</option>
                    {filamentChannels.map((channel, index) => <option key={channel.name} value={index}>{channel.name}</option>)}
                  </select>
                </label>)}
            </fieldset>
          </details>)}
        </details>}
        {printSettings.printer === "p1s" && <fieldset disabled={Boolean(busy)} className="local-color-plan">
          <legend>Filament profiles</legend>
          <button type="button" onClick={() => void perform("Importing filament profiles…", async () => {
            const result = await window.studio.importFilamentProfiles();
            setFilamentProfiles(await window.studio.listFilamentProfiles());
            if (result.profiles.length || result.skipped) {
              setStatus(`Imported ${result.profiles.length} profiles${result.skipped ? ` · ${result.skipped} incompatible or invalid` : ""}`);
            }
          })}>Import profiles</button>
          {(activeSwatches.length ? activeSwatches : [0 as const]).map((swatch, index) =>
            <label className="print-field" key={swatch}>
              {multicolor ? filamentChannels[swatch].name : printSettings.material.toUpperCase()}
              <select value={filamentProfileIds[index] ?? ""} onChange={event => {
                const id = event.currentTarget.value;
                setProject(previous => {
                  const material = printSettings.material;
                  const profiles = { ...previous.filamentPlan?.profiles[material] };
                  if (id) profiles[swatch] = id;
                  else delete profiles[swatch];
                  return { ...previous, filamentPlan: { colors: previous.filamentPlan?.colors ?? {},
                    profiles: { ...previous.filamentPlan?.profiles, [material]: profiles } } };
                });
              }}>
                <option value="">Built-in P1S preset</option>
                {filamentProfileIds[index] && !availableProfiles.some(profile => profile.id === filamentProfileIds[index]) &&
                  <option value={filamentProfileIds[index]!}>Missing saved profile</option>}
                {availableProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
              </select>
            </label>)}
        </fieldset>}
      </aside> : <aside className="tools" aria-label={workspace === "prepare" ? "Arrange tools" : "Design tools"}>
        {workspace === "prepare" && printSteps}
        {plateControls}
        {workspace === "prepare" ? <PrepareTools plate={plate} change={sizeMm => edit({ op: "plate-size", sizeMm })}
          count={objects.length} scanning={scanning} fitIssues={warningIds.size} error={fitError} retry={retry} /> : <>
        <div className="panel-kicker"><span className="live-dot" /> Design Studio</div>
        <h1>Make something</h1>
        <GuidedLessons open={lessonsOpen} toggle={() => setLessonsOpen(open => !open)}>
          {lessonChoice === "model" && modelLesson ? <>
            {renderModelLesson(modelLesson)}
            <button type="button" onClick={() => setLessonChoice(undefined)}>All lessons</button>
          </> : lessonChoice === "mounting" ? <>
            {renderMountingLesson()}
            <button type="button" onClick={() => setLessonChoice(undefined)}>All lessons</button>
          </> : lessonChoice === "measure" ? <>
            <LessonStep step={measurementComplete ? "Lesson complete" : inspecting ? "Step 2 of 2" : "Step 1 of 2"}
              title={measurementComplete ? "You measured a solid" : inspecting ? "Read size and volume" : "Inspect a solid"}
              actions={!measurementComplete && (inspecting
                ? <button type="button" disabled={measured?.volumeMm3 === undefined}
                    onClick={() => setMeasurementComplete(true)}>Finish measurement lesson</button>
                : <button type="button" disabled={Boolean(busy) || !canInspectLesson} onClick={toggleInspection}>Inspect selected solid</button>)}>
              <p>{measurementComplete ? "Inspect shows the size, surface area and volume of closed solids."
                : inspecting ? "Find Size along X, Y, Z and Whole-part volume in the inspection panel. If volume is unavailable, choose a closed solid such as a box."
                  : "Select one solid on the build plate. If the plate is empty, add a Box from Basic shapes. Then choose Inspect in the canvas toolbar or use the button below."}</p>
            </LessonStep>
            <button type="button" onClick={() => setLessonChoice(undefined)}>All lessons</button>
          </> : <div className="guided-lesson-step">
            <h3>Learn Design Studio</h3>
            <div className="guided-lesson-actions">
              {modelLesson && <button type="button" onClick={() => setLessonChoice("model")}>
                {modelLesson.step === "complete" ? "Review first model" : "Resume first model"}
              </button>}
              <button type="button" disabled={!canStartModelLesson || Boolean(busy)} onClick={startModelLesson}>Create your first model</button>
              {!canStartModelLesson && <p>Start on a blank project so your practice file stays separate.</p>}
              {!canStartModelLesson && <button type="button" disabled={Boolean(busy)} onClick={() => openOrNew("new")}>New practice project</button>}
              {more && <button type="button" onClick={() => setLessonChoice("mounting")}>Design a mounting plate</button>}
              <button type="button" onClick={() => { setMeasurementComplete(false); setLessonChoice("measure"); }}>Measure a solid</button>
            </div>
          </div>}
        </GuidedLessons>
        <div className="design-library-switch" role="group" aria-label="Design library">
          <button type="button" aria-pressed={!assetPanel} onClick={() => setAssetPanel(false)}>Shapes</button>
          <button type="button" aria-pressed={assetPanel} onClick={() => setAssetPanel(true)}>Assets</button>
        </div>
        {assetPanel ? <DesignAssets components={savedComponents} libraryError={componentLibraryError}
          disabled={Boolean(busy) || !canEditSelection} comparison={comparison !== undefined || Boolean(assetDraft)}
          slotsLeft={maxObjects - totalObjects} canSave={selection.length > 0}
          selectionName={selection.length === 1 ? selected?.name : undefined}
          canApply={editableDesignSelection && solidSelection.length > 0}
          material={solidSelection.length > 0 && solidSelection.every(object => object.designMaterial === solidSelection[0].designMaterial)
            ? solidSelection[0].designMaterial : undefined}
          insertPart={kind => beginPart(defaultPart(kind))} insertStarter={addStarter}
          insertSaved={insertSavedComponent} saveComponent={saveSelectedComponent}
          assetSourceEditing={Boolean(assetDraft)} editSource={editAssetSource} refreshSource={refreshAssetCopies} applyMaterial={applyAssetMaterial} /> : <>
        <label className="text-field shape-search">Search shapes
          <input type="search" value={shapeSearch} onChange={event => setShapeSearch(event.currentTarget.value)} />
        </label>
        <label className="print-field">Shape category
          <select value={shapeCategory} onChange={event => {
            setShapeCategory(event.currentTarget.value as typeof shapeCategories[number]);
            setShapeSearch("");
          }}>{shownCategories.map(category => <option key={category}>{category}</option>)}</select>
        </label>
        <div className="shape-grid">{visibleShapes.map(shape => <button key={shape.id} className="shape-button"
          aria-pressed={useClickPlacement ? pendingShape === shape : undefined}
          disabled={Boolean(busy) || totalObjects >= maxObjects} onClick={() => add(shape)}>
          <ShapeIcon shape={shape.primitive} colorKey={shape.id} hole={shape.hole} text={shape.text} /><span>{shape.name}</span>
        </button>)}
        {visibleParts.map(kind => <button type="button" key={kind} className="shape-button"
          disabled={Boolean(busy) || totalObjects + (kind === "hingeLeafA" ? 3 : 1) > maxObjects}
          onClick={() => beginPart(defaultPart(kind))}>
          <span className={`part-silhouette ${kind}`} style={catalogIconColor(kind)} aria-hidden="true" /><span>{kind === "hingeLeafA" ? "Hinge" : partCatalog[kind].name}</span>
        </button>)}
        {visibleStarters.map(preset => <button type="button" key={preset.id} className="shape-button"
          disabled={Boolean(busy) || totalObjects + preset.members.length + 1 > maxObjects} onClick={() => addStarter(preset)}>
          <ShapeIcon shape={preset.members[0].primitive} colorKey={preset.id} starter /><span>{preset.name}</span>
        </button>)}</div>
        {!visibleShapes.length && !visibleParts.length && !visibleStarters.length && <p className="empty-objects" role="status">No shapes match your search.</p>}
        {(more || useClickPlacement) && <label className="design-proportions">
          <input type="checkbox" checked={useClickPlacement} disabled={Boolean(busy)} onChange={event => {
            setUseClickPlacement(event.currentTarget.checked);
            setPendingShape(undefined);
          }} /> Place shapes with a click
        </label>}
        </>}
        {(more || activeFaceWorkplane) && visibleObjects.length > 0 && <div className="face-workplane-tools">
          <button type="button" disabled={Boolean(busy)} onClick={() => beginFacePick("workplane")}>
            {activeFaceWorkplane ? "Pick another face" : "Set workplane on face"}
          </button>
          {pickingWorkplane && <p role="status">Click a visible model face, or press Esc to cancel.</p>}
          {activeFaceWorkplane && <>
            <p>Face workplane on {activeFaceWorkplane.anchor.name}</p>
            <button type="button" disabled={Boolean(busy)} onClick={resetFaceWorkplane}>Reset to build plate</button>
          </>}
        </div>}
        {useClickPlacement && <>
          <label className="print-field">Placement target
            <select value={activePlacementMode} disabled={Boolean(busy)} onChange={event =>
              setDesignPlacementMode(event.currentTarget.value === "surface" ? "surface" : "workplane")}>
              <option value="workplane">{activeFaceWorkplane ? "Face workplane" : "Workplane"}</option>
              <option value="surface" disabled={!visibleObjects.length}>Model surface</option>
            </select>
          </label>
          {activePlacementMode === "workplane" && <label className="print-field">Grid snap
            <select value={placementStep} disabled={Boolean(busy)} onChange={event =>
              setPlacementStep(Number(event.currentTarget.value) as PlacementStep)}>
              {placementSteps.map(step => <option key={step} value={step}>{step ? `${step} mm` : "Off"}</option>)}
            </select>
          </label>}
          {placingShape && <div className="design-placement-status">
            <p role="status">{activePlacementMode === "surface" ? "Click a model face" : activeFaceWorkplane ? "Click the face workplane" : "Click the workplane"} to place the {placingShape.name.toLowerCase()}.</p>
            <button type="button" onClick={() => { setPendingShape(undefined); setError(""); }}>Cancel placement</button>
          </div>}
        </>}
        <div className="note-tools">
          <button type="button" aria-expanded={notesOpen} disabled={Boolean(busy)}
            onClick={() => { if (notesOpen) cancelNote(); setNotesOpen(previous => !previous); }}>
            Notes {notes.length > 0 && `(${notes.length})`}
          </button>
          {notesOpen && <DesignNotes notes={notes} draft={noteDraft} picking={pickingNote} begin={() => beginNote("new")}
            choose={chooseNote} change={text => setNoteDraft(previous => previous && { ...previous, text })}
            move={() => beginNote("move")} save={saveNote} remove={deleteNote} cancel={() => {
              if (pickingNote === "move") cancelNotePlacement();
              else cancelNote();
              setError("");
            }} />}
        </div>
        {objects.length > 0 && <button className="go-prepare" disabled={Boolean(busy)} onClick={() => openStudio("print")}>
          Open in Print Studio <span aria-hidden="true">→</span>
        </button>}
        </>}
        <div className="objects-heading"><h2>Objects</h2><span aria-label={`${objects.length} objects`}>{objects.length}</span></div>
        {objects.length ? <ul className="object-list" aria-label="Objects on the build plate">
          {objects.map(object => {
            const bundle = bundleByMember.get(object.id);
            if (bundle && bundle.memberIds[0] !== object.id) return null;
            const ids = bundle?.memberIds ?? [object.id];
            const members = bundle ? objects.filter(item => ids.includes(item.id)) : [object];
            const name = bundle ? `Bundle · ${object.name}` : object.name;
            const hidden = members.every(item => item.hidden);
            const locked = members.some(item => item.locked);
            return <li key={bundle?.id ?? object.id} className={workspace === "create" && more ? "object-row-with-state" : undefined}>
              <button className="object-select" aria-pressed={selection.includes(object.id)} disabled={Boolean(busy)}
                onClick={event => selectObject(object.id, event.shiftKey)}>
                <span className="object-mark" aria-hidden="true" /><span title={name}>{name}</span>
                <small>{ids.some(id => warningIds.has(id)) ? "Check fit" : locked ? "Locked" :
                  workspace === "create" && hidden ? "Hidden" : bundle ? `${ids.length} objects` :
                  object.role ? "Hole" : object.group?.operation === "bundle" ? "Treated bundle" : object.group ? "Group" : objectKind(object)}</small>
              </button>
              {workspace === "create" && more && <div className="object-state-actions">
                <button type="button" disabled={Boolean(busy)} aria-label={`${hidden ? "Show" : "Hide"} ${name}`}
                  onClick={() => changeDesignObjectState(ids, "hidden", !hidden)}>{hidden ? "Show" : "Hide"}</button>
                <button type="button" disabled={Boolean(busy)} aria-label={`${locked ? "Unlock" : "Lock"} ${name}`}
                  onClick={() => changeDesignObjectState(ids, "locked", !locked)}>{locked ? "Unlock" : "Lock"}</button>
              </div>}
            </li>;
          })}
        </ul> : <p className="empty-objects">Shapes and imported models appear here.</p>}
      </aside>}

      <section className="stage" aria-label={(resinMode ? currentResin && !placingDrain : workspace === "print" && readySlice) ? "Sliced layers" : "Build plate"}>
        {resinMode && currentResin && !placingDrain ? <ResinLayerPreview key={currentResin.id} job={currentResin} number={resinLayer} setNumber={setResinLayer} />
          : !resinMode && workspace === "print" && readySlice ? <LayerPreview key={readySlice.id} job={readySlice} /> : <>
        <Viewport previewRef={previewRef} objects={stageObjects} meshes={stageMeshes} selected={aiShown ? null : chosen} plate={stagePlate} diameter={roundBed}
          onViewChange={setCameraView} ghostId={memberOverlay?.id} warningIds={activeRepair ? undefined : warningIds} issuePoints={issuePoints} command={view} onSelect={selectObject}
          placementMode={placingShape ? activePlacementMode : undefined}
          placementStep={placementStep} onPlacement={placePendingShape}
          choosingWorkplane={pickingFace} facePickId={pickingFlatFace || probingThickness || choosingMeshFace || choosingSurfaceShellOpening || activeShellPlacement ? selected?.id : undefined}
          faceHighlight={meshFaceHighlight ?? brushHighlight} onWorkplane={receiveFace}
          notes={workspace === "create" ? notes : undefined} placingNote={Boolean(pickingNote)}
          onNotePoint={receiveNotePoint} onNoteSelect={chooseNote}
          faceWorkplane={workspace === "create" && !activeRuler && activePlacementMode === "workplane"
            ? activeFaceWorkplane?.plane : undefined}
          designColors={workspace === "create"} appearance={workspace === "create" ? viewAppearance : undefined}
          selection={aiShown ? undefined : designSelection} boxSelect={activeBoxSelect} onBoxSelect={(ids, add) => applySelection(ids, add ? "add" : "replace")}
          transformTool={editMember ? undefined : activeTransform}
          transformPattern={!editMember && (activeTransform && activeTransform !== "scale") ? handlePattern : undefined}
          onTransform={finishViewportTransform} ruler={activeRuler}
          inspectionCut={inspection.view} centerOfMass={inspection.centerOfMass} wallThickness={thicknessReading} wallThicknessMap={activeWallMap} minimumWall={minimumWall}
          wireframeId={activeSimplify?.operation === "remesh" && activeSimplify.preview ? selected?.id : undefined}
          brush={busy ? undefined : brushingFaces && selected ? { id: selected.id, radiusMm: faceBrushRadius, mode: faceBrushMode }
            : activeSculpt ? { id: activeSculpt.id, radiusMm: activeSculpt.brush.radiusMm, mode: "sculpt" } : undefined}
          onBrushStroke={brushingFaces ? finishFaceBrushStroke : finishSculptStroke}
          onSurface={placingDrain ? placeDrain : undefined} surfaceMarkers={resinMode ? resinDrains : shellPlacementMarkers ?? surfaceShellMarkers} />
        <div className="stage-toolbar">
          <span className="plate-tag">{activeSimplify?.preview
            ? `${activeSimplify.operation === "remesh" ? "Remesh" : "Simplify"} preview · ${activeSimplify.preview.showAfter ? "After" : "Before"}` : activeRepair ? (activeRepair.showAfter ? "Repair preview · After" : "Repair preview · Before") : project.plate.title}</span>
          {workspace === "create" && !aiActive && !activeSimplify && !activeSculpt && <div className="transform-tools" role="group" aria-label="Viewport tools">
            <div className="design-edit-tools" role="group" aria-label="Object editing">
              <button type="button" title="Cut selected objects (Ctrl or Command + X)"
                disabled={Boolean(busy) || !canEditSelection || !editableDesignSelection} onClick={() => copyDesignSelection(true)}>Cut</button>
              <button type="button" title="Copy selected objects (Ctrl or Command + C)"
                disabled={Boolean(busy) || !canEditSelection || !selection.length} onClick={() => copyDesignSelection(false)}>Copy</button>
              <button type="button" title="Paste objects from this project (Ctrl or Command + V)"
                disabled={Boolean(busy) || !canPaste} onClick={pasteDesignSelection}>Paste</button>
              <button type="button" title="Delete selected objects (Delete)"
                disabled={Boolean(busy) || !canEditSelection || !editableDesignSelection} onClick={deleteDesignSelection}>Delete</button>
            </div>
            {selection.length > 1 && <div className="design-edit-tools" role="group" aria-label="Selection operations">
              {more && <button type="button" aria-pressed={aligningSelection} disabled={Boolean(busy) || !canAlign}
                title="Align selected objects to a fixed reference"
                onClick={() => setAlignmentSelection(aligningSelection ? undefined : selectionKey)}>Align</button>}
              {more && <button type="button" disabled={Boolean(busy) || !canBundle}
                title="Bundle objects (Ctrl or Command + B)" onClick={bundleSelection}>Bundle</button>}
              {more && <button type="button" disabled={Boolean(busy) || !canUnbundle}
                title="Unbundle objects (Ctrl or Command + Shift + B)" onClick={unbundleSelection}>Unbundle</button>}
              <button type="button" disabled={Boolean(busy) || !canGroup}
                title="Add selected solids and groups and subtract selected holes" onClick={() => createGroup("union")}>{more ? "Add" : "Join together"}</button>
              {more && <button type="button" disabled={Boolean(busy) || !twoSelectedSolids}
                title="Divide two solids into shared and separate regions" onClick={divideSelection}>Divide</button>}
              {more && <button type="button" disabled={Boolean(busy) || !canIntersect}
                title="Keep the shared volume as an editable group" onClick={() => createGroup("intersection")}>Intersect</button>}
              {all && canMeasureClearance && <button type="button" aria-pressed={Boolean(activeClearance)}
                disabled={Boolean(busy || placingShape)} onClick={toggleClearance}>Clearance</button>}
            </div>}
            {previewObjects.length > 0 && <button type="button" disabled={Boolean(busy || comparison || placingShape)}
              onClick={openShowcase}>See it for real</button>}
            {all && explodedPartCount(previewObjects) > 1 && <button type="button" disabled={Boolean(busy || comparison)}
              onClick={openExplodedView}>Exploded view</button>}
            {all && previewObjects.length > 0 && <button type="button" disabled={Boolean(busy || comparison)} onClick={openTurntable}>Turntable</button>}
            {all && previewObjects.length > 0 && <button type="button" disabled={Boolean(busy || comparison)}
              onClick={() => setAnimationOpen(true)}>Animation</button>}
            {more && movableCount > 0 && canEditSelection && <button type="button" disabled={Boolean(busy || placingShape)}
              onClick={() => setPacking({})}>Pack parts</button>}
            {visibleObjects.length > 0 && <button type="button" aria-pressed={pickingDescribedFace}
              disabled={Boolean(busy || placingShape)}
              onClick={() => pickingDescribedFace ? setFacePick(undefined) : beginFacePick("describe")}>Point and describe</button>}
            {more && <button type="button" disabled={Boolean(busy) || totalObjects >= maxObjects} onClick={() => beginSketch()}>Sketch</button>}
            {(more || mountingLesson) && visibleObjects.some(object => !object.role) && <button type="button" aria-pressed={pickingSketchFace}
              disabled={Boolean(busy) || totalObjects >= maxObjects}
              onClick={() => pickingSketchFace ? setFacePick(undefined) : beginFacePick("face-sketch")}>Sketch on face</button>}
            {more && <button type="button" disabled={Boolean(busy) || totalObjects >= maxObjects}
              onClick={() => beginSketch(undefined, false, true)}>Freehand</button>}
            {more && <button type="button" disabled={Boolean(busy) || totalObjects >= maxObjects} onClick={() => beginRevolve()}>Revolve</button>}
            {all && <button type="button" disabled={Boolean(busy) || totalObjects >= maxObjects} onClick={() => beginSweep()}>Sweep</button>}
            {all && <button type="button" disabled={Boolean(busy) || totalObjects >= maxObjects} onClick={() => beginLoft()}>Loft</button>}
            {(more || inspecting || lessonChoice === "measure") && selected && !selected.hidden && !selected.role && selection.length === 1 && <button type="button" aria-pressed={inspecting}
              disabled={Boolean(busy || placingShape)} onClick={toggleInspection}>Inspect</button>}
            {selected && editableDesignSelection && !selected.role && selection.length === 1 && <button type="button" aria-pressed={pickingFlatFace}
              disabled={Boolean(busy || placingShape)} onClick={() => pickingFlatFace ? setFacePick(undefined) : beginFacePick("lay-flat")}>{more ? "Lay flat by face" : "Lay flat"}</button>}
            {more && selected && !selected.hidden && !selected.role && selection.length === 1 && <button type="button" aria-pressed={facePick === "thickness"}
              disabled={Boolean(busy || placingShape)} onClick={() => facePick === "thickness" ? setFacePick(undefined) : beginFacePick("thickness")}>Wall thickness</button>}
            {all && selected && !selected.hidden && !selected.role && selection.length === 1 && <button type="button"
              aria-pressed={Boolean(activeWallMap)} disabled={Boolean(busy || placingShape)} onClick={toggleWallMap}>Thickness map</button>}
            {all && canSculpt && <button type="button" disabled={Boolean(busy || placingShape)}
              onClick={beginSculpt}>Sculpt</button>}
            <button type="button" aria-pressed={Boolean(activeRuler)} disabled={Boolean(busy || placingShape)}
              title="Measure between two points (U)" onClick={toggleRuler}>Ruler</button>
            {more && visibleObjects.length > 0 && !inspecting && <button type="button" aria-pressed={activeBoxSelect} disabled={Boolean(busy || placingShape)}
              onClick={() => { cancelNotePlacement(); setFacePick(undefined); setRuler(false); setBoxSelect(previous => !previous); setTransformTool(undefined); }}>Box select</button>}
            {selected && editableDesignSelection && !inspecting && (Object.keys(transformLabels) as TransformTool[]).map(tool => <button type="button" key={tool}
              aria-pressed={activeTransform === tool} disabled={Boolean(busy || placingShape || (tool !== "scale" && patternHandleBlocked))}
              title={handlePattern && tool !== "scale" ? patternHandleBlocked ? "Show and unlock every pattern member" : `${transformLabels[tool]} the linked pattern` : undefined}
              onClick={() => { cancelNotePlacement(); setFacePick(undefined); setRuler(false); setBoxSelect(false); setTransformTool(previous => previous === tool ? undefined : tool); }}>
              {transformLabels[tool]}
            </button>)}
            {handlePattern && editableDesignSelection && !inspecting && <>
              {([
                ["pattern-size", handlePattern.settings.kind === "linear" ? "Spacing" : "Radius"],
                ["pattern-count", "Count"],
                ...(handlePattern.settings.kind === "circular" ? [["pattern-sweep", "Pattern sweep"]] as const : []),
              ] as const).map(([tool, label]) => <button type="button" key={tool}
                aria-pressed={activeViewportTool === tool} disabled={Boolean(busy || placingShape || patternHandleBlocked)}
                title={patternHandleBlocked ? "Show and unlock every pattern member" : `Adjust the ${label.toLowerCase()} on the canvas`}
                onClick={() => { cancelNotePlacement(); setFacePick(undefined); setRuler(false); setBoxSelect(false); setTransformTool(previous => previous === tool ? undefined : tool); }}>
                {label}
              </button>)}
            </>}
          </div>}
          <div className="history-actions" aria-label="Edit history">
            <button aria-label="Undo" title="Undo" disabled={!history.past.length || Boolean(busy)} onClick={() => revert(false)}>↶</button>
            <button aria-label="Redo" title="Redo" disabled={!history.future.length || Boolean(busy)} onClick={() => revert(true)}>↷</button>
          </div>
        </div>
        {activeViewportTool === "pattern-count" && handlePattern && <div className="transform-readout pattern-count-controls"
          role="group" aria-label="Pattern count on canvas">
          <button type="button" aria-label="Decrease pattern count" disabled={handlePattern.settings.count <= 2}
            onClick={() => changeCanvasPatternCount(handlePattern.settings.count - 1)}>−</button>
          <span aria-live="polite">{handlePattern.settings.count} instances</span>
          <button type="button" aria-label="Increase pattern count" disabled={handlePattern.settings.count >= maxCanvasPatternCount}
            onClick={() => changeCanvasPatternCount(handlePattern.settings.count + 1)}>+</button>
        </div>}
        {pickingSketchFace && <div className="ruler-options" role="group" aria-label="Choose a sketch face">
          <span role="status">Click a visible solid face to sketch on it.</span>
          <button type="button" onClick={() => setFacePick(undefined)}>Cancel face sketch</button>
        </div>}
        {choosingMeshFace && <div className="ruler-options" role="group" aria-label="Mesh face selection">
          <span role="status">{activeMeshFace?.results.length
            ? `${activeMeshFace.results.length} ${activeMeshFace.results.length === 1 ? "face" : "faces"} selected · ${units.format(activeMeshFace.results.reduce((area, face) => area + face.areaMm2, 0))} mm²`
            : "Click visible faces to select openings. Click a selected face again to remove it."}</span>
          {!!activeMeshFace?.results.length && !shellRecipe && <button type="button" disabled={Boolean(busy)} onClick={beginMeshShell}>Shell selected faces</button>}
          <button type="button" disabled={Boolean(busy)} onClick={() => { setFacePick(undefined); setMeshFace(undefined); }}>Done selecting faces</button>
        </div>}
        {choosingSurfaceShellOpening && <div className="ruler-options" role="group" aria-label="Surface opening placement">
          <span role="status">{surfaceShellPoints?.length
            ? `${surfaceShellPoints.length} opening ${surfaceShellPoints.length === 1 ? "center" : "centers"} selected`
            : "Click the surface to place opening centers."}</span>
          {!!surfaceShellPoints?.length && <>
            <button type="button" onClick={beginMeshShell}>Shell with surface openings</button>
            <button type="button" onClick={() => selected && setSurfaceShellPicks({ object: selected, points: surfaceShellPoints.slice(0, -1) })}>
              Remove last center
            </button>
          </>}
          <button type="button" onClick={() => { setFacePick(undefined); setSurfaceShellPicks(undefined); }}>Cancel opening placement</button>
        </div>}
        {activeShellPlacement && <div className="ruler-options" role="group" aria-label="Edit shell opening positions">
          <span role="status">{activeShellPlacement.action === "add" ? "Click the original surface to add an opening."
            : activeShellPlacement.action === "move" ? `Click the original surface to move opening ${activeShellPlacement.index + 1}.`
            : `Original shell surface · ${activeShellPlacement.entries.length} openings`}</span>
          {!!activeShellPlacement.entries.length && <label>Opening position <select value={activeShellPlacement.index}
            onChange={event => setShellPlacement({ ...activeShellPlacement, index: Number(event.target.value), action: undefined })}>
            {activeShellPlacement.entries.map(({ size }, index) => <option key={index} value={index}>
              Opening {index + 1} · {"diameterMm" in size ? "circle" : size.kind}
            </option>)}
          </select></label>}
          <div className="shell-position-actions">
            <button type="button" disabled={activeShellPlacement.entries.length >= shellOpeningLimit}
              aria-pressed={activeShellPlacement.action === "add"}
              onClick={() => setShellPlacement({ ...activeShellPlacement, action: "add" })}>Add opening</button>
            {!!activeShellPlacement.entries.length && <>
              <button type="button" aria-pressed={activeShellPlacement.action === "move"}
                onClick={() => setShellPlacement({ ...activeShellPlacement, action: "move" })}>Move opening</button>
              <button type="button" onClick={() => {
                const entries = activeShellPlacement.entries.filter((_, index) => index !== activeShellPlacement.index);
                setShellPlacement({ ...activeShellPlacement, entries, index: Math.max(0, Math.min(activeShellPlacement.index, entries.length - 1)),
                  action: undefined });
              }}>Remove opening</button>
            </>}
          </div>
          <div className="shell-position-actions">
            <button type="button" onClick={reviewShellPositions}>Review openings</button>
            <button type="button" onClick={() => { setFacePick(undefined); setShellPlacement(undefined); setError(""); }}>Cancel position edits</button>
          </div>
        </div>}
        {brushingFaces && <div className="ruler-options" role="group" aria-label="Mesh face brush">
          <span role="status">{brushedFaces?.length ?? 0} mesh faces selected</span>
          <div className="shell-position-actions">
            <button type="button" aria-pressed={faceBrushMode === "select"} disabled={Boolean(busy)}
              onClick={() => setFaceBrushMode("select")}>Select faces</button>
            <button type="button" aria-pressed={faceBrushMode === "deselect"} disabled={Boolean(busy)}
              onClick={() => setFaceBrushMode("deselect")}>Deselect faces</button>
          </div>
          <label>Radius (mm) <input type="range" aria-label="Face brush radius" min={sculptRadiusRange.min} max={sculptRadiusRange.max}
            value={faceBrushRadius} disabled={Boolean(busy)} onChange={event => setFaceBrushRadius(event.target.valueAsNumber)} />
            <output>{faceBrushRadius} mm</output></label>
          <div className="shell-position-actions">
            <button type="button" disabled={Boolean(busy) || !brushedFaces?.length}
              onClick={() => selected && commitBrushedFaces(selected, [])}>Clear face selection</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => setFacePick(undefined)}>Done brushing</button>
          </div>
        </div>}
        {activeSculpt && <div className="ruler-options" role="group" aria-label="Sculpt brush">
          <label>Brush <select value={activeSculpt.brush.mode} disabled={Boolean(busy)} onChange={event =>
            setSculpt({ ...activeSculpt, brush: { ...activeSculpt.brush, mode: event.target.value === "lower" ? "lower" : "raise" } })}>
            <option value="raise">Raise</option><option value="lower">Lower</option>
          </select></label>
          <label>Radius (mm) <input type="range" min={sculptRadiusRange.min} max={sculptRadiusRange.max}
            value={activeSculpt.brush.radiusMm} disabled={Boolean(busy)} onChange={event =>
              setSculpt({ ...activeSculpt, brush: { ...activeSculpt.brush, radiusMm: event.target.valueAsNumber } })} />
            <output>{activeSculpt.brush.radiusMm}</output></label>
          <label>Strength (%) <input type="range" min={sculptStrengthRange.min} max={sculptStrengthRange.max}
            value={activeSculpt.brush.strength} disabled={Boolean(busy)} onChange={event =>
              setSculpt({ ...activeSculpt, brush: { ...activeSculpt.brush, strength: event.target.valueAsNumber } })} />
            <output>{activeSculpt.brush.strength}</output></label>
          <button type="button" disabled={Boolean(busy)} onClick={() => setSculpt(undefined)}>Done sculpting</button>
          <small>Drag on the solid to sculpt. Each stroke is one undo step.</small>
        </div>}
        {activeRuler && <div className="ruler-options" role="group" aria-label="Ruler options">
          <label><input type="checkbox" checked={snapRuler} onChange={event => setSnapRuler(event.target.checked)} /> Snap to corners and grid</label>
          <label><input type="checkbox" checked={keepRulerStart} onChange={event => setKeepRulerStart(event.target.checked)} /> Keep first point</label>
          <button type="button" onClick={() => setRulerReset(previous => previous + 1)}>Clear ruler</button>
          {selection.length === 1 && selected && <small>
            Size {localDimensions(selected).map((length, axis) => units.format(length * selected.transform.scale[axis])).join(" × ")} mm
          </small>}
        </div>}
        {activeClearance && <ClearancePanel names={activeClearance.objects.map(object => object.name)}
          reading={activeClearance.reading} targetMm={minimumClearance} onTarget={setMinimumClearance}
          onClose={() => setClearance(undefined)} />}
        {activeWallMap && <WallThicknessLegend map={activeWallMap} targetMm={minimumWall}
          onTarget={setMinimumWall} onClose={() => setFacePick(undefined)} />}
        {probingThickness && <div role="status" className="plate-tag face-pick-hint">
          {thicknessReading ? `Wall thickness ${thicknessReading.distanceMm.toLocaleString(undefined, { maximumFractionDigits: 6 })} mm · Click another point or press Esc`
            : busy ? "Measuring wall thickness…" : "Click a face to measure inward. Press Esc to cancel."}
        </div>}
        {pickingFlatFace && <div role="status" className="plate-tag face-pick-hint">
          Click the face to place on the build plate. Press Esc to cancel.
        </div>}
        {!visibleObjects.length && !aiActive && !placingShape && !activeRuler && <div className="stage-guide">
          <strong>{objects.length ? "All objects hidden" : "Start with a shape"}</strong>
          <span>{objects.length ? "Use Show in the object list to reveal a shape." : "Choose a shape from the library, or import a model you already have."}</span>
        </div>}
        <div className="stage-bottom">
          <span className="axes" aria-hidden="true"><b>X</b><b>Y</b><b>Z</b></span>
          <div className="view-buttons" role="group" aria-label="Viewport display">
            {workspace === "create" ? <>
              <select aria-label="Display mode" title="Change how objects appear in the viewport"
                value={viewAppearance} onChange={event => setViewAppearance(event.target.value as ViewAppearance)}>
                <option value="shaded">Shaded</option>
                <option value="wireframe">Wireframe</option>
                <option value="xray">X-ray</option>
              </select>
              <select aria-label="Camera view" value={cameraView} onChange={event => requestView(event.target.value as CameraView)}>
                <option value="iso">Perspective 3D</option>
                <option value="orthographic">Orthographic 3D</option>
                <optgroup label="Orthographic views">
                  <option value="top">Top</option><option value="bottom">Bottom</option>
                  <option value="front">Front</option><option value="back">Back</option>
                  <option value="left">Left</option><option value="right">Right</option>
                </optgroup>
              </select>
              <button type="button" title="Fit the selection or the whole design" onClick={() => requestView("fit")}>Fit</button>
            </> : ([["iso", "3D"], ["top", "Top"], ["front", "Front"], ["fit", "Fit"]] as const).map(([key, label]) =>
              <button key={key} onClick={() => requestView(key)}>{label}</button>)}
          </div>
        </div>
        </>}
      </section>

      {aiActive ? <aside className="properties" aria-label="AI design">
        <AiDesign ai={ai} busy={Boolean(busy)} accept={acceptAi} see={openShowcase} />
      </aside> : resinMode ? <aside className="properties" aria-label="Resin print review">
        <ResinReview supports={resinSupports} showLayer={setResinLayer} format={resinFormat} engine={resinEngine} issue={resinIssue} checking={checkingResinFit} slicing={!!resinJob}
          job={placingDrain ? undefined : currentResin} disabled={!!busy} prepare={prepareForResin} slice={sliceResin} cancel={cancelResin} save={saveResin} projectId={project.id}
          configure={() => void perform("Locating PrusaSlicer…", async () => setResinEngine({ format: resinFormat, status: await window.studio.chooseResinEngine(resinFormat) }))} />
      </aside> : workspace === "print" ? <aside className="properties" aria-label="Print review">
        <PrintReview engine={engine} preparing={checkingPrintFit} issue={customEditor ? "Apply or cancel your printer profile changes before slicing." : checkIssue} summarizing={!!sliceJob}
          busy={!!busy} hasObjects={!!objects.length} job={readySlice} displayModel={fitIssue} settings={printSettings}
          check={refreshEngine} configure={configureSlicer} usePlate={prepareForPrinter}
          projectId={project.id} slice={() => sliceCurrent()} sliceForBambu={() => sliceCurrent(true)} cancel={cancelPrint} save={savePrint} handoff={sendToBambu} />
      </aside> : <aside className="properties" aria-label={workspace === "prepare" ? "Model checks" : "Object properties"} inert={Boolean(busy)}>
        {workspace === "prepare" ? <>
          <div className="panel-kicker">Model checks</div>
          {selected?.locked ? <div className="no-selection">
            <h2>{selected.name}</h2><p>Locked. Unlock this object in Design to edit its geometry.</p>
          </div> : <PreparePanel selected={selected} mesh={selectedMesh} fit={fits.find(item => item.id === selected?.id)}
            scanning={scanning} activeRepair={activeRepair} preview={repairSelection} place={placeSelection}
            surface={surface} issue={selectedIssue} pickIssue={kind => setEdgeIssue(kind && selectedMesh ? { mesh: selectedMesh, kind } : null)}
            showAfter={showAfter => setRepair(previous => previous ? { ...previous, showAfter } : null)}
            booleanOptions={{ objects: selected?.group ? [] : objects.filter(object => !object.group && !object.locked), tool: booleanTool, choose: setBooleanTool, apply: combineSelection }}
            support={{ angle: supportAngle, changeAngle: setSupportAngle, report: supportReport, scan: scanSupports,
              clear: () => setSupportScan(undefined), setup: () => {
                updatePrintSettings({ ...printSettings, supports: "automatic" });
                changeWorkspace("print");
              } }}
            apply={applyRepair} discard={() => { setRepair(null); setStatus("Repair preview discarded."); }} />}
        </> : activeSimplify ? <MeshSimplifyEditor draft={activeSimplify} busy={Boolean(busy)}
          setDraft={setSimplifyDraft} run={previewSimplification} apply={applySimplification}
          close={() => { setSimplifyDraft(undefined); setError(""); }} />
        : inspecting && selected ? <DesignInspection object={selected} inspection={inspection}
          close={toggleInspection} busy={Boolean(busy)}
          split={editableDesignSelection && totalObjects - designObjectCount([selected]) + 2 <= maxObjects ? splitInspectedObject : undefined} /> : <>
        <div className="panel-kicker">Properties</div>
        {selection.length > 1 ? <div className="no-selection">
          <h2>{onlyBundle ? `Bundle · ${selection.length} objects` : `${selection.length} objects selected`}</h2>
          <p>{editableDesignSelection
            ? "Use the viewport handles to move, resize or rotate the selection. Resize scales the objects and their spacing together."
            : "Show and unlock the selected objects to edit them together."}</p>
          <div className="object-state-actions">
            <button type="button" onClick={() => changeDesignObjectState(selection, "hidden", true)}>Hide selected</button>
            <button type="button" onClick={() => changeDesignObjectState(selection, "hidden", false)}>Show selected</button>
            <button type="button" onClick={() => changeDesignObjectState(selection, "locked", true)}>Lock selected</button>
            <button type="button" onClick={() => changeDesignObjectState(selection, "locked", false)}>Unlock selected</button>
            {canToggleTransparency && <button type="button" title="Toggle transparency (T)" aria-pressed={selectionIsTransparent}
              onClick={toggleSelectionTransparency}>Transparent</button>}
          </div>
          {aligningSelection && <DesignAlignment key={selectionKey} objects={groupSelection}
            defaultReference={chosen ?? undefined} expanded align={alignSelectedObjects} />}
          {onlyBundle && <ul aria-label="Bundle members">{groupSelection.map(object => <li key={object.id}>{object.name}</li>)}</ul>}
          {hasBundleSelection && <p>Unbundle to align objects or use Add, Divide, and Intersect.</p>}
          {editableDesignSelection && !hasBundleSelection && !canGroup && <p>Add uses 2 to 32 objects, including a solid or group. Groups can nest up to 8 levels.</p>}
          {more && editableDesignSelection && !hasBundleSelection && !twoSelectedSolids && <p>Divide and Intersect use two solids.</p>}
          <button type="button" onClick={() => applySelection([], "replace")}>Clear selection</button>
        </div> : selected && !editableDesignSelection ? <div className="no-selection">
          <h2>{selected.name}</h2>
          <p>{selected.hidden && selected.locked ? "Hidden and locked." : selected.hidden ? "Hidden in Design." : "Locked."}</p>
          <div className="plate-details"><strong>Local size</strong>
            <span>{localDimensions(selected).map(value => units.format(value)).join(" × ")} mm</span></div>
        </div> : selected ? <>
          {selected.componentLink && <fieldset className="group-tools">
            <legend>Linked component</legend>
            <p>{selected.componentLink.name} · revision {componentRevision(selected.componentLink)}</p>
            <p>Edits to the shape or material update every linked instance in this project.</p>
            <button type="button" disabled={Boolean(busy || editMember)}
              onClick={() => refreshAssetCopies(selected.componentLink!.assetId)}>Refresh from Assets</button>
            <button type="button" disabled={Boolean(busy || editMember)} onClick={detachSelectedComponent}>Make independent</button>
            {!selected.role && !editingMember && !selectedAssetPattern &&
              totalObjects + designObjectCount([selected]) <= maxObjects &&
              <button type="button" disabled={Boolean(busy)}
                onClick={() => setAssetPatternAnchorId(selected.id)}>Create linked pattern</button>}
            {selectedAssetPattern && !editingMember && <fieldset className="group-tools">
              <legend>{selectedAssetPattern.settings.kind === "linear" ? "Linear pattern" : "Circular pattern"}</legend>
              <p>{selectedAssetPattern.settings.count} instances · {selectedAssetPattern.settings.kind === "linear"
                ? `${units.format(selectedAssetPattern.settings.spacing)} mm along ${selectedAssetPattern.settings.axis}`
                : `${units.format(selectedAssetPattern.settings.radius)} mm radius · ${units.format(assetPatternAngleStep(selectedAssetPattern.settings))}° between copies`}</p>
              {Boolean(selectedAssetPattern.rotationDeg) && <p>Pattern rotation {units.format(selectedAssetPattern.rotationDeg!)}°</p>}
              <button type="button" disabled={Boolean(busy || objects.some(object =>
                selectedAssetPattern.memberIds.includes(object.id) && (object.locked || object.hidden)))}
                onClick={() => setAssetPatternTransformId(selectedAssetPattern.memberIds[0])}>Move and rotate pattern</button>
              <button type="button" disabled={Boolean(busy || objects.some(object =>
                selectedAssetPattern.memberIds.includes(object.id) && (object.locked ||
                  (object.id === selectedAssetPattern.memberIds[0] && object.hidden))))}
                onClick={() => setAssetPatternAnchorId(selectedAssetPattern.memberIds[0])}>Edit linked pattern</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => {
                edit({ op: "remove-asset-pattern", anchorId: selectedAssetPattern.memberIds[0] });
                setStatus("Pattern removed. The component copies are still linked to Assets.");
              }}>Remove pattern</button>
            </fieldset>}
          </fieldset>}
          {browsedGroup?.group && <fieldset className="group-tools">
            <legend>{browsedGroup.linkedPattern ? "Linked pattern" : browsedGroup.group.operation === "bundle" ? "Bundle members" : "Group members"}</legend>
            {browsedGroup.linkedPattern && <p>{browsedGroup.linkedPattern.count} instances · {units.format(browsedGroup.linkedPattern.spacing)} mm spacing</p>}
            {browsedGroup === selected && selected.linkedPattern && <button type="button" disabled={Boolean(busy)}
              onClick={() => setLinkedPatternEditor(selected)}>Edit linked pattern</button>}
            {browsedPath.length > 0 && <nav aria-label="Group path">
              {[selected, ...browsedPath].map((group, index) => <button type="button" key={index}
                aria-current={group === browsedGroup ? "location" : undefined} disabled={Boolean(busy)}
                onClick={() => setEditingMember(index ? { groupId: selected.id, path: browsedPath.slice(0, index).map(node => node.id) } : undefined)}>
                {group.name}
              </button>)}
            </nav>}
            {(browsedGroup.linkedPattern ? browsedGroup.group.members.slice(0, 1) : browsedGroup.group.members).map(child => <button type="button" key={child.id}
              aria-pressed={member === child} disabled={Boolean(busy)}
              onClick={() => {
                const path = browsedPath.map(node => node.id);
                if (member !== child) path.push(child.id);
                setEditingMember(path.length ? { groupId: selected.id, path } : undefined);
              }}>
              {browsedGroup.linkedPattern ? "Edit linked source" : `${child.name} · ${child.group ? "Group" : child.role ? "Hole" : "Solid"}`}
            </button>)}
            {member ? <button type="button" disabled={Boolean(busy)} onClick={() => setEditingMember(undefined)}>Done editing member</button>
              : <button type="button" disabled={Boolean(busy)} onClick={ungroup}>{selected.linkedPattern ? "Unlink copies" : selected.group?.operation === "bundle" ? "Unbundle" : "Ungroup"}</button>}
          </fieldset>}
          {aiEditableSelection && !editMember && <button type="button" disabled={Boolean(busy)} onClick={() => {
            openStudio("ai");
            ai.start(aiEditableSelection.plan, "Your design", { ids: aiEditableSelection.ids, name: aiEditableSelection.ids.length > 1 ? aiEditableSelection.plan.title : selected.name });
          }}>Change with AI</button>}
          {canDescribePath(memberPath) && !hasBundleSelection && <button type="button" disabled={Boolean(busy)}
            onClick={() => beginDescribe(memberPath)}>Describe selected edit</button>}
          {more && !selected.componentLink && !selected.group && !selected.role && !editMember && totalObjects + 2 <= maxObjects &&
            <button type="button" disabled={Boolean(busy)} onClick={() => setLinkedPatternEditor(selected)}>Create linked pattern</button>}
          {all && canSculpt && <fieldset className="group-tools">
            <legend>Face and shell editing</legend>
            <button type="button" aria-pressed={choosingMeshFace} disabled={Boolean(busy)} onClick={() => beginFacePick("mesh-face")}>Select face</button>
            {canBrushFaces && <button type="button" aria-pressed={Boolean(brushingFaces)} disabled={Boolean(busy)}
              onClick={() => {
                if (brushingFaces) setFacePick(undefined);
                else { setFaceBrushMode("select"); beginFacePick("mesh-brush"); }
              }}>Brush select faces</button>}
            {!brushingFaces && !!brushedFaces?.length && <span>{brushedFaces.length} mesh faces selected</span>}
            {!shellRecipe && <button type="button" aria-pressed={choosingSurfaceShellOpening} disabled={Boolean(busy)}
              onClick={() => beginFacePick("surface-shell-opening")}>Place surface openings</button>}
            {shellRecipe && <button type="button" disabled={Boolean(busy) || Boolean(activeShellPlacement)} onClick={beginMeshShell}>
              {savedSurfaceShell ? "Edit shell and openings" : "Edit shell thickness"}
            </button>}
            {savedSurfaceShell && <button type="button" disabled={Boolean(busy) || Boolean(activeShellPlacement)}
              onClick={() => beginShellPositionEdit()}>Edit opening positions</button>}
          </fieldset>}
          {all && canSculpt && <button type="button" disabled={Boolean(busy)} onClick={beginMeshPattern}>
            {selected.source.kind === "mesh" && selected.source.meshPattern ? "Edit lattice or perforations" : "Lattice and perforations"}
          </button>}
          {all && selectedMesh && !selected.group && selected.role !== "hole" && <fieldset className="group-tools">
            <legend>Mesh editing</legend>
            <button type="button" disabled={Boolean(busy)} onClick={() => beginSimplify("simplify")}>Simplify mesh</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => beginSimplify("remesh")}>Remesh</button>
            <button type="button" disabled={Boolean(busy) || totalObjects >= maxObjects}
              onClick={separateSelectedMesh}>Separate disconnected solids</button>
          </fieldset>}
          {editMember ? <DesignInspector key={`member/${memberPath.map(node => node.id).join("/")}/${editMember.name}/${memberEditReset}`} object={editMember}
            defaultColor={defaultDesignColor(memberParent?.group?.members.findIndex(child => child.id === editMember.id) ?? 0)}
            setGroupColorMode={editMember.group ? setMemberGroupColorMode : undefined} update={updateGroupMember}
            updateFinish={editMember.group?.finish ? finish => updateLegacyFinish(finish, true) : undefined}
            editEdges={edgeEditableObject(editMember, maxTranslationMm) ? () => beginEdgeTreatment(editMember, true) : undefined}
            editDabbleRecipe={editMember.source.kind === "mesh" && editMember.source.dabbleRecipe ? () => beginDabbleRecipe(editMember, true) : undefined}
            editLoft={editMember.source.kind === "loft" ? () => beginLoft(editMember, true) : undefined}
            editSweep={editMember.source.kind === "sweep" ? () => beginSweep(editMember, true) : undefined}
            editRevolve={editMember.source.kind === "revolve" ? () => beginRevolve(editMember, true) : undefined}
            editPart={editMember.source.kind === "part" ? () => editPart(editMember, true) : undefined}
            editSketch={editMember.source.kind === "extrusion" ? () => beginSketch(editMember, true) : undefined} changeRole={editMember.group || memberParent?.linkedPattern || memberParent?.group?.operation === "intersection" ? undefined : hole => updateGroupMember(setHole(editMember, hole))} />
          : <DesignInspector key={`${selected.id}/${selected.name}/${memberEditReset}`} object={selected}
            defaultColor={defaultDesignColor(visibleObjects.indexOf(selected))}
            setGroupColorMode={selected.group ? setGroupColorMode : undefined}
            updateFinish={selected.group?.finish ? finish => updateLegacyFinish(finish) : undefined}
            update={object => edit({ op: "update", object })}
            editEdges={edgeEditableObject(selected, maxTranslationMm) ? () => beginEdgeTreatment(selected) : undefined}
            editDabbleRecipe={selected.source.kind === "mesh" && selected.source.dabbleRecipe ? () => beginDabbleRecipe(selected) : undefined}
            editLoft={selected.source.kind === "loft" ? () => beginLoft(selected) : undefined}
            editSweep={selected.source.kind === "sweep" ? () => beginSweep(selected) : undefined}
            editRevolve={selected.source.kind === "revolve" ? () => beginRevolve(selected) : undefined}
            editPart={selected.source.kind === "part" ? () => editPart(selected) : undefined}
            addLid={selected.source.kind === "part" && selected.source.part.kind === "enclosure" && totalObjects < maxObjects
              ? () => beginMatchingLid(selected) : undefined}
            addNut={selected.source.kind === "part" && selected.source.part.kind === "bolt" && totalObjects < maxObjects
              ? () => beginMatchingNut(selected) : undefined}
            editSketch={selected.source.kind === "extrusion" ? () => beginSketch(selected) : undefined}
            changeRole={selected.group ? undefined : hole => edit({ op: "update", object: setHole(selected, hole) })}
            actions={{ remove, availableCopies: Math.floor((maxObjects - totalObjects) / designObjectCount([selected])),
              mirror: mirrorSelection, pattern: patternSelection, duplicate: () => duplicateSelection("beside"),
              duplicateInPlace: () => duplicateSelection("in-place"),
              repeatDuplicate: duplicateStep ? () => duplicateSelection("repeat") : undefined, place: placeSelection,
              references: visibleObjects.filter(object => object.id !== selected.id), align: alignSelection }} />}
        </> : <div className="no-selection">
          <h2>{more ? "No object selected" : "Nothing picked yet"}</h2><p>{more ? "Select an object to enter exact dimensions, move it or rotate it."
            : "Click a shape to change its size, move it or turn it. To join shapes, click one, then hold Shift and click the others."}</p>
          <div className="plate-details"><strong>Build plate</strong><span>{plate.map(value => units.format(value)).join(" × ")} mm</span></div>
        </div>}
        </>}
      </aside>}
    </main>

    {dabbleEditor && <DabbleRecipeEditor initial={dabbleEditor.recipe} apply={editDabbleRecipe} close={() => setDabbleEditor(undefined)} />}
    {edgeEditor && <EdgeTreatmentEditor source={edgeEditor.object.source}
      scaled={edgeEditor.object.transform.scale.some(value => value !== 1)} apply={finishEdgeTreatment}
      close={() => setEdgeEditor(undefined)} />}
    {loftEditor && <LoftEditor initial={loftEditor.loft} editing={Boolean(loftEditor.target)}
      apply={finishLoft} close={() => setLoftEditor(undefined)} />}
    {sweepEditor && <SweepEditor initial={sweepEditor.sweep} editing={Boolean(sweepEditor.target)}
      apply={finishSweep} close={() => setSweepEditor(undefined)} />}
    {revolveEditor && <RevolveEditor initial={revolveEditor.revolve} editing={Boolean(revolveEditor.target)}
      apply={finishRevolve} close={() => setRevolveEditor(undefined)} />}
    {animationOpen && workspace === "create" && <AnimationDialog objects={previewObjects} tracks={history.current.animation ?? []}
      meshes={meshes} plate={plate} diameter={roundBed} initialId={chosen}
      saveKey={(objectId, key) => edit({ op: "save-animation-key", objectId, key })}
      removeKey={(objectId, timeMs) => edit({ op: "remove-animation-key", objectId, timeMs })}
      close={() => setAnimationOpen(false)} />}
    {showcase && <ShowcaseDialog data={showcase} save={(bytes, name) => window.studio.exportModel("png", bytes, name)} close={() => setShowcase(undefined)} />}
    {explodedDraft && <ExplodedViewDialog data={explodedDraft} close={() => setExplodedDraft(undefined)} />}
    {turntableDraft && <TurntableDialog turntable={turntableDraft.view} busy={Boolean(busy)}
      failure={turntableDraft.failure} save={saveTurntable} close={() => setTurntableDraft(undefined)} />}
    {drawingSheet && <DrawingSheetDialog title={drawingObjects.length === 1 ? drawingObjects[0].name : draftTitle}
      count={drawingObjects.length} apply={exportDrawing} close={() => setDrawingSheet(false)} />}
    {packing && <PackingDialog selectable={selectedPackingCount} count={movableCount} round={roundBed !== undefined}
      busy={Boolean(busy)} failure={packing.failure} apply={applyPacking} close={() => setPacking(undefined)} />}
    {shellEditor && <MeshShellEditor initial={shellEditor.wallMm} busy={Boolean(busy)} failure={shellEditor.failure}
      preserveCavities={shellEditor.preserveCavities} surface={Array.isArray(shellEditor.openings) ? undefined : shellEditor.openings}
      editPositions={savedSurfaceShell ? beginShellPositionEdit : undefined}
      apply={finishMeshShell} close={() => setShellEditor(undefined)} />}
    {meshPatternEditor && <MeshPatternEditor initial={meshPatternEditor.settings} busy={Boolean(busy)}
      failure={meshPatternEditor.failure} apply={finishMeshPattern} close={() => setMeshPatternEditor(undefined)} />}
    {partEditor && <PartEditor initial={partEditor.part} editing={Boolean(partEditor.target)}
      apply={finishPart} cancel={() => setPartEditor(undefined)} />}
    {reliefImport && <ImageReliefDialog name={reliefImport.name} image={reliefImport.image} failure={reliefImport.failure}
      busy={Boolean(busy)} apply={finishImageRelief} close={() => setReliefImport(undefined)} />}
    {artworkImport && <ArtworkImportDialog name={artworkImport.name} format={artworkImport.format} profiles={artworkImport.profiles}
      apply={extrudeArtwork} close={() => setArtworkImport(undefined)} />}
    {describing && describing.revision === history.current && workspace === "create" && <DescribeEditDialog
      object={groupPathOnPlate(describing.path).at(-1)!}
      center={groupPathOnPlate(describing.path).at(-2)?.transform.translationMm} busy={Boolean(busy)}
      failure={describing.failure} apply={applyDescribed} close={() => setDescribing(undefined)} />}
    {faceSketch && <FaceSketchEditor reference={faceSketch.reference} faceName={faceSketch.target.name}
      guides={guidesOnFace(faceSketch.target, faceSketch.plane)} guideCount={faceSketch.target.layoutGuides?.length ?? 0}
      busy={Boolean(busy)} error={error} apply={finishFaceSketch} saveGuides={guides => saveFaceGuides(guides)}
      clearGuides={() => saveFaceGuides([], true)} close={() => setFaceSketch(undefined)} />}
    {transformedAssetPattern && <AssetPatternTransform kind={transformedAssetPattern.settings.kind}
      apply={finishAssetPatternTransform} close={() => setAssetPatternTransformId(undefined)} />}
    {assetPatternAnchor && <LinkedPatternEditor asset initial={editedAssetPattern?.settings} maxCount={maxAssetPatternCount}
      apply={finishAssetPattern} close={() => setAssetPatternAnchorId(undefined)} />}
    {linkedPatternEditor && <LinkedPatternEditor initial={linkedPatternEditor.linkedPattern}
      maxCount={Math.min(maxGroupMembers, maxObjects - totalObjects + (linkedPatternEditor.linkedPattern?.count ?? 0))}
      apply={finishLinkedPattern} close={() => setLinkedPatternEditor(undefined)} />}
    {sketchEditor && <SketchEditor initial={sketchEditor.sketch} editing={Boolean(sketchEditor.target)}
      plane={sketchEditor.plane} apply={finishSketch} close={() => setSketchEditor(undefined)} />}
    {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
    {importNotice && <div className="error-banner import-notice" role="status"><span>{importNotice}</span>
      <button onClick={() => setImportNotice("")} aria-label="Dismiss import notice">×</button></div>}
    {!level && recovery.ready && <WelcomeDialog choose={changeLevel} />}
    {recovery.info && !recovery.ready && <RecoveryDialog info={recovery.info} busy={Boolean(busy)} restore={restoreWork} discard={discardWork} />}
    <footer className="statusbar">
      <span role="status" className={busy ? "working" : ""}><span aria-hidden="true" />{busy ?? status}</span>
      <span>Millimetres <span className="divider">/</span> Drag to orbit · Scroll to zoom</span>
    </footer>
    <dialog ref={confirm} onCancel={() => setIntent(null)}>
      <h2>Discard unsaved changes?</h2><p>Save the current project to keep your edits.</p>
      <div className="dialog-buttons"><button autoFocus onClick={() => setIntent(null)}>Keep editing</button>
        <button className="primary" onClick={() => { const next = intent; setIntent(null); if (next) openOrNew(next, true); }}>Discard changes</button></div>
    </dialog>
  </div></CostingContext.Provider></LevelContext.Provider>;
}

createRoot(document.getElementById("root")!).render(<ErrorScreen><Studio /></ErrorScreen>);
