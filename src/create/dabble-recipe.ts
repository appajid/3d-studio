import { importDabbleSketch, isDabbleSketch, type DabbleSketch } from "./dabble-sketch";
import { dabbleRecipeCatalog } from "./dabble-recipe-catalog";

type Kind = keyof typeof dabbleRecipeCatalog;
type Profile = { outer: Point[]; holes: Point[][] };
type Point = [number, number];
export type DabbleRecipe = {
  kind: Kind;
  params: Record<string, number | string | Profile[]>;
  legacy: boolean;
  sizing?: [number, number, number];
  detailScale?: number;
  systemFontSha256?: string;
  sketch?: DabbleSketch;
};
export type DabbleControl = { key: string; label: string } & (
  { type: "range"; min: number; max: number; step: number; def: number; auto?: string } |
  { type: "text"; def: string } |
  { type: "select"; options: string[]; def: string });

export function isDabbleRecipeKind(value: unknown): value is Kind {
  return typeof value === "string" && Object.hasOwn(dabbleRecipeCatalog, value);
}

export function dabbleControls(kind: Kind, legacy: boolean): readonly DabbleControl[] {
  const controls: readonly DabbleControl[] = dabbleRecipeCatalog[kind].controls as DabbleControl[];
  if (legacy && kind === "tube") return controls.flatMap(control => {
    if (control.key === "segments" || control.type !== "range") return [];
    return [{ ...control, max: control.key === "wall" ? 9.8 : control.key === "bevel" ? 2 : control.max }];
  });
  if (legacy && kind === "text") return controls.map(control =>
    control.key === "segments" && control.type === "range" ? { ...control, max: 8, auto: undefined } : control);
  if (legacy && kind === "extrusion") return controls.filter(control => control.key === "depth");
  return controls;
}

export function dabbleRecipeName(kind: Kind) {
  return dabbleRecipeCatalog[kind].name;
}

export function dabbleHasSizing(kind: Kind, legacy: boolean) {
  const definition: { sized?: boolean } & { name: string } = dabbleRecipeCatalog[kind];
  return definition.sized === true && !(legacy && kind === "tube");
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const maxOutlinePoints = 4096;
export const maxDabbleTextLength = 256;

function validPolys(value: unknown): value is Profile[] {
  if (!Array.isArray(value) || value.length > 128) return false;
  let total = 0;
  function ring(points: unknown) {
    return Array.isArray(points) && points.length >= 3 && (total += points.length) <= maxOutlinePoints &&
      points.every(point => Array.isArray(point) && point.length === 2 && point.every(coord => inRange(coord, -10000, 10000)));
  }
  return value.every(poly => record(poly) && Object.keys(poly).every(key => key === "outer" || key === "holes") &&
    ring(poly.outer) && Array.isArray(poly.holes) && poly.holes.every(ring));
}

export function isDabbleSystemFontName(value: unknown): value is string {
  return typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= 255 &&
    value !== "Sans" && value !== "Sans Bold" && !/[\x00-\x1f\x7f/\\:]/.test(value) && value !== "." && value !== "..";
}

function validControl(control: DabbleControl, value: unknown, systemFont = false) {
  if (control.key === "font" && systemFont) return isDabbleSystemFontName(value);
  if (control.type === "range") return inRange(value, control.min, control.max) || (control.auto && value === "auto");
  if (control.type === "select") return typeof value === "string" && control.options.includes(value);
  return typeof value === "string" && value.length <= maxDabbleTextLength && !/[\x00-\x09\x0B\x0C\x0E-\x1F]/.test(value);
}

export function isDabbleRecipe(value: unknown): value is DabbleRecipe {
  if (!record(value) || !isDabbleRecipeKind(value.kind) || typeof value.legacy !== "boolean" || !record(value.params) ||
      Object.keys(value).some(key => !["kind", "legacy", "params", "sizing", "detailScale", "systemFontSha256", "sketch"].includes(key))) return false;
  const { kind, legacy, params, sizing } = value;
  if (dabbleHasSizing(kind, legacy)) {
    if (!Array.isArray(sizing) || sizing.length !== 3 || !sizing.every(coord => inRange(coord, 0.001, 100))) return false;
  } else if (sizing !== undefined) return false;
  if (kind === "text" && !legacy ? !inRange(value.detailScale, 0.001, 100) : value.detailScale !== undefined) return false;
  const systemFont = value.systemFontSha256 !== undefined;
  if (systemFont && (kind !== "text" || typeof value.systemFontSha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.systemFontSha256))) return false;
  if (value.sketch !== undefined && (kind !== "extrusion" || !isDabbleSketch(value.sketch))) return false;
  const fields = dabbleControls(kind, legacy);
  if (!fields.every(field => validControl(field, params[field.key], systemFont))) return false;
  return kind === "extrusion"
    ? validPolys(params.polys) && Object.keys(params).length === fields.length + 1
    : Object.keys(params).length === fields.length;
}

export function readDabbleRecipe(kind: Kind, input: Record<string, unknown>, legacy: boolean, sizing: DabbleRecipe["sizing"], detailScale?: number, systemFontSha256?: string) {
  const params: Record<string, unknown> = {};
  const construction = kind === "extrusion" && input.sketch !== undefined ? importDabbleSketch(input.sketch) : undefined;
  const sketchSettings: Record<string, unknown> = construction ? {
    depth: construction.depth, mode: construction.mode, angle: construction.angle,
  } : {};
  for (const field of dabbleControls(kind, legacy)) {
    const value = Object.hasOwn(input, field.key) ? input[field.key] : sketchSettings[field.key] ?? field.def;
    if (!validControl(field, value, systemFontSha256 !== undefined)) {
      throw new Error(`Invalid ${field.label} for ${dabbleRecipeName(kind)}.`);
    }
    params[field.key] = value;
  }
  if (kind === "extrusion") {
    const polys = input.polys ?? [];
    if (!Array.isArray(polys)) throw new Error("Invalid Scribble outline.");
    params.polys = polys.map(poly => record(poly) ? { ...poly, holes: poly.holes ?? [] } : poly);
  }
  const recipe = { kind, params, legacy, ...(sizing ? { sizing } : {}), ...(detailScale !== undefined ? { detailScale } : {}), ...(systemFontSha256 ? { systemFontSha256 } : {}), ...(construction ? { sketch: construction.sketch } : {}) };
  if (!isDabbleRecipe(recipe)) throw new Error(`Invalid ${dabbleRecipeName(kind)} recipe.`);
  return recipe;
}
