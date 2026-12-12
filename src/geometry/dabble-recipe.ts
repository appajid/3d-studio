import { dabbleSketchOutline, type DabblePoint, type DabbleSketch } from "../create/dabble-sketch";
import { Vector3 } from "three";
import { dabbleControls, dabbleRecipeName, isDabbleRecipe, type DabbleRecipe } from "../create/dabble-recipe";
import { maxCoordinate, maxModelBytes, type ObjectNode } from "../create/design";
import { KINDS, revolve } from "./dabble/shapes.js";
import { installKernel, regionPolys } from "./dabble/solid.js";
import { exportStl, parseStl, type MeshData } from "./mesh";
import { kernel } from "./solid";

function chamferedTube(params: DabbleRecipe["params"]) {
  const outer = 10;
  const inner = outer - Number(params.wall);
  const bevel = Math.max(0, Math.min(Number(params.bevel), (outer - inner) / 2 - 0.01));
  const profile = bevel > 0.001
    ? [[inner + bevel, 0], [outer - bevel, 0], [outer, bevel], [outer, 20 - bevel],
      [outer - bevel, 20], [inner + bevel, 20], [inner, 20 - bevel], [inner, bevel]]
    : [[inner, 0], [outer, 0], [outer, 20], [inner, 20]];
  return revolve(profile, Math.round(Number(params.sides)), true);
}

// Match DabbleCAD's sheet-to-profile coordinates for extrusion and revolution.
function sketchProfiles(sketch: DabbleSketch, revolve: boolean) {
  const additions: DabblePoint[][] = [], cuts: DabblePoint[][] = [];
  for (const item of sketch.items) (item.cut ? cuts : additions).push(dabbleSketchOutline(item));
  if (!additions.length) throw new Error("Add a solid sketch element before applying.");
  if (revolve) cuts.push([[-100000, -100000], [0, -100000], [0, 100000], [-100000, 100000]]);
  const profiles = regionPolys(additions, cuts);
  if (!profiles?.length) throw new Error(revolve
    ? "The sketch needs an area to the right of the revolve axis." : "The sketch needs a solid area after applying the cutouts.");
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const { outer } of profiles) for (const [x, y] of outer) {
    left = Math.min(left, x); right = Math.max(right, x);
    bottom = Math.min(bottom, y); top = Math.max(top, y);
  }
  const dx = revolve ? 0 : (left + right) / 2;
  const dy = revolve ? bottom : (bottom + top) / 2;
  const shift = ([x, y]: DabblePoint): DabblePoint => [x - dx, y - dy];
  return profiles.map(({ outer, holes }) => ({ outer: outer.map(shift), holes: holes.map(hole => hole.map(shift)) }));
}

export async function buildDabbleRecipe(recipe: DabbleRecipe, { fontBytes, rebuildSketch }: {
  fontBytes?: Uint8Array; rebuildSketch?: boolean;
} = {}) {
  if (!isDabbleRecipe(recipe)) throw new Error("The DabbleCAD shape parameters are invalid.");
  if (Boolean(recipe.systemFontSha256) !== Boolean(fontBytes)) throw new Error("The original system font is required to rebuild this text.");
  installKernel(await kernel());
  const { kind, sizing, sketch } = recipe;
  if (sketch && (rebuildSketch || !Array.isArray(recipe.params.polys) || !recipe.params.polys.length)) {
    recipe = { ...recipe, params: { ...recipe.params, polys: sketchProfiles(sketch, recipe.params.mode === "revolve") } };
    if (!isDabbleRecipe(recipe)) throw new Error("The regenerated sketch exceeds the supported profile size.");
  }
  const params: Record<string, unknown> = { ...recipe.params, ...(fontBytes ? { fontBytes } : {}) };
  for (const field of dabbleControls(kind, recipe.legacy)) {
    if (field.type !== "range" || !field.auto || params[field.key] !== "auto") continue;
    const radius = Number(params[field.auto]) * (recipe.detailScale ?? 1);
    params[field.key] = radius <= 0.01 ? 2 : Math.min(48, Math.max(2, Math.ceil(Math.PI / (4 * Math.acos(1 - 0.01 / radius)))));
  }

  const geometry = recipe.legacy && kind === "tube" ? chamferedTube(recipe.params) : KINDS[kind].build(
    recipe.legacy && kind === "text" ? { ...params, legacyBevel: true } : params, sizing);
  try {
    const coordinates = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const count = index?.count ?? coordinates.count;
    if (count < 12 || count % 3 !== 0 || 84 + count / 3 * 50 > maxModelBytes) {
      throw new Error(`${dabbleRecipeName(kind)} exceeds the supported geometry size.`);
    }
    if (sizing) geometry.scale(1 / sizing[0], 1 / sizing[1], 1 / sizing[2]);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const dimensionsMm = bounds.getSize(new Vector3()).toArray();
    if (dimensionsMm.some(value => !Number.isFinite(value) || value < 0.001 || value > maxCoordinate)) {
      throw new Error(`${dabbleRecipeName(kind)} has unsupported dimensions.`);
    }
    const center = bounds.getCenter(new Vector3());
    const positions = new Float32Array(count * 3);
    for (let point = 0; point < count; point++) {
      const vertex = index ? index.getX(point) : point;
      positions[point * 3] = coordinates.getX(vertex) - center.x;
      positions[point * 3 + 1] = coordinates.getY(vertex) - center.y;
      positions[point * 3 + 2] = coordinates.getZ(vertex) - center.z;
    }
    const assetPath = "recipe";
    const object: ObjectNode = { id: assetPath, plateId: assetPath, name: dabbleRecipeName(kind),
      source: { kind: "mesh", assetPath, dimensionsMm },
      transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
    const bytes = exportStl([object], { [assetPath]: { positions, dimensionsMm } satisfies MeshData });
    return { bytes, mesh: parseStl(bytes), recipe };
  } finally {
    geometry.dispose();
  }
}
