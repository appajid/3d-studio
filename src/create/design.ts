import { assetPatternCopies, isAssetPatternSettings, resizeAssetPattern, sweepAssetPattern, transformAssetPattern, validAssetPatternMembers, type AssetPattern } from "./asset-pattern";
import { componentLinkKey, componentRevision, componentSourceChanged, detachComponentTree, linkedComponentChanges, synchronizeComponentSources, type ComponentLink } from "./component-links";
import type { LayoutGuide } from "./layout-guides";
import type { LinkedPattern } from "./linked-pattern";
import type { DesignMaterial } from "./material-mass";
import { pruneMeshFaceSelections, type MeshFaceSelection } from "./mesh-face-selection";
import type { MeshShell } from "./mesh-shell";
import { maxAnimationKeys, maxAnimationTracks, validAnimationKey, validAnimationTime, type AnimationKey, type AnimationTrack } from "./animation";
import type { MeshPattern } from "./mesh-pattern";
import { dabbleRecipeName, type DabbleRecipe } from "./dabble-recipe";
import { catalogShapes, isCatalogShape, type CatalogShape } from "./catalog-shapes";
import type { SolidFinish } from "./solid-finish";
import type { RoundedPrimitive } from "./rounded-primitive";
import type { EdgeTreatment } from "./edge-treatment";
import type { AssemblyPlace } from "./assembly";
import type { AiPlan } from "../ai/plan";
import type { ProjectCosting } from "../print/cost";
import { loftBounds, type Loft } from "./loft";
import { sweepBounds, type Sweep } from "./sweep";
import { revolveBounds, type Revolve } from "./revolve";
import { partCatalog, partDimensions, type Part } from "./parts";
import { sketchDimensions, type Sketch } from "./sketch";
import type { FilamentPlan } from "../print/filaments";
import type { ResinPlateSetup } from "../print/resin";
import type { PrintSettings } from "../print/setup";

export type Vec3 = [number, number, number];
export type Quaternion = [number, number, number, number];
export type Primitive = "box" | "sphere" | "cylinder" | "cone" | "wedge" | "prism" | "tube" | CatalogShape;
export type PrimitiveParameters = {
  widthMm: number; depthMm: number; heightMm: number;
  topPercent?: number; sides?: number; borePercent?: number; text?: string;
};
export const shapeControls = {
  cone: { key: "topPercent", label: "Top width (%)", min: 0, max: 100, initial: 0 },
  prism: { key: "sides", label: "Number of sides", min: 3, max: 24, initial: 6 },
  tube: { key: "borePercent", label: "Opening width (%)", min: 10, max: 90, initial: 60 },
} as const;
export function shapeControl(primitive: Primitive) {
  return primitive === "cone" || primitive === "prism" || primitive === "tube" ? shapeControls[primitive] : undefined;
}
export interface Transform {
  translationMm: Vec3;
  rotation: Quaternion;
  scale: Vec3;
  mirroredX?: true;
  shear?: Vec3;
}
export type Source =
  | { kind: "loft"; loft: Loft }
  | { kind: "sweep"; sweep: Sweep }
  | { kind: "revolve"; revolve: Revolve }
  | { kind: "part"; part: Part }
  | { kind: "extrusion"; sketch: Sketch }
  | { kind: "primitive"; primitive: Primitive; parameters: PrimitiveParameters; edgeTreatment?: EdgeTreatment; rounding?: RoundedPrimitive }
  | { kind: "mesh"; assetPath: string; dimensionsMm: Vec3; repairInputs?: string[]; constructionInputs?: string[]; dabbleRecipe?: DabbleRecipe; meshPattern?: MeshPattern; meshShell?: MeshShell };
