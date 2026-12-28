import { isAssetPatternSettings, validAssetPatternMembers, validAssetPatternRotation, type AssetPattern } from "../create/asset-pattern";
import { maxLayoutGuides } from "../create/layout-guides";
import { validAssemblyPlace } from "../create/assembly";
import { readAiPlan } from "../ai/plan";
import { readCosting } from "../print/cost";
import { isLinkedPattern } from "../create/linked-pattern";
import { isDesignMaterial } from "../create/material-mass";
import { validMeshFaceIndices } from "../create/mesh-face-selection";
import { validIndividualShellOpenings, validProfileShellOpenings, validRoundShellOpenings, validShellFaces, validShellWall } from "../create/mesh-shell";
import { validAnimationTracks } from "../create/animation";
import { isMeshPatternSettings } from "../create/mesh-pattern";
import { isDabbleRecipe } from "../create/dabble-recipe";
import { priorFinishSteps, validSolidFinish } from "../create/solid-finish";
import { maxShear } from "../create/affine";
import { isRoundedPrimitive } from "../create/rounded-primitive";
import { validDesignColor, validDesignOpacity } from "../create/appearance";
import { isEdgeTreatment, type EdgePrimitive } from "../create/edge-treatment";
import { isLoft } from "../create/loft";
import { isSweep } from "../create/sweep";
import { isRevolve } from "../create/revolve";
import { isPart } from "../create/parts";
import { isSketch, sketchIssue } from "../create/sketch";
import { isResinExposure, isResinFormat } from "../print/resin";
import { validHollowDraft } from "../print/resin-hollowing";
import { isPrusaModel } from "../print/prusa-routes";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import { validShapeText } from "../create/catalog-shapes";
import { designObjectCount, designTree, isLibraryShape, maxGroupDepth, maxGroupMembers, primitiveNames, shapeControl, maxAssets, maxDesignNotes, maxModelBytes, maxObjects, maxPlates, maxRepairSteps, maxTranslationMm, projectFormat, validDesignBundles, validDesignNoteText, type DesignBundle, type ObjectNode, type Primitive,
  type Project, type Vec3 } from "../create/design";
import { migratePrintSettings, validatePrintSettings } from "../print/setup";
import { partBundleFormat } from "../create/part-bundle";
import { archiveLimit, readZip } from "./zip";

const designPath = "design/objects.json";
const platesPath = "design/other-plates.json";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const assetPath = /^assets\/[0-9a-f-]{36}\.stl$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const validId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const validText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 256;
const validDate = (value: unknown): value is string =>
  typeof value === "string" && value.endsWith("Z") && Number.isFinite(Date.parse(value));
const validRevision = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
const bounded = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= maxTranslationMm;
const dimension = (value: unknown): value is number => bounded(value) && value >= 0.001;
const tuple = (value: unknown, count: number, test: (v: unknown) => boolean): value is number[] =>
  Array.isArray(value) && value.length === count && value.every(test);
const invalidPlateField = (key: string) => !["plate", "design", "printSetup", "filamentPlan", "resinSetup"].includes(key);
const fail = (): never => { throw new Error("This project contains invalid design data."); };

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value));
const parse = (value?: Uint8Array): unknown => {
  if (!value || value.length > 2 * 1024 * 1024) return fail();
  try { return JSON.parse(decoder.decode(value)); } catch { return fail(); }
};

export function validateProject(project: unknown): asserts project is Project {
  if (!record(project) || !validId(project.id) || !validText(project.title) || !validDate(project.createdAt) ||
      !validRevision(project.revision) || !Array.isArray(project.assets) || project.assets.length > maxAssets ||
      (project.otherPlates !== undefined && (!Array.isArray(project.otherPlates) || project.otherPlates.length >= maxPlates ||
        project.otherPlates.some(item => !record(item) || Object.keys(item).some(invalidPlateField))))) return fail();
  const paths = new Set<string>();
  let total = 0;
  for (const asset of project.assets) {
    if (!record(asset) || typeof asset.path !== "string" || !assetPath.test(asset.path) ||
        !validText(asset.name) || !(asset.bytes instanceof Uint8Array) ||
        !asset.bytes.length || asset.bytes.length > maxModelBytes || paths.has(asset.path)) return fail();
    paths.add(asset.path);
    total += asset.bytes.length;
    if (total > archiveLimit - 4 * 1024 * 1024) throw new Error("This project has too much imported geometry.");
  }
  const plateIds = new Set<string>(), allObjects = new Set<string>();
  let count = 0;
  for (const plate of [project, ...(project.otherPlates ?? [])]) {
    count += validatePlate(plate, paths, plateIds, allObjects);
    if (count > maxObjects) return fail();
  }
}

