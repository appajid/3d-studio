import { resolveDabbleFont } from "./dabble-font";
import { dabbleHasSizing, isDabbleSystemFontName, isDabbleRecipeKind, readDabbleRecipe } from "../create/dabble-recipe";
import { buildDabbleRecipe } from "../geometry/dabble-recipe";
import { randomUUID } from "node:crypto";
import { Box3, Matrix4, Vector3 } from "three";
import { finishEdges, maxFinishSteps, maxInsideFillet, maxOutsideRound, validSolidFinish, type SolidFinish } from "../create/solid-finish";
import { decomposeDesignMatrix, maxShear } from "../create/affine";
import { maxRoundSteps, type RoundedPrimitive } from "../create/rounded-primitive";
import { validDesignColor } from "../create/appearance";
import { maxAssets, maxCoordinate, maxDesignNotes, maxGroupDepth, maxGroupMembers, maxModelBytes, maxObjects, maxProjectAssetBytes,
  maxTranslationMm, newProject, validDesignNoteText, type DesignBundle, type ObjectNode, type Project, type Source, type Vec3 } from "../create/design";
import { maxSketchPoints } from "../create/sketch";
import { isRevolve, revolveBounds, type Revolve } from "../create/revolve";
import { buildSolidGroup } from "../geometry/solid";
import type { MeshData } from "../geometry/mesh";
import { validateProject } from "../library/project";
import { importedMeshPart } from "./mesh-part";
import { maxDabbleBytes } from "./dabble-limit";

type RecordData = Record<string, unknown>;

function invalid(detail: string): never {
  throw new Error(`DabbleCAD project: ${detail}`);
}

function record(value: unknown): value is RecordData {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function number(value: unknown, min: number, max: number, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) invalid(`invalid ${field}.`);
  return value;
}

function text(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 256) : fallback;
}

function matrix(value: unknown) {
  if (value === undefined) return new Matrix4();
  if (!Array.isArray(value) || value.length !== 16 || value[3] !== 0 || value[7] !== 0 ||
      value[11] !== 0 || value[15] !== 1) invalid("invalid affine transform.");
  return new Matrix4().fromArray(value.map(part => number(part, -maxTranslationMm, maxTranslationMm, "transform")));
}

function transform(frame: Matrix4, zCenter: number): ObjectNode["transform"] {
  const result = decomposeDesignMatrix(frame.clone().multiply(new Matrix4().makeTranslation(0, 0, zCenter)));
  if (result.scale.some(part => part < 0.001 || part > 100) ||
      result.shear?.some(value => Math.abs(value) > maxShear)) invalid("scale or shear is outside the supported range.");
  return result;
}

function autoSteps(radius: number) {
  return radius <= 0.01 ? 2 : Math.min(48, Math.max(2, Math.ceil(Math.PI / (4 * Math.acos(1 - 0.01 / radius)))));
}

function importedFinish(node: RecordData, local: Matrix4, frame: Matrix4) {
  const outsideMm = number(node.round ?? 0, 0, maxOutsideRound, "rounding");
  const insideMm = Math.min(maxInsideFillet, number(node.fillet ?? 0, 0, maxOutsideRound, "inside fillet"));
  if (outsideMm <= 0.01 && insideMm <= 0.01) return;
  const requested = node.roundSegs;
  const steps = requested === "auto" ? autoSteps(Math.max(outsideMm, insideMm)) :
    Math.round(number(requested || 2, 1, maxFinishSteps, "rounding steps"));
  const edges = finishEdges.find(value => value === node.roundEdges) ?? "all";
  const scale = [0, 1, 2].map(axis => new Vector3().setFromMatrixColumn(local, axis).length()) as Vec3;
  const finish: SolidFinish = { outsideMm, insideMm, steps, edges, style: node.roundStyle === "bevel" ? "bevel" : "round",
    frame: frame.clone().scale(new Vector3(1 / scale[0], 1 / scale[1], 1 / scale[2])).toArray() as SolidFinish["frame"] };
  if (!validSolidFinish(finish)) invalid("invalid edge treatment reference frame.");
  return finish;
}