export type GroupOperation = "union" | "intersection" | "bundle";
export interface ObjectNode {
  id: string;
  name: string;
  plateId: string;
  transform: Transform;
  source: Source;
  faceSelection?: MeshFaceSelection;
  layoutGuides?: LayoutGuide[];
  linkedPattern?: LinkedPattern;
  componentLink?: ComponentLink;
  role?: "hole";
  color?: string;
  opacityPercent?: number;
  designMaterial?: DesignMaterial;
  colorMode?: "members";
  /** The adjustable design this part was made from. */
  aiPlan?: AiPlan;
  assembly?: AssemblyPlace;
  hidden?: true;
  locked?: true;
  group?: { members: ObjectNode[]; centerMm: Vec3; operation?: Exclude<GroupOperation, "union">; bundles?: DesignBundle[]; finish?: SolidFinish };
}
export type DesignNote = { id: string; point: Vec3; text: string };
export interface DesignBundle { id: string; memberIds: string[] }
export interface Design {
  revision: number;
  objects: ObjectNode[];
  plateSizeMm?: Vec3;
  notes?: DesignNote[];
  animation?: AnimationTrack[];
  bundles?: DesignBundle[];
  assetPatterns?: AssetPattern[];
}
export interface ModelAsset {
  path: string;
  name: string;
  bytes: Uint8Array;
}
export interface PlateWorkspace {
  plate: { id: string; title: string; sizeMm: Vec3 };
  design: Design;
  printSetup?: PrintSettings;
  filamentPlan?: FilamentPlan;
  resinSetup?: ResinPlateSetup;
}
export interface Project extends PlateWorkspace {
  id: string;
  title: string;
  createdAt: string;
  revision: number;
  assets: ModelAsset[];
  otherPlates?: PlateWorkspace[];
  costing?: ProjectCosting;
}

export const maxPlates = 8;

export function plateWorkspace(project: PlateWorkspace): PlateWorkspace {
  const { plate, design, printSetup, filamentPlan, resinSetup } = project;
  return { plate, design, ...(printSetup ? { printSetup } : {}), ...(filamentPlan ? { filamentPlan } : {}), ...(resinSetup ? { resinSetup } : {}) };
}

export function activatePlate(project: Project, nextId: string): Project {
  if (project.plate.id === nextId) return project;
  const all = [plateWorkspace(project), ...(project.otherPlates ?? [])];
  const next = all.find(item => item.plate.id === nextId);
  if (!next) throw new Error("That build plate is no longer available.");
  const { printSetup, filamentPlan, resinSetup, ...rest } = project;
  return { ...rest, ...next, otherPlates: all.filter(item => item !== next) };
}
export type ObjectState = "hidden" | "locked";

export function visibleDesignObjects(objects: ObjectNode[]): ObjectNode[] {
  return objects.some(object => object.hidden) ? objects.filter(object => !object.hidden) : objects;
}

export type Edit =
  | { op: "insert"; object: ObjectNode }
  | { op: "insert-many"; objects: ObjectNode[]; bundles?: DesignBundle[] }
  | { op: "bundle"; bundle: DesignBundle }
  | { op: "unbundle"; ids: readonly string[] }
  | { op: "set-asset-pattern"; pattern: AssetPattern }
  | { op: "remove-asset-pattern"; anchorId: string }
  | { op: "transform-asset-pattern"; anchorId: string; moveMm: Vec3; turnDeg: number }
  | { op: "resize-asset-pattern"; anchorId: string; sizeMm: number }
  | { op: "sweep-asset-pattern"; anchorId: string; sweepDeg: number }
  | { op: "update"; object: ObjectNode }
  | { op: "update-many"; objects: ObjectNode[] }
  | { op: "refresh-components"; objects: ObjectNode[] }
  | { op: "remove"; id: string }
  | { op: "object-state"; ids: readonly string[]; field: ObjectState; enabled: boolean }
  | { op: "replace-objects"; removeIds: string[]; objects: ObjectNode[]; bundles?: DesignBundle[] }
  | { op: "combine"; object: ObjectNode; toolId: string }
  | { op: "plate-size"; sizeMm: Vec3 }
  | { op: "save-note"; note: DesignNote }
  | { op: "remove-note"; id: string }
  | { op: "save-animation-key"; objectId: string; key: AnimationKey }
  | { op: "remove-animation-key"; objectId: string; timeMs: number };