function validatePlate(project: unknown, paths: Set<string>, plateIds: Set<string>, allObjects: Set<string>) {
  if (!record(project) || !record(project.plate) || !validId(project.plate.id) || plateIds.has(project.plate.id) ||
      !validText(project.plate.title) || !tuple(project.plate.sizeMm, 3, dimension) ||
      !record(project.design) || !validRevision(project.design.revision) ||
      !Array.isArray(project.design.objects) || allObjects.size + project.design.objects.length > maxObjects) return fail();
  plateIds.add(project.plate.id);
  if (project.design.plateSizeMm !== undefined &&
      (!tuple(project.design.plateSizeMm, 3, dimension) ||
       project.design.plateSizeMm.some((value, i) => value !== (project.plate as { sizeMm: number[] }).sizeMm[i]))) return fail();
  if (project.design.notes !== undefined) {
    const notes = project.design.notes;
    if (!Array.isArray(notes) || !notes.length || notes.length > maxDesignNotes) return fail();
    const noteIds = new Set<string>();
    for (const note of notes) {
      if (!record(note) || Object.keys(note).some(key => !["id", "point", "text"].includes(key)) ||
          !validId(note.id) || noteIds.has(note.id) || !tuple(note.point, 3, bounded) ||
          !validDesignNoteText(note.text)) return fail();
      noteIds.add(note.id);
    }
  }
  if (project.printSetup !== undefined) validatePrintSettings(project.printSetup);
  const ids = new Set<string>();
  for (const object of project.design.objects) {
    validateObject(object, project.plate.id, paths, allObjects, 0);
    ids.add(object.id);
  }

  validateBundles(project.design.bundles, ids);
  if (project.design.assetPatterns !== undefined) {
    const patterns = project.design.assetPatterns;
    if (!Array.isArray(patterns) || !patterns.length || patterns.length > ids.size / 2) return fail();
    const indexed = new Map((project.design.objects as ObjectNode[]).map(object => [object.id, object]));
    const used = new Set<string>();
    for (const pattern of patterns) {
      if (!record(pattern) || !Array.isArray(pattern.memberIds) || !isAssetPatternSettings(pattern.settings) ||
          !pattern.memberIds.every(id => validId(id) && !used.has(id)) || !validAssetPatternRotation(pattern.rotationDeg) ||
          !validAssetPatternMembers(pattern as AssetPattern, indexed)) return fail();
      pattern.memberIds.forEach(id => used.add(id));
    }
  }
  if (project.design.animation !== undefined && !validAnimationTracks(project.design.animation, ids, maxTranslationMm)) return fail();

  if (project.resinSetup !== undefined) {
    const setup = project.resinSetup;
    if (!record(setup) || Object.keys(setup).some(key => !["format", "supports", "hollow", "exposure"].includes(key)) ||
        (setup.exposure !== undefined && !isResinExposure(setup.exposure)) || !isResinFormat(setup.format) || typeof setup.supports !== "boolean" ||
        !validHollowDraft(setup.hollow, ids, maxTranslationMm)) return fail();
  }
  if (project.filamentPlan !== undefined) {
    const plan = project.filamentPlan;
    if (!record(plan) || !record(plan.colors) || !record(plan.profiles) ||
        Object.keys(plan).some(key => key !== "colors" && key !== "profiles")) return fail();
    if (Object.entries(plan.colors).some(([id, index]) =>
        !ids.has(id) || (index !== 0 && index !== 1 && index !== 2 && index !== 3))) return fail();
    for (const [material, profiles] of Object.entries(plan.profiles)) {
      if ((material !== "pla" && material !== "petg") || !record(profiles) ||
          Object.entries(profiles).some(([channel, id]) =>
            !/^[0-3]$/.test(channel) || typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id))) return fail();
    }
  }
  return designObjectCount(project.design.objects);
}

function validateBundles(bundles: unknown, ids: Set<string>) {
  if (bundles === undefined) return;
  if (!Array.isArray(bundles) || !bundles.length || bundles.length >= ids.size) return fail();
  const valid: DesignBundle[] = [];
  for (const bundle of bundles) {
    if (!record(bundle) || Object.keys(bundle).some(key => key !== "id" && key !== "memberIds") ||
        !validId(bundle.id) || !Array.isArray(bundle.memberIds) || bundle.memberIds.length > ids.size ||
        !bundle.memberIds.every(validId)) return fail();
    valid.push({ id: bundle.id, memberIds: bundle.memberIds });
  }
  if (!validDesignBundles(valid, ids)) return fail();
}