function roundedShape(kind: unknown, params: RecordData, local: Matrix4, sized: boolean): Source | undefined {
  const box = kind === "box", column = kind === "cylinder" || kind === "polygon";
  const presetRadius = box ? number(params.radius ?? 0, 0, 50, "box radius") :
    column ? number(params.bevel ?? 0, 0, 50, "column bevel") : 0;
  const hasPresetRounding = presetRadius > (box ? 0.01 : 0.001);
  if (!hasPresetRounding) return;
  const basisMm: Vec3 = sized
    ? [0, 1, 2].map(axis => 20 * new Vector3().setFromMatrixColumn(local, axis).length()) as Vec3 : [20, 20, 20];
  const requested = box ? params.steps : params.segments;
  const steps = requested === "auto" ? autoSteps(presetRadius) : Math.round(number(
    requested ?? (box ? 10 : kind === "polygon" ? 3 : 4), 1, maxRoundSteps, "rounding steps"));
  const rounding: RoundedPrimitive = { radiusMm: presetRadius, steps, basisMm };
  const faces = box ? undefined : Math.round(number(params.sides ?? (kind === "polygon" ? 6 : 48), 3,
    kind === "polygon" ? 24 : 96, "number of sides"));
  if (faces !== undefined) {
    rounding.sides = faces;
    rounding.phase = kind === "polygon" ? 90 - 180 / faces : 0;
  }
  return { kind: "primitive", primitive: box ? "box" : kind === "polygon" ? "prism" : "cylinder",
    parameters: { widthMm: 20, depthMm: 20, heightMm: 20, ...(kind === "polygon" ? { sides: faces } : {}) }, rounding };
}

function editableSource(kind: unknown, params: RecordData, name: string): { source: Source; z: number; reverse?: true } {
  if (kind === "box" || kind === "wedge" || kind === "roof") {
    return { source: { kind: "primitive", primitive: kind, parameters: { widthMm: 20, depthMm: 20, heightMm: 20 } },
      z: 10, ...(kind === "wedge" ? { reverse: true } : {}) };
  }
  const curved = kind === "sphere" || kind === "halfsphere" || kind === "paraboloid";
  if (!curved && kind !== "cylinder" && kind !== "polygon" && kind !== "cone" && kind !== "pyramid" && kind !== "torus") {
    invalid(`“${name}” uses an unsupported shape (${text(kind, "unknown")}). Export it from DabbleCAD as a mesh before importing.`);
  }
  const segments = Math.round(number(curved ? params.steps ?? 40 : params.sides ?? (kind === "polygon" ? 6 : kind === "pyramid" ? 4 : 48),
    curved ? 6 : 3, kind === "polygon" || kind === "pyramid" ? 24 : 96, "number of sides"));
  const phase = kind === "pyramid" && segments === 4 ? 45 :
    kind === "polygon" || kind === "pyramid" ? 90 - 180 / segments : 0;
  const base = kind === "cone" ? number(params.base ?? 10, 0.1, 20, "cone base") :
    kind === "pyramid" && segments === 4 ? 10 * Math.SQRT2 : 10;
  const top = kind === "cone" ? number(params.top ?? 0, 0, 20, "cone top") : kind === "pyramid" ? 0 : 10;
  let profile: Revolve["profile"];
  if (kind === "sphere") {
    const rings = Math.max(3, Math.round(segments / 2));
    profile = Array.from({ length: rings + 1 }, (_, index) => {
      const angle = Math.PI * (index / rings - 0.5);
      return [index === 0 || index === rings ? 0 : 10 * Math.cos(angle), 10 + 10 * Math.sin(angle)];
    });
  } else if (kind === "halfsphere") {
    const rings = Math.max(2, Math.round(segments / 4));
    profile = [[0, 0], ...Array.from({ length: rings + 1 }, (_, index): [number, number] => {
      const angle = Math.PI * index / (2 * rings);
      return [index === rings ? 0 : 10 * Math.cos(angle), 10 * Math.sin(angle)];
    })];
  } else if (kind === "paraboloid") {
    const rings = Math.max(4, Math.round(segments / 2));
    profile = [[0, 0], ...Array.from({ length: rings + 1 }, (_, index): [number, number] =>
      [10 * Math.sqrt(1 - index / rings), 20 * index / rings])];
  } else if (kind === "torus") {
    const radius = number(params.radius ?? 7.5, 2, 20, "torus radius");
    const tube = Math.min(number(params.tube ?? 2.5, 0.5, 10, "torus tube"), radius - 0.01);
    const rings = Math.round(number(params.steps ?? 24, 3, 48, "torus steps"));
    profile = Array.from({ length: rings }, (_, index) => {
      const angle = 2 * Math.PI * index / rings;
      return [radius + tube * Math.cos(angle), tube * Math.sin(angle)];
    });
    const lowest = Math.min(...profile.map(point => point[1]));
    profile = profile.map(([radius, height]) => [radius, height - lowest]);
  } else {
    profile = top ? [[0, 0], [base, 0], [top, 20], [0, 20]] : [[0, 0], [base, 0], [0, 20]];
  }
  const revolve: Revolve = { profile, sweep: 360, segments, ...(phase ? { phase } : {}) };
  if (!isRevolve(revolve)) invalid(`“${name}” has an unsupported profile.`);
  return { source: { kind: "revolve", revolve }, z: revolveBounds(revolve).center[2] };
}