export const primitiveNames: Record<Primitive, string> = {
  box: "Box", sphere: "Sphere", cylinder: "Cylinder", cone: "Cone", wedge: "Wedge", prism: "Polygonal prism", tube: "Tube",
  ...Object.fromEntries(Object.entries(catalogShapes).map(([id, shape]) => [id, shape.name])),
} as Record<Primitive, string>;
export function objectKind(object: ObjectNode) {
  if (object.group?.finish && object.group.members.length === 1) return "Editable edge treatment";
  if (object.group?.operation === "bundle") return "Editable treated bundle";
  if (object.group) return object.group.operation === "intersection" ? "Editable intersection" : "Editable group";
  if (object.source.kind === "mesh") return object.source.dabbleRecipe ? dabbleRecipeName(object.source.dabbleRecipe.kind) : "Mesh";
  if (object.source.kind === "extrusion") return "Extrusion";
  if (object.source.kind === "revolve") return "Revolve";
  if (object.source.kind === "sweep") return "Sweep";
  if (object.source.kind === "loft") return "Loft";
  if (object.source.kind === "part") return partCatalog[object.source.part.kind].name;
  return primitiveNames[object.source.primitive];
}
export function isLibraryShape(primitive: Primitive) {
  return primitive !== "box" && primitive !== "sphere" && primitive !== "cylinder";
}
export const projectFormat = "3d-studio-project";
export const maxModelBytes = 36 * 1024 * 1024;
export const maxObjects = 500;
export const maxGroupMembers = 32;
export const maxGroupDepth = 8;

export function groupDepth(object: ObjectNode): number {
  return object.group ? 1 + Math.max(...object.group.members.map(groupDepth)) : 0;
}

export function* designTree(objects: readonly ObjectNode[]): Generator<ObjectNode> {
  for (const object of objects) {
    yield object;
    if (object.group) yield* designTree(object.group.members);
  }
}

export function reidentifyDesignObject(node: ObjectNode, plateId: string, nextId: () => string) {
  node.id = nextId();
  node.plateId = plateId;
  delete node.hidden;
  delete node.locked;
  const group = node.group;
  if (!group) return;
  const ids = new Map<string, string>();
  for (const member of group.members) {
    const previous = member.id;
    reidentifyDesignObject(member, plateId, nextId);
    ids.set(previous, member.id);
  }
  if (group.bundles) group.bundles = remapBundles(group.bundles, ids, nextId);
}

export function remapBundles(bundles: readonly DesignBundle[], ids: ReadonlyMap<string, string>, nextId: () => string) {
  return bundles.map(bundle => ({ id: nextId(), memberIds: bundle.memberIds.map(id => ids.get(id) ?? id) }));
}

export function designObjectCount(objects: readonly ObjectNode[]): number {
  return objects.reduce((count, object) => count + (object.group ? designObjectCount(object.group.members) : 1), 0);
}
export const maxDesignNotes = 32;
export const maxNoteLength = 400;
export function validDesignNoteText(text: unknown): text is string {
  return typeof text === "string" && Boolean(text.trim()) &&
    text.length <= maxNoteLength && !/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f]/.test(text);
}
export const maxAssets = 500;
export const maxRepairSteps = 32;
export const maxProjectAssetBytes = 160 * 1024 * 1024;
export const maxCoordinate = 10000;
export const maxTranslationMm = maxCoordinate * 2;