function validateObject(object: unknown, plateId: string, paths: Set<string>, ids: Set<string>, depth: number) {
  if (!record(object) || !validId(object.id) || ids.has(object.id) || !validText(object.name) ||
      object.plateId !== plateId || !record(object.source) || !record(object.transform)) return fail();
  ids.add(object.id);
  const { translationMm, rotation, scale, mirroredX, shear } = object.transform;
  if (!tuple(translationMm, 3, bounded) || !tuple(rotation, 4, bounded) ||
      Math.abs(Math.hypot(...rotation) - 1) > 0.00001 || !tuple(scale, 3, dimension) ||
      scale.some(value => value > 100) || (mirroredX !== undefined && mirroredX !== true) ||
      (shear !== undefined && !tuple(shear, 3, value => bounded(value) && Math.abs(value) <= maxShear))) return fail();
  const source = object.source;
  const faceSelection = object.faceSelection;
  if (faceSelection !== undefined && (object.group || source.kind !== "mesh" || !record(faceSelection) ||
      Object.keys(faceSelection).some(key => key !== "meshPath" && key !== "indices") ||
      faceSelection.meshPath !== source.assetPath || !validMeshFaceIndices(faceSelection.indices) || !faceSelection.indices.length)) return fail();
  if (object.layoutGuides !== undefined && (!Array.isArray(object.layoutGuides) ||
      object.layoutGuides.length > maxLayoutGuides || object.layoutGuides.some(guide => !record(guide) ||
        !tuple(guide.point, 3, bounded) || (guide.kind === "line" ?
          !tuple(guide.along, 3, bounded) || Math.abs(Math.hypot(...guide.along) - 1) > 0.00001 :
          guide.kind !== "point" || guide.along !== undefined)))) return fail();
  if (object.linkedPattern !== undefined && (!isLinkedPattern(object.linkedPattern) || !record(object.group) ||
      !Array.isArray(object.group.members) || object.group.members.length !== object.linkedPattern.count ||
      object.group.operation !== undefined || object.group.members.some(member => !record(member) || member.group || member.role))) return fail();
  if (object.componentLink !== undefined && (depth !== 0 || !record(object.componentLink) ||
      !validId(object.componentLink.assetId) || !validText(object.componentLink.name) ||
      typeof object.componentLink.slot !== "number" || !Number.isInteger(object.componentLink.slot) ||
      object.componentLink.slot < 0 || object.componentLink.slot >= maxObjects ||
      (object.componentLink.revision !== undefined && (typeof object.componentLink.revision !== "number" ||
        !Number.isSafeInteger(object.componentLink.revision) || object.componentLink.revision < 1)))) return fail();
  // Extras that older versions of the app ignore, so they do not need a new file version.
  if (object.assembly !== undefined && !validAssemblyPlace(object.assembly)) return fail();
  if (object.aiPlan !== undefined) {
    if (JSON.stringify(object.aiPlan).length > 60_000) return fail();
    try { readAiPlan(object.aiPlan); } catch { return fail(); }
  }
  if (object.role !== undefined && object.role !== "hole") return fail();
  if (object.opacityPercent !== undefined && !validDesignOpacity(object.opacityPercent)) return fail();
  if (object.color !== undefined && !validDesignColor(object.color)) return fail();
  if (object.designMaterial !== undefined && !isDesignMaterial(object.designMaterial)) return fail();
  if (object.colorMode !== undefined && (object.colorMode !== "members" || object.group === undefined)) return fail();
  if ((object.hidden !== undefined && (depth !== 0 || object.hidden !== true)) ||
      (object.locked !== undefined && (depth !== 0 || object.locked !== true))) return fail();
  if (object.group !== undefined) {
    const group = object.group;
    if (depth >= maxGroupDepth || source.kind !== "mesh" ||
        scale.some(value => Math.abs(value - scale[0]) > 1e-9) ||
        !record(group) || Object.keys(group).some(key => key !== "members" && key !== "centerMm" && key !== "operation" && key !== "bundles" && key !== "finish") ||
        !tuple(group.centerMm, 3, bounded) || !Array.isArray(group.members) ||
        group.members.length < (group.finish === undefined ? 2 : 1) || group.members.length > maxGroupMembers ||
        (group.finish !== undefined && !validSolidFinish(group.finish)) ||
        (group.operation !== undefined && group.operation !== "intersection" && group.operation !== "bundle")) return fail();
    const onlyHoles = group.members.every(member => record(member) && member.role === "hole");
    if (group.operation === "bundle") {
      if (group.finish === undefined || group.members.length < 2 || onlyHoles !== (object.role === "hole")) return fail();
    } else if (onlyHoles || (object.role !== undefined && !(group.finish !== undefined && group.members.length === 1)) ||
        (group.operation === "intersection" && (group.members.length !== 2 ||
          group.members.some(member => record(member) && member.role === "hole")))) return fail();
    const childIds = new Set([object.id]);
    const memberIds = new Set<string>();
    for (const member of group.members) {
      validateObject(member, plateId, paths, childIds, depth + 1);
      memberIds.add(member.id);
    }
    validateBundles(group.bundles, memberIds);
  }
  if (source.kind === "mesh") {
    if (typeof source.assetPath !== "string" || !paths.has(source.assetPath) ||
        !tuple(source.dimensionsMm, 3, dimension) ||
        (source.dabbleRecipe !== undefined && (object.group || source.repairInputs || source.constructionInputs || !isDabbleRecipe(source.dabbleRecipe)))) return fail();
    if (source.meshShell !== undefined) {
      const shell = source.meshShell;
      if (object.group || source.dabbleRecipe || source.meshPattern || !record(shell) ||
          Object.keys(shell).some(key => !["sourcePath", "centerMm", "face", "faces", "round", "surface", "individual", "wallMm", "preserveCavities"].includes(key)) ||
          typeof shell.sourcePath !== "string" || shell.sourcePath === source.assetPath || !paths.has(shell.sourcePath) ||
          !tuple(shell.centerMm, 3, bounded) || !validShellWall(shell.wallMm) ||
          (shell.preserveCavities !== undefined && (shell.preserveCavities !== true || shell.individual === undefined)) ||
          !(shell.individual !== undefined ? shell.surface === undefined && shell.round === undefined &&
            shell.face === undefined && shell.faces === undefined && validIndividualShellOpenings(shell.individual)
            : shell.surface !== undefined ? shell.round === undefined && shell.face === undefined && shell.faces === undefined && validProfileShellOpenings(shell.surface)
            : shell.round !== undefined ? shell.face === undefined && shell.faces === undefined && validRoundShellOpenings(shell.round)
            : shell.faces === undefined ? validShellFaces([shell.face])
              : shell.face === undefined && validShellFaces(shell.faces))) return fail();
    }
    if (source.meshPattern !== undefined) {
      const pattern = source.meshPattern;
      if (object.group || source.dabbleRecipe || !record(pattern) ||
          Object.keys(pattern).some(key => !["sourcePath", "centerMm", "settings"].includes(key)) ||
          typeof pattern.sourcePath !== "string" || pattern.sourcePath === source.assetPath || !paths.has(pattern.sourcePath) ||
          !tuple(pattern.centerMm, 3, bounded) || !isMeshPatternSettings(pattern.settings)) return fail();
    }
    if (source.repairInputs !== undefined &&
        (!Array.isArray(source.repairInputs) || !source.repairInputs.length ||
         source.repairInputs.length > maxRepairSteps ||
         new Set(source.repairInputs).size !== source.repairInputs.length ||
         source.repairInputs.some(path => typeof path !== "string" || path === source.assetPath || !paths.has(path)))) {
      return fail();
    }
    if (source.constructionInputs !== undefined && (!Array.isArray(source.constructionInputs) ||
        source.constructionInputs.length < 2 || source.constructionInputs.length > maxRepairSteps ||
        new Set(source.constructionInputs).size !== source.constructionInputs.length ||
        source.constructionInputs.some(path => typeof path !== "string" || path === source.assetPath || !paths.has(path)))) {
      return fail();
    }
  } else if (source.kind === "loft") {
    if (!isLoft(source.loft)) return fail();
  } else if (source.kind === "sweep") {
    if (!isSweep(source.sweep)) return fail();
  } else if (source.kind === "revolve") {
    if (!isRevolve(source.revolve)) return fail();
  } else if (source.kind === "part") {
    if (!isPart(source.part)) return fail();
  } else if (source.kind === "extrusion") {
    if (!isSketch(source.sketch) || sketchIssue(source.sketch)) return fail();
  } else {
    if (source.kind !== "primitive" || typeof source.primitive !== "string" || !Object.hasOwn(primitiveNames, source.primitive) ||
        !record(source.parameters) || !["widthMm", "depthMm", "heightMm"].every(key =>
          dimension((source.parameters as Record<string, unknown>)[key]))) return fail();
    if (source.primitive === "text" && !validShapeText(source.parameters.text)) return fail();
    if (source.rounding !== undefined && (source.edgeTreatment !== undefined ||
        !isRoundedPrimitive(source.primitive as Primitive, source.rounding))) return fail();
    if (source.edgeTreatment !== undefined && !isEdgeTreatment(source as EdgePrimitive, source.edgeTreatment)) return fail();
    const control = shapeControl(source.primitive as Primitive);
    if (control) {
      const value = source.parameters[control.key];
      if (typeof value !== "number" || !Number.isInteger(value) || value < control.min || value > control.max) return fail();
    }
  }
}