function useDabbleRecipe(kind: string, params: RecordData) {
  if (kind === "torus") return Math.round(number(params.steps ?? 24, 3, 48, "torus steps")) > maxSketchPoints;
  if (kind !== "sphere" && kind !== "halfsphere" && kind !== "paraboloid") return true;
  const steps = Math.round(number(params.steps ?? 40, 6, 96, "number of sides"));
  if (kind === "halfsphere") return Math.max(2, Math.round(steps / 4)) + 2 > maxSketchPoints;
  const count = kind === "paraboloid" ? Math.max(4, Math.round(steps / 2)) + 2 : Math.max(3, Math.round(steps / 2)) + 1;
  return count > maxSketchPoints;
}

function meshPositions(encoded: unknown) {
  if (typeof encoded !== "string" || encoded.length > maxDabbleBytes || !/^(?:[A-Za-z0-9+/]+={0,2})$/.test(encoded)) {
    invalid("a referenced mesh is missing or invalid.");
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length < 36 || bytes.length % 36 !== 0 || 84 + bytes.length / 36 * 50 > maxModelBytes ||
      bytes.toString("base64") !== encoded) invalid("invalid mesh triangles.");
  const positions = new Float32Array(bytes.length / 4);
  for (let index = 0; index < positions.length; index++) {
    positions[index] = number(bytes.readFloatLE(index * 4), -maxCoordinate, maxCoordinate, "mesh coordinate");
  }
  return positions;
}