export function newProject(id: string, plateId: string, createdAt: string): Project {
  return {
    id, title: "Untitled project", createdAt, revision: 0,
    plate: { id: plateId, title: "Plate 1", sizeMm: [220, 220, 220] },
    design: { revision: 0, objects: [] }, assets: [],
  };
}
export function createPrimitive(primitive: Primitive, project: Project, id: string): ObjectNode {
  const count = project.design.objects.filter(object =>
    object.source.kind === "primitive" && object.source.primitive === primitive).length;
  const dimensions: Vec3 = isCatalogShape(primitive) ? catalogShapes[primitive].size :
    primitive === "box" ? [34, 34, 26] : [30, 30, 30];
  const offset = (project.design.objects.length % 5) * 8;
  const control = shapeControl(primitive);
  return {
    id, name: count ? `${primitiveNames[primitive]} ${count + 1}` : primitiveNames[primitive],
    plateId: project.plate.id,
    source: { kind: "primitive", primitive, parameters: {
      widthMm: dimensions[0], depthMm: dimensions[1], heightMm: dimensions[2],
      ...(control ? { [control.key]: control.initial } : {}),
      ...(primitive === "text" ? { text: "TEXT" } : {}),
    } },
    transform: {
      translationMm: [project.plate.sizeMm[0] / 2 + offset, project.plate.sizeMm[1] / 2 - offset, dimensions[2] / 2],
      rotation: [0, 0, 0, 1], scale: [1, 1, 1],
    },
  };
}
export function localDimensions(object: ObjectNode): Vec3 {
  if (object.source.kind === "mesh") return object.source.dimensionsMm;
  if (object.source.kind === "extrusion") return sketchDimensions(object.source.sketch);
  if (object.source.kind === "revolve") return revolveBounds(object.source.revolve).size;
  if (object.source.kind === "sweep") return sweepBounds(object.source.sweep).size;
  if (object.source.kind === "loft") return loftBounds(object.source.loft).size;
  if (object.source.kind === "part") return partDimensions(object.source.part);
  const { widthMm, depthMm, heightMm } = object.source.parameters;
  return [widthMm, depthMm, heightMm];
}
export function assetPaths(source: Source) {
  return source.kind === "mesh" ? [source.assetPath, ...(source.repairInputs ?? []), ...(source.constructionInputs ?? []), ...(source.meshPattern ? [source.meshPattern.sourcePath] : []), ...(source.meshShell ? [source.meshShell.sourcePath] : [])] : [];
}
export function objectAssetPaths(object: ObjectNode): string[] {
  return [...assetPaths(object.source), ...(object.group?.members.flatMap(objectAssetPaths) ?? [])];
}
export function validDesignBundles(bundles: readonly DesignBundle[], objectIds: ReadonlySet<string>) {
  if (bundles.length >= objectIds.size && bundles.length > 0) return false;
  const bundleIds = new Set<string>();
  const ancestors = new Map<string, Set<string>>();
  for (const bundle of [...bundles].sort((a, b) => b.memberIds.length - a.memberIds.length)) {
    const members = new Set(bundle.memberIds);
    if (bundleIds.has(bundle.id) || objectIds.has(bundle.id) || members.size !== bundle.memberIds.length ||
        members.size < 2 || members.size > maxObjects) return false;
    const parent = ancestors.get(bundle.memberIds[0]);
    if ((parent && parent.size <= members.size) ||
        bundle.memberIds.some(id => !objectIds.has(id) || ancestors.get(id) !== parent)) return false;
    bundleIds.add(bundle.id);
    for (const id of members) ancestors.set(id, members);
  }
  return true;
}

function withBundles(design: Design, bundles: DesignBundle[]): Design {
  const { bundles: _previous, ...rest } = design;
  return bundles.length ? { ...rest, bundles } : rest;
}

function withAssetPatterns(design: Design, patterns: AssetPattern[]): Design {
  const { assetPatterns: _, ...rest } = design;
  return patterns.length ? { ...rest, assetPatterns: patterns } : rest;
}

function withAnimation(design: Design, animation: AnimationTrack[]): Design {
  const { animation: _previous, ...rest } = design;
  return animation.length ? { ...rest, animation } : rest;
}

function removeObjectReferences(design: Design, removed: ReadonlySet<string>): Design {
  if (design.animation) {
    const remaining = new Set(design.objects.map(object => object.id));
    const animation = design.animation.filter(track => remaining.has(track.objectId));
    if (animation.length !== design.animation.length) design = withAnimation(design, animation);
  }
  if (!design.bundles) return design;
  const surviving = new Set<string>();
  return withBundles(design, design.bundles.flatMap(bundle => {
    const memberIds = bundle.memberIds.filter(id => !removed.has(id));
    if (memberIds.length < 2) return [];
    const key = [...memberIds].sort().join("/");
    if (surviving.has(key)) return [];
    surviving.add(key);
    return [{ ...bundle, memberIds }];
  }));
}