function hasSvgProfiles(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => {
    for (const object of designTree(item.design.objects)) {
      if (object.source.kind !== "extrusion") continue;
      const { outline, cutouts } = object.source.sketch;
      if (outline.kind === "svg" || cutouts.some(cutout => cutout.kind === "polygon")) return true;
    }
    return false;
  });
}

function hasFreehandSketches(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => {
    for (const object of designTree(item.design.objects)) {
      if (object.source.kind === "extrusion" && object.source.sketch.outline.kind === "freehand") return true;
    }
    return false;
  });
}

function hasIntersectGroups(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => {
    for (const object of designTree(item.design.objects)) if (object.group?.operation === "intersection") return true;
    return false;
  });
}

function hasNestedGroups(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    object.group?.members.some(member => member.group)));
}

function hasDesignTransparency(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => {
    for (const object of designTree(item.design.objects)) if (object.opacityPercent !== undefined) return true;
    return false;
  });
}

function hasDesignColors(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => {
    for (const object of designTree(item.design.objects)) if (object.color || object.colorMode) return true;
    return false;
  });
}

function hasDesignBundles(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => Boolean(item.design.bundles?.length));
}

function hasObjectStates(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item =>
    item.design.objects.some(object => object.hidden || object.locked));
}

function hasEdgeTreatments(project: Project) {
  const usesTreatment = (object: ObjectNode) => object.source.kind === "primitive" && Boolean(object.source.edgeTreatment);
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    usesTreatment(object) || object.group?.members.some(usesTreatment)));
}