export async function importDabbleProject(bytes: Uint8Array, fileName: string) {
  let raw: unknown;
  if (bytes.byteLength > maxDabbleBytes) invalid("choose a file no larger than 48 MiB.");
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)); }
  catch { invalid("choose a valid .dabble JSON export."); }
  if (!record(raw) || raw.app !== "DabbleCAD" || raw.version !== 1 || !Array.isArray(raw.nodes)) {
    invalid("choose a DabbleCAD version 1 design export.");
  }
  const project = newProject(randomUUID(), randomUUID(), new Date().toISOString());
  project.title = text(raw.name, text(fileName.replace(/\.dabble$/i, ""), "Imported DabbleCAD design"));
  const plane = record(raw.workplane) ? raw.workplane : {};
  const width = number(plane.width ?? 200, 1, maxCoordinate, "workplane width");
  const length = number(plane.length ?? 200, 1, maxCoordinate, "workplane length");
  project.plate.sizeMm = [width, length, 220];
  project.design.plateSizeMm = project.plate.sizeMm;
  project.design.revision = 1;
  const offset = new Vector3(width / 2, length / 2, 0);
  const assetsByRef = new Map<string, { source: Source; z: number }>();
  const meshes: Record<string, MeshData> = {};
  const warnings = new Set<string>();
  if (raw.laser || raw.cnc || raw.vcnc) warnings.add("Laser and CNC workspaces were left in the original file.");
  const meshTable = record(raw.meshes) ? raw.meshes : {};
  const painted = record(raw.meshColors) ? raw.meshColors : {};
  const sizedRounds = Object.hasOwn(raw, "meshGroups");
  let nodeCount = 0, assetBytes = 0;
  function store(asset: Project["assets"][number], mesh: MeshData): Extract<Source, { kind: "mesh" }> {
    assetBytes += asset.bytes.length;
    if (project.assets.length >= maxAssets || assetBytes > maxProjectAssetBytes) invalid("too much imported geometry.");
    project.assets.push(asset);
    meshes[asset.path] = mesh;
    return { kind: "mesh", assetPath: asset.path, dimensionsMm: mesh.dimensionsMm };
  }
  function readMesh(params: RecordData, name: string) {
    if (!record(params.mesh) || typeof params.mesh.ref !== "string") invalid(`“${name}” has no embedded mesh.`);
    const ref = params.mesh.ref;
    const reusable = assetsByRef.get(ref);
    if (reusable) return reusable;
    const positions = meshPositions(Object.hasOwn(meshTable, ref) ? meshTable[ref] : undefined);
    const bounds = new Box3().setFromArray(positions);
    const center = bounds.getCenter(new Vector3());
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] -= center.x;
      positions[i + 1] -= center.y;
      positions[i + 2] -= center.z;
    }
    const part = importedMeshPart(name, [0, 0, 0], bounds.getSize(new Vector3()).toArray(), positions);
    const entry = { source: store(part.asset, part.mesh), z: center.z - bounds.min.z };
    assetsByRef.set(ref, entry);
    if (Object.hasOwn(painted, ref)) warnings.add("Painted mesh faces use the object color in Design Studio.");
    return entry;
  }

  async function readRecipe(kind: Parameters<typeof readDabbleRecipe>[0], params: RecordData, local: Matrix4, name: string) {
    try {
      const legacy = !sizedRounds;
      const scale = [0, 1, 2].map(axis => new Vector3().setFromMatrixColumn(local, axis).length()) as Vec3;
      const sizing = dabbleHasSizing(kind, legacy) ? scale : undefined;
      const detailScale = kind === "text" && !legacy ? Math.max(...scale) : undefined;
      const font = kind === "text" && isDabbleSystemFontName(params.font) ? await resolveDabbleFont(params.font) : undefined;
      const recipe = readDabbleRecipe(kind, params, legacy, sizing, detailScale, font?.sha256);
      const { bytes, mesh, recipe: rebuilt } = await buildDabbleRecipe(recipe, { fontBytes: font?.bytes });
      const source = store({ path: `assets/${randomUUID()}.stl`, name: `${name}.stl`.slice(0, 256), bytes }, mesh);
      return { source: { ...source, dabbleRecipe: rebuilt }, z: mesh.dimensionsMm[2] / 2 };
    } catch (error) {
      invalid(`“${name}” could not be rebuilt. ${error instanceof Error ? error.message : "Invalid shape geometry."}`);
    }
  }

  async function readNode(node: unknown, parent: Matrix4, depth: number, bundles: DesignBundle[],
    insideBoolean: boolean): Promise<ObjectNode[]> {
    if (!record(node) || ++nodeCount > maxObjects || depth > maxGroupDepth) invalid("invalid object tree or too many objects.");
    const group = node.type === "group";
    const name = text(node.name, group ? "DabbleCAD group" : text(node.kind, "DabbleCAD object"));
    const local = matrix(node.matrix);
    const frame = parent.clone().multiply(local);
    const finish = importedFinish(node, local, frame);
    const common = {
      id: randomUUID(), plateId: project.plate.id, name,
      ...(validDesignColor(node.color) ? { color: node.color } : {}),
      ...(node.transparent === true ? { opacityPercent: 45 } : {}),
      ...(!insideBoolean && node.hidden === true ? { hidden: true as const } : {}),
      ...(!insideBoolean && node.locked === true ? { locked: true as const } : {}),
    };
    if (group) {
      if (!Array.isArray(node.children) || node.children.length < 2 || node.children.length > maxGroupMembers ||
          (node.hole === true && node.mode !== "bundle") || (node.mode !== undefined && node.mode !== "union" && node.mode !== "intersect" && node.mode !== "bundle")) {
        invalid(`“${name}” uses an unsupported group.`);
      }
      const bundle = node.mode === "bundle";
      const flatten = bundle && !finish;
      const memberBundles = flatten ? bundles : [];
      const members: ObjectNode[] = [];
      for (const member of node.children) members.push(...await readNode(member, frame, depth + 1, memberBundles, insideBoolean || !flatten));
      if (flatten) {
        bundles.push({ id: common.id, memberIds: members.map(member => member.id) });
        return members.map(member => ({ ...member, ...(common.hidden ? { hidden: true } : {}), ...(common.locked ? { locked: true } : {}) }));
      }
      const operation = bundle ? "bundle" : node.mode === "intersect" ? "intersection" : undefined;
      const result = await buildSolidGroup(members, meshes, operation, finish);
      if (result.boundaryContact) warnings.add("Some bundle bodies touch only at an edge. Print Studio may flag the shared edge.");
      const source = store({ path: `assets/${randomUUID()}.stl`, name: `${name}.stl`.slice(0, 256), bytes: result.bytes }, result.mesh);
      return [{ ...common, source, transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        group: { centerMm: result.centerMm, members, ...(operation ? { operation } : {}),
          ...(memberBundles.length ? { bundles: memberBundles } : {}), ...(finish ? { finish } : {}) },
        ...(node.multicolor === true ? { colorMode: "members" } : {}),
        ...(bundle && members.every(member => member.role === "hole") ? { role: "hole" } : {}) }];
    }
    if (node.type !== "shape" || (node.params !== undefined && !record(node.params))) invalid(`“${name}” is not a valid shape.`);
    const params = record(node.params) ? node.params : {};
    const rounded = roundedShape(node.kind, params, local, sizedRounds);
    const kind = node.kind;
    const shape = rounded ? { source: rounded, z: 10 } :
      node.kind === "mesh" ? readMesh(params, name) :
        isDabbleRecipeKind(kind) && useDabbleRecipe(kind, params)
          ? await readRecipe(kind, params, local, name) : editableSource(kind, params, name);
    if ("reverse" in shape && shape.reverse) frame.multiply(new Matrix4().makeScale(-1, 1, 1));
    const placement = transform(frame, shape.z);
    const role = node.hole === true ? { role: "hole" as const } : {};
    if (!finish) return [{ ...common, source: shape.source, transform: placement, ...role }];
    if (++nodeCount > maxObjects || depth >= maxGroupDepth) invalid("too many objects or group levels for the edge treatment.");
    const member: ObjectNode = { id: randomUUID(), name: `${name} base`.slice(0, 256), plateId: project.plate.id,
      transform: placement, source: shape.source, ...(common.color ? { color: common.color } : {}) };
    const result = await buildSolidGroup([member], meshes, undefined, finish);
    const source = store({ path: `assets/${randomUUID()}.stl`, name: `${name}.stl`.slice(0, 256), bytes: result.bytes }, result.mesh);
    return [{ ...common, source, ...role, transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      group: { members: [member], centerMm: result.centerMm, finish } }];

  }

  const origin = new Matrix4().makeTranslation(...offset.toArray());
  const bundles: DesignBundle[] = [];
  for (const node of raw.nodes) project.design.objects.push(...await readNode(node, origin, 0, bundles, false));
  if (bundles.length) project.design.bundles = bundles;
  if (Array.isArray(raw.notes) && raw.notes.length) {
    if (raw.notes.length > maxDesignNotes) invalid("too many design notes.");
    project.design.notes = raw.notes.map(note => {
      if (!record(note) || !validDesignNoteText(note.text) || !Array.isArray(note.pos) || note.pos.length !== 3) invalid("invalid design note.");
      const point = note.pos.map((value, index) => number(value, -maxTranslationMm, maxTranslationMm, "note position") + offset.getComponent(index)) as Vec3;
      return { id: randomUUID(), text: note.text, point };
    });
  }
  validateProject(project);
  return { project, warnings: [...warnings] };
}