export function applyEdit(design: Design, edit: Edit): Design {
  let next = applyDesignEdit(design, edit);
  if (next.objects === design.objects) return next;
  const changes = linkedComponentChanges(design, next);
  if (changes.size) {
    const before = new Map(design.objects.map(object => [object.id, object]));
    const edited = new Set(next.objects.filter(object => {
      const original = before.get(object.id);
      return original && object.componentLink && componentSourceChanged(original, object);
    }).map(object => object.id));
    next = { ...synchronizeComponentSources(next, changes, edited), revision: next.revision };
  }
  if (next.assetPatterns?.length) {
    const indexed = new Map(next.objects.map(object => [object.id, object]));
    const patterns = next.assetPatterns.filter(pattern => validAssetPatternMembers(pattern, indexed));
    if (patterns.length !== next.assetPatterns.length) next = withAssetPatterns(next, patterns);
  }
  const objects = next.objects.map(object => detachComponentTree(pruneMeshFaceSelections(object), false));
  return objects.some((object, index) => object !== next.objects[index]) ? { ...next, objects } : next;
}

function applyDesignEdit(design: Design, edit: Edit): Design {
  if (edit.op === "remove-asset-pattern") {
    const patterns = design.assetPatterns?.filter(pattern => pattern.memberIds[0] !== edit.anchorId);
    return patterns && patterns.length !== design.assetPatterns?.length
      ? withAssetPatterns({ ...design, revision: design.revision + 1 }, patterns) : design;
  }
  if (edit.op === "transform-asset-pattern" || edit.op === "resize-asset-pattern" || edit.op === "sweep-asset-pattern") {
    const pattern = design.assetPatterns?.find(item => item.memberIds[0] === edit.anchorId);
    if (!pattern) return design;
    const indexed = new Map(design.objects.map(object => [object.id, object]));
    const members = pattern.memberIds.map(id => indexed.get(id));
    if (!members.every((object): object is ObjectNode => Boolean(object && !object.locked && !object.hidden))) return design;
    const transformed = edit.op === "resize-asset-pattern" ? resizeAssetPattern(pattern, members, edit.sizeMm)
      : edit.op === "sweep-asset-pattern" ? sweepAssetPattern(pattern, members, edit.sweepDeg)
      : transformAssetPattern(pattern, members, edit.moveMm, edit.turnDeg);
    if (transformed.members === members) return design;
    const updates = new Map(transformed.members.map(object => [object.id, object]));
    return { ...design, revision: design.revision + 1,
      objects: design.objects.map(object => updates.get(object.id) ?? object),
      assetPatterns: design.assetPatterns!.map(item => item === pattern ? transformed.pattern : item) };
  }
  if (edit.op === "set-asset-pattern") {
    const anchorId = edit.pattern.memberIds[0];
    const patterns = design.assetPatterns ?? [];
    const previous = patterns.find(item => item.memberIds[0] === anchorId);
    const pattern = { memberIds: edit.pattern.memberIds, settings: edit.pattern.settings,
      ...(previous?.rotationDeg ? { rotationDeg: previous.rotationDeg } : {}) };
    const indexed = new Map(design.objects.map(object => [object.id, object]));
    const anchor = indexed.get(anchorId);
    if (!anchor?.componentLink || anchor.role || anchor.locked || anchor.hidden ||
        patterns.some(item => item !== previous && item.memberIds.includes(anchorId)) ||
        !isAssetPatternSettings(pattern.settings) || pattern.memberIds.length !== pattern.settings.count ||
        new Set(pattern.memberIds).size !== pattern.memberIds.length) throw new Error("Choose a linked Assets component and valid pattern settings.");
    const oldIds = previous?.memberIds.slice(1) ?? [];
    const existingCopies = new Set(oldIds);
    if (oldIds.some(id => indexed.get(id)?.locked) ||
        pattern.memberIds.slice(1).some(id => indexed.has(id) && !existingCopies.has(id))) {
      throw new Error("Unlock the pattern copies before editing.");
    }
    const copies = assetPatternCopies(anchor, pattern, indexed);
    const copiesById = new Map(copies.map(object => [object.id, object]));
    const removed = new Set(oldIds.filter(id => !copiesById.has(id)));
    const objects = design.objects.filter(object => !removed.has(object.id)).map(object => copiesById.get(object.id) ?? object);
    objects.push(...copies.filter(object => !indexed.has(object.id)));
    if (designObjectCount(objects) > maxObjects) throw new Error("This pattern would exceed the project’s object limit.");
    const next = removeObjectReferences({ ...design, objects, revision: design.revision + 1 }, removed);
    return withAssetPatterns(next, [...patterns.filter(item => item !== previous), pattern]);
  }
  if (edit.op === "save-animation-key" || edit.op === "remove-animation-key") {
    const target = design.objects.find(object => object.id === edit.objectId);
    if (!target || target.hidden || target.locked || target.role === "hole") return design;
    const animation = design.animation ?? [];
    const track = animation.find(item => item.objectId === edit.objectId);
    const timeMs = edit.op === "save-animation-key" ? edit.key.timeMs : edit.timeMs;
    if (!validAnimationTime(timeMs)) return design;
    const oldKeys = track?.keys ?? [];
    const previous = oldKeys.find(key => key.timeMs === timeMs);
    let keys = oldKeys.filter(key => key.timeMs !== timeMs);
    if (edit.op === "save-animation-key") {
      if (!validAnimationKey(edit.key, maxTranslationMm) || (!track && animation.length >= maxAnimationTracks) ||
          (!previous && oldKeys.length >= maxAnimationKeys) || JSON.stringify(previous) === JSON.stringify(edit.key)) return design;
      keys = [...keys, edit.key].sort((left, right) => left.timeMs - right.timeMs);
    } else if (!previous) return design;
    const others = animation.filter(item => item.objectId !== edit.objectId);
    return withAnimation({ ...design, revision: design.revision + 1 },
      keys.length ? [...others, { objectId: edit.objectId, keys }] : others);
  }
  if (edit.op === "bundle") {
    const editableIds = new Set(design.objects.filter(object => !object.locked && !object.hidden).map(object => object.id));
    if (!edit.bundle.memberIds.every(id => editableIds.has(id))) return design;
    const bundles = [...(design.bundles ?? []), edit.bundle];
    if (!validDesignBundles(bundles, new Set(design.objects.map(object => object.id)))) return design;
    return withBundles({ ...design, revision: design.revision + 1 }, bundles);
  }
  if (edit.op === "unbundle") {
    const requested = new Set(edit.ids);
    const lockedIds = new Set(design.objects.filter(object => object.locked).map(object => object.id));
    const bundles = design.bundles?.filter(bundle => !requested.has(bundle.id) || bundle.memberIds.some(id => lockedIds.has(id)));
    if (!bundles || bundles.length === design.bundles?.length) return design;
    return withBundles({ ...design, revision: design.revision + 1 }, bundles);
  }
  if (edit.op === "save-note") {
    const existing = design.notes?.find(note => note.id === edit.note.id);
    if (existing === edit.note) return design;
    if (!existing && (design.notes?.length ?? 0) >= maxDesignNotes) throw new Error("This plate has reached its note limit.");
    const notes = existing ? design.notes!.map(note => note.id === edit.note.id ? edit.note : note) : [...(design.notes ?? []), edit.note];
    return { ...design, notes, revision: design.revision + 1 };
  }
  if (edit.op === "remove-note") {
    if (!design.notes?.some(note => note.id === edit.id)) return design;
    const { notes, ...rest } = design;
    const remaining = notes.filter(note => note.id !== edit.id);
    return { ...rest, ...(remaining.length ? { notes: remaining } : {}), revision: design.revision + 1 };
  }
  if (edit.op === "plate-size") return { ...design, plateSizeMm: edit.sizeMm, revision: design.revision + 1 };
  if (edit.op === "object-state") {
    const ids = new Set(edit.ids);
    const objects = design.objects.map(object => {
      if (!ids.has(object.id) || Boolean(object[edit.field]) === edit.enabled) return object;
      const changed = { ...object };
      if (edit.enabled) changed[edit.field] = true;
      else delete changed[edit.field];
      return changed;
    });
    return objects.every((object, index) => object === design.objects[index]) ? design
      : { ...design, revision: design.revision + 1, objects };
  }
  if (edit.op === "replace-objects") {
    const removed = new Set(edit.removeIds);
    if (design.objects.some(object => object.locked && removed.has(object.id))) return design;
    const remaining = design.objects.filter(object => !removed.has(object.id));
    if (design.objects.length - remaining.length !== removed.size) return design;
    const rest = removeObjectReferences({ ...design, objects: remaining }, removed);
    if (!edit.objects.length) return removed.size ? { ...rest, revision: design.revision + 1 } : design;
    return applyDesignEdit(rest, { op: "insert-many", objects: edit.objects, bundles: edit.bundles });
  }
  if (edit.op === "insert-many") {
    if (!edit.objects.length) return design;
    if (designObjectCount(design.objects) + designObjectCount(edit.objects) > maxObjects) throw new Error("This project has reached its object limit.");
    const ids = new Set(design.objects.map(object => object.id));
    for (const object of edit.objects) {
      if (ids.has(object.id)) throw new Error("An object already has that ID.");
      ids.add(object.id);
    }
    const next = { ...design, revision: design.revision + 1, objects: [...design.objects, ...edit.objects] };
    if (!edit.bundles?.length) return next;
    const insertedIds = new Set(edit.objects.map(object => object.id));
    if (!validDesignBundles(edit.bundles, insertedIds)) throw new Error("Invalid bundled copies.");
    const bundles = [...(design.bundles ?? []), ...edit.bundles];
    if (!validDesignBundles(bundles, ids)) throw new Error("A bundle already has that ID.");
    return withBundles(next, bundles);
  }
  if (edit.op === "update-many" || edit.op === "refresh-components") {
    const replacements = new Map(edit.objects.map(object => [object.id, object]));
    if (edit.op === "update-many" && design.objects.some(object => object.locked && replacements.has(object.id))) return design;
    const objects = design.objects.map(object => {
      const next = replacements.get(object.id);
      if (!next) return object;
      if (edit.op === "refresh-components" && (!object.componentLink || !next.componentLink ||
          componentLinkKey(object.componentLink) !== componentLinkKey(next.componentLink) ||
          componentRevision(next.componentLink) <= componentRevision(object.componentLink))) return object;
      return next;
    });
    return objects.every((object, index) => object === design.objects[index]) ? design
      : { ...design, revision: design.revision + 1, objects };
  }
  const id = edit.op === "remove" ? edit.id : edit.object.id;
  const existing = design.objects.findIndex(object => object.id === id);
  if (edit.op === "insert") {
    if (designObjectCount(design.objects) + designObjectCount([edit.object]) > maxObjects) throw new Error("This project has reached its object limit.");
    if (existing !== -1) throw new Error("An object already has that ID.");
    return { ...design, revision: design.revision + 1, objects: [...design.objects, edit.object] };
  }
  if (existing === -1 || design.objects[existing].locked) return design;
  if (edit.op === "combine") {
    if (edit.toolId === id || !design.objects.some(object => object.id === edit.toolId && !object.locked)) return design;
    const next = { ...design, revision: design.revision + 1, objects: design.objects
      .filter(object => object.id !== edit.toolId).map(object => object.id === id ? edit.object : object) };
    return removeObjectReferences(next, new Set([id, edit.toolId]));
  }
  const next = { ...design, revision: design.revision + 1 };
  if (edit.op === "remove") {
    return removeObjectReferences({ ...next, objects: design.objects.filter(object => object.id !== id) }, new Set([id]));
  }
  return { ...next, objects: design.objects.map(object => object.id === id ? edit.object : object) };
}