function hasLoftedProfiles(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    object.source.kind === "loft" || object.group?.members.some(member => member.source.kind === "loft")));
}

function hasSweptProfiles(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    object.source.kind === "sweep" || object.group?.members.some(member => member.source.kind === "sweep")));
}

function hasRevolvedProfiles(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    object.source.kind === "revolve" || object.group?.members.some(member => member.source.kind === "revolve")));
}

function hasParts(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    object.source.kind === "part" || object.group?.members.some(member => member.source.kind === "part")));
}

function hasExtrusions(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects.some(object =>
    object.source.kind === "extrusion" || object.group?.members.some(member => member.source.kind === "extrusion")));
}

function hasGroupsOrHoles(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item =>
    item.design.objects.some(object => object.role || object.group));
}

function hasMirroredObjects(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item =>
    item.design.objects.some(object => object.transform.mirroredX));
}

function hasDesignNotes(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.notes !== undefined);
}

function hasLibraryShapes(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.objects
    .some(object => object.source.kind === "primitive" && isLibraryShape(object.source.primitive)));
}

function hasFacetedRevolves(project: Project) {
  for (const plate of [project, ...(project.otherPlates ?? [])]) {
    for (const object of designTree(plate.design.objects)) {
      if (object.source.kind === "revolve" && object.source.revolve.segments !== undefined) return true;
    }
  }
  return false;
}

function hasExtendedDesign(project: Project) {
  for (const plate of [project, ...(project.otherPlates ?? [])]) {
    const bundleMembers = new Set<string>();
    for (const bundle of plate.design.bundles ?? []) {
      if (bundle.memberIds.length > maxGroupMembers) return true;
      for (const id of bundle.memberIds) {
        if (bundleMembers.has(id)) return true;
        bundleMembers.add(id);
      }
    }
    for (const object of designTree(plate.design.objects)) {
      if (object.transform.shear || object.group?.bundles || object.source.kind === "primitive" && object.source.rounding) return true;
    }
  }
  return false;
}

function hasSolidFinish(project: Project, highDetail = false) {
  for (const plate of [project, ...(project.otherPlates ?? [])]) {
    for (const object of designTree(plate.design.objects)) if (object.group?.finish && (!highDetail || object.group.finish.steps > priorFinishSteps)) return true;
  }
  return false;
}

function hasTreatedBundle(project: Project) {
  for (const plate of [project, ...(project.otherPlates ?? [])]) {
    for (const object of designTree(plate.design.objects)) if (object.group?.operation === "bundle") return true;
  }
  return false;
}

function hasDabbleRecipes(project: Project, feature?: "systemFontSha256" | "sketch") {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.dabbleRecipe &&
      (!feature || object.source.dabbleRecipe[feature])));
}

function hasRotatedAssetPatterns(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    plate.design.assetPatterns?.some(pattern => pattern.rotationDeg !== undefined));
}

function hasAssetPatterns(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => Boolean(plate.design.assetPatterns?.length));
}

function hasPublishedComponentLinks(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => plate.design.objects.some(object => object.componentLink?.revision !== undefined));
}

function hasComponentLinks(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => plate.design.objects.some(object => object.componentLink));
}

function hasDirectModelingData(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => [...designTree(plate.design.objects)].some(object =>
    object.layoutGuides?.length || object.linkedPattern || (object.source.kind === "extrusion" && object.source.sketch.centered)));
}

function hasDesignMaterials(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => [...designTree(plate.design.objects)].some(object => object.designMaterial));
}

function hasCircularSketches(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => [...designTree(plate.design.objects)].some(object =>
    object.source.kind === "extrusion" && object.source.sketch.outline.kind === "circle"));
}

function hasMeshFaceSelection(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate => [...designTree(plate.design.objects)].some(object => object.faceSelection));
}

function hasRetainedMeshCavities(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" &&
      object.source.meshShell?.preserveCavities === true));
}

function hasSealedMeshShell(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" &&
      object.source.meshShell?.individual?.entries.length === 0));
}

function hasIndividualShellOpenings(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.meshShell?.individual));
}

function hasProfileShellOpenings(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.meshShell?.surface));
}

function hasRoundShellOpenings(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.meshShell?.round));
}

function hasShellFaceLists(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.meshShell?.faces));
}

function hasMeshShells(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.meshShell));
}

function hasMeshPatterns(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(plate =>
    [...designTree(plate.design.objects)].some(object => object.source.kind === "mesh" && object.source.meshPattern));
}

function hasAnimation(project: Project) {
  return [project, ...(project.otherPlates ?? [])].some(item => item.design.animation !== undefined);
}

export function encodeProject(input: Project, appVersion: string, format: typeof projectFormat | typeof partBundleFormat = projectFormat): Uint8Array {
  validateProject(input);
  const design = jsonBytes(input.design);
  const plates = input.otherPlates?.length ? jsonBytes(input.otherPlates) : undefined;
  const files = [
    { path: designPath, bytes: design.length, sha256: sha256(design), mediaType: "application/json" },
    ...(plates ? [{ path: platesPath, bytes: plates.length, sha256: sha256(plates), mediaType: "application/json" }] : []),
    ...input.assets.map(asset => ({
      path: asset.path, bytes: asset.bytes.length, sha256: sha256(asset.bytes), mediaType: "model/stl", name: asset.name,
    })),
  ];
  const printer = input.printSetup?.printer;
  const newPrinter = printer && printer !== "p1s" && printer !== "mk3s";
  const hasConstruction = input.design.objects.some(object => object.source.kind === "mesh" && object.source.constructionInputs);
  const setups = [input.printSetup, ...(input.otherPlates ?? []).map(item => item.printSetup)];
  const hasPrusaRoutes = setups.some(setup => isPrusaModel(setup?.printer) || setup?.prusaAssignments);
  const hasMaterialControls = setups.some(setup => setup?.materialTuning || setup?.purge || setup?.surfacePaint || setup?.secondPrintTool);
  const hasResin = Boolean(input.resinSetup || input.otherPlates?.some(item => item.resinSetup));
  const schemaVersion = hasRotatedAssetPatterns(input) ? 55 : hasAssetPatterns(input) ? 54 : hasPublishedComponentLinks(input) ? 53 : hasComponentLinks(input) ? 52 : hasDirectModelingData(input) ? 51 : hasDesignMaterials(input) ? 50 : hasCircularSketches(input) ? 49 : hasMeshFaceSelection(input) ? 48 : hasRetainedMeshCavities(input) ? 47 : hasSealedMeshShell(input) ? 46 : hasIndividualShellOpenings(input) ? 45 : hasProfileShellOpenings(input) ? 44 : hasRoundShellOpenings(input) ? 43 : hasShellFaceLists(input) ? 42 : hasMeshShells(input) ? 41 : hasAnimation(input) ? 40 : hasMeshPatterns(input) ? 39 : hasSolidFinish(input, true) ? 38 : hasDabbleRecipes(input, "sketch") ? 37 : hasDabbleRecipes(input, "systemFontSha256") ? 36 : hasDabbleRecipes(input) ? 35 : hasTreatedBundle(input) ? 34 : hasSolidFinish(input) ? 33 : hasExtendedDesign(input) ? 32 : hasFacetedRevolves(input) ? 31 : hasSvgProfiles(input) ? 30 : hasFreehandSketches(input) ? 29 : hasIntersectGroups(input) ? 28 : hasNestedGroups(input) ? 27 : hasDesignTransparency(input) ? 26 : hasDesignColors(input) ? 25 : hasDesignBundles(input) ? 24 : hasObjectStates(input) ? 23 : hasEdgeTreatments(input) ? 22 : hasLoftedProfiles(input) ? 21 : hasSweptProfiles(input) ? 20 : hasRevolvedProfiles(input) ? 19 : hasParts(input) ? 18 : hasExtrusions(input) ? 17 : hasGroupsOrHoles(input) ? 16 : hasLibraryShapes(input) ? 15 : hasDesignNotes(input) ? 14 : hasMirroredObjects(input) ? 13 : hasResin ? 12 : hasPrusaRoutes ? 11 : hasMaterialControls ? 10 : plates ? 9 : (input.printSetup?.core || input.printSetup?.objectTuning) ? 8 : input.printSetup?.customPrinter ? 7 : hasConstruction ? 6 : input.filamentPlan || newPrinter ? 5 : input.printSetup ? 4 : (input.design.objects.some(object =>
    object.source.kind === "mesh" && object.source.repairInputs?.length) ? 2 : 1);
  const manifest = {
    format, schemaVersion, projectId: input.id, revision: input.revision,
    title: input.title, createdAt: input.createdAt, updatedAt: new Date().toISOString(), appVersion,
    units: "mm", design: designPath, plates: [input.plate, ...(input.otherPlates ?? []).map(item => item.plate)], files: files.map(({ path, bytes, sha256, mediaType }) =>
      ({ path, bytes, sha256, mediaType })), slices: [], history: [],
    ...(input.printSetup ? { setup: input.printSetup } : {}),
    ...(input.filamentPlan ? { filamentPlan: input.filamentPlan } : {}),
    ...(input.resinSetup ? { resinSetup: input.resinSetup } : {}),
    ...(readCosting(input.costing) ? { costing: readCosting(input.costing) } : {}),
  };
  const payloads = Object.fromEntries(input.assets.map(asset => [asset.path, asset.bytes]));
  return zipSync({ "manifest.json": jsonBytes(manifest), [designPath]: design, ...(plates ? { [platesPath]: plates } : {}), ...payloads }, { level: 0 });
}

export function decodeProject(bytes: Uint8Array, format: typeof projectFormat | typeof partBundleFormat = projectFormat): Project {
  const contents = readZip(bytes);
  const manifest = parse(contents.get("manifest.json"));
  if (!record(manifest) || manifest.format !== format) {
    throw new Error(format === partBundleFormat ? "Choose a 3D Studio part bundle." : "Choose a 3D Studio project file.");
  }
  const schema = manifest.schemaVersion;
  if (schema !== 1 && schema !== 2 &&
      schema !== 3 && schema !== 4 && schema !== 5 && schema !== 6 && schema !== 7 && schema !== 8 && schema !== 9 && schema !== 10 && schema !== 11 && schema !== 12 && schema !== 13 && schema !== 14 && schema !== 15 && schema !== 16 && schema !== 17 && schema !== 18 && schema !== 19 && schema !== 20 && schema !== 21 && schema !== 22 && schema !== 23 && schema !== 24 && schema !== 25 && schema !== 26 && schema !== 27 && schema !== 28 && schema !== 29 && schema !== 30 && schema !== 31 && schema !== 32 && schema !== 33 && schema !== 34 && schema !== 35 && schema !== 36 && schema !== 37 && schema !== 38 && schema !== 39 && schema !== 40 && schema !== 41 && schema !== 42 && schema !== 43 && schema !== 44 && schema !== 45 && schema !== 46 && schema !== 47 && schema !== 48 && schema !== 49 && schema !== 50 && schema !== 51 && schema !== 52 && schema !== 53 && schema !== 54 && schema !== 55) {
    throw new Error("This project needs a different version of 3D Studio.");
  }
  if (manifest.units !== "mm" || manifest.design !== designPath || !Array.isArray(manifest.files) ||
      !Array.isArray(manifest.plates) || !Array.isArray(manifest.slices) || !Array.isArray(manifest.history)) return fail();
  const multi = schema === 9 || (schema >= 10 && manifest.plates.length > 1);
  if ((multi ? manifest.plates.length < 2 || manifest.plates.length > maxPlates : manifest.plates.length !== 1) || manifest.slices.length || manifest.history.length ||
      (manifest.setup !== undefined && schema < 3) ||
      (record(manifest.setup) && manifest.setup.customPrinter !== undefined && schema < 7) ||
      (record(manifest.setup) && (manifest.setup.core !== undefined || manifest.setup.objectTuning !== undefined) && schema < 8) ||
      (record(manifest.setup) && (manifest.setup.materialTuning !== undefined || manifest.setup.purge !== undefined || manifest.setup.surfacePaint !== undefined || manifest.setup.secondPrintTool !== undefined) && schema < 10) ||
      (record(manifest.setup) && schema < 11 && (isPrusaModel(manifest.setup.printer) || manifest.setup.prusaAssignments !== undefined)) ||
      (manifest.filamentPlan !== undefined && schema < 5) || (manifest.resinSetup !== undefined && schema < 12) || manifest.thumbnail) {
    throw new Error("This project uses print features this release does not support.");
  }
  const seen = new Set(["manifest.json"]);
  const assets: Project["assets"] = [];
  for (const file of manifest.files) {
    if (!record(file) || typeof file.path !== "string" || seen.has(file.path) ||
        (file.path !== designPath && !(multi && file.path === platesPath) && !assetPath.test(file.path))) return fail();
    const content = contents.get(file.path);
    if (!content || file.bytes !== content.length || file.sha256 !== sha256(content)) {
      throw new Error("This project did not pass its file integrity check.");
    }
    seen.add(file.path);
    if (file.path !== designPath && file.path !== platesPath) assets.push({ path: file.path, name: file.path.split("/").at(-1)!, bytes: new Uint8Array(content) });
  }
  if (seen.size !== contents.size || !seen.has(designPath)) return fail();
  const otherPlates = multi ? parse(contents.get(platesPath)) : undefined;
  if (multi && (!seen.has(platesPath) || !Array.isArray(otherPlates) ||
      otherPlates.length !== manifest.plates.length - 1 ||
      otherPlates.some((item, i) => !record(item) || Object.keys(item).some(invalidPlateField) ||
        (schema < 12 && item.resinSetup !== undefined) ||
        (schema === 9 && record(item.printSetup) && (item.printSetup.materialTuning !== undefined || item.printSetup.purge !== undefined || item.printSetup.surfacePaint !== undefined || item.printSetup.secondPrintTool !== undefined)) ||
        (schema < 11 && record(item.printSetup) && (isPrusaModel(item.printSetup.printer) || item.printSetup.prusaAssignments !== undefined)) ||
        JSON.stringify(item.plate) !== JSON.stringify((manifest.plates as unknown[])[i + 1])))) return fail();
  const costing = readCosting(manifest.costing);
  const project = {
    ...(costing ? { costing } : {}),
    ...(otherPlates ? { otherPlates } : {}),
    ...(manifest.filamentPlan !== undefined ? { filamentPlan: manifest.filamentPlan } : {}),
    ...(manifest.resinSetup !== undefined ? { resinSetup: manifest.resinSetup } : {}),
    id: manifest.projectId, title: manifest.title, createdAt: manifest.createdAt, revision: manifest.revision,
    plate: manifest.plates[0], design: parse(contents.get(designPath)), assets,
    ...(manifest.setup !== undefined ? {
      printSetup: schema === 3 ? migratePrintSettings(manifest.setup) : manifest.setup,
    } : {}),
  };
  validateProject(project);
  if ((schema < 13 && hasMirroredObjects(project)) || (schema < 14 && hasDesignNotes(project)) || (schema < 15 && hasLibraryShapes(project)) || (schema < 16 && hasGroupsOrHoles(project)) || (schema < 17 && hasExtrusions(project)) || (schema < 18 && hasParts(project)) || (schema < 19 && hasRevolvedProfiles(project)) || (schema < 20 && hasSweptProfiles(project)) || (schema < 21 && hasLoftedProfiles(project)) || (schema < 22 && hasEdgeTreatments(project)) || (schema < 23 && hasObjectStates(project)) || (schema < 24 && hasDesignBundles(project)) || (schema < 25 && hasDesignColors(project)) || (schema < 26 && hasDesignTransparency(project)) || (schema < 27 && hasNestedGroups(project)) || (schema < 28 && hasIntersectGroups(project)) || (schema < 29 && hasFreehandSketches(project)) || (schema < 30 && hasSvgProfiles(project)) || (schema < 31 && hasFacetedRevolves(project)) || (schema < 32 && hasExtendedDesign(project)) || (schema < 33 && hasSolidFinish(project)) || (schema < 34 && hasTreatedBundle(project)) || (schema < 35 && hasDabbleRecipes(project)) || (schema < 36 && hasDabbleRecipes(project, "systemFontSha256")) || (schema < 37 && hasDabbleRecipes(project, "sketch")) || (schema < 38 && hasSolidFinish(project, true)) || (schema < 39 && hasMeshPatterns(project)) || (schema < 40 && hasAnimation(project)) || (schema < 41 && hasMeshShells(project)) || (schema < 42 && hasShellFaceLists(project)) || (schema < 43 && hasRoundShellOpenings(project)) || (schema < 44 && hasProfileShellOpenings(project)) || (schema < 45 && hasIndividualShellOpenings(project)) || (schema < 46 && hasSealedMeshShell(project)) || (schema < 47 && hasRetainedMeshCavities(project)) || (schema < 48 && hasMeshFaceSelection(project)) || (schema < 49 && hasCircularSketches(project)) || (schema < 50 && hasDesignMaterials(project)) || (schema < 51 && hasDirectModelingData(project)) || (schema < 52 && hasComponentLinks(project)) || (schema < 53 && hasPublishedComponentLinks(project)) || (schema < 54 && hasAssetPatterns(project)) || (schema < 55 && hasRotatedAssetPatterns(project))) return fail();
  return project;
}

export type { ObjectNode, Vec3 };
