import { Euler, MathUtils, Quaternion } from "three";
import { validDesignColor } from "../create/appearance";
import { validShapeText } from "../create/catalog-shapes";
import { designMatrix } from "../create/affine";
import type { ObjectNode, Primitive, PrimitiveParameters, Vec3 } from "../create/design";
import { memberOnPlate } from "../create/groups";

/** A number, or a short formula that uses the plan's named sizes, such as "width / 2 - wall". */
export type AiValue = number | string;
type AiVec = [AiValue, AiValue, AiValue];
export type AiSize = { id: string; label: string; value: number; min: number; max: number };
export type AiPart = {
  name: string; shape: AiShape; size: AiVec; at: AiVec; turn?: AiVec; hole?: true; round?: AiValue;
  detail?: AiValue; text?: string; color?: string;
  /** Parts with the same piece name are joined. Different pieces print separately. */
  piece?: string;
};
export type AiPlan = { title: string; summary: string; sizes: AiSize[]; parts: AiPart[];
  /** Pieces that print better upside down. */
  flip?: string[] };

export const aiShapes = ["box", "cylinder", "sphere", "cone", "wedge", "prism", "tube", "pyramid", "halfSphere",
  "torus", "capsule", "heart", "star", "roundedCylinder", "text"] as const satisfies readonly Primitive[];
export type AiShape = typeof aiShapes[number];
const detailKeys = { cone: "topPercent", prism: "sides", tube: "borePercent" } as const;
const detailRules = { cone: [0, 100, 0], prism: [3, 24, 6], tube: [10, 90, 60] } as const;
export const maxAiParts = 24;
export const maxAiSizes = 12;
export const maxAiPieces = 8;
const maxLength = 1000;
const minLength = 0.2;
const roundSteps = 6;
const idFormat = /^[a-z][A-Za-z0-9]{0,23}$/;
const functions = { min: Math.min, max: Math.max } as const;

export class AiPlanError extends Error {}

/** Evaluates sums of numbers and named sizes. Nothing here can reach the rest of the app. */
export function evaluate(input: AiValue, sizes: Readonly<Record<string, number>>): number {
  if (typeof input === "number") return input;
  const source = input;
  if (source.length > 160) throw new AiPlanError("A formula in this design is too long.");
  const tokens = source.match(/\d+(?:\.\d+)?|\.\d+|[A-Za-z][A-Za-z0-9]*|[-+*/(),]|\S/g) ?? [];
  let next = 0, depth = 0;
  const fail = (): never => { throw new AiPlanError(`The formula “${source}” could not be read.`); };
  function atom(): number {
    if (++depth > 40) fail();
    try {
      const token = tokens[next++];
      if (token === undefined) return fail();
      if (token === "-") return -atom();
      if (token === "+") return atom();
      if (token === "(") {
        const value = sum();
        if (tokens[next++] !== ")") fail();
        return value;
      }
      if (/^[\d.]/.test(token)) return Number(token);
      if (Object.hasOwn(functions, token) && tokens[next] === "(") {
        next++;
        const values = [sum()];
        while (tokens[next] === ",") { next++; values.push(sum()); }
        if (tokens[next++] !== ")") fail();
        return functions[token as keyof typeof functions](...values);
      }
      if (!Object.hasOwn(sizes, token)) throw new AiPlanError(`The formula “${source}” uses an unknown size, “${token}”.`);
      return sizes[token];
    } finally { depth--; }
  }
  function product(): number {
    let value = atom();
    while (tokens[next] === "*" || tokens[next] === "/") {
      const operator = tokens[next++], right = atom();
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  }
  function sum(): number {
    let value = product();
    while (tokens[next] === "+" || tokens[next] === "-") {
      const operator = tokens[next++], right = product();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }
  const value = sum();
  if (next !== tokens.length || !Number.isFinite(value)) fail();
  return value;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const words = (value: unknown, limit: number) => typeof value === "string"
  ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, limit).trim() : "";
const isValue = (value: unknown): value is AiValue =>
  typeof value === "number" ? Number.isFinite(value) : typeof value === "string" && value.trim().length > 0;

function vector(value: unknown, message: string): AiVec {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(isValue)) throw new AiPlanError(message);
  return [value[0], value[1], value[2]];
}

export const sizeValues = (plan: AiPlan) => Object.fromEntries(plan.sizes.map(size => [size.id, size.value]));

/** Reads a plan from an AI reply. Everything in it is untrusted until this accepts it. */
export function readAiPlan(input: unknown): AiPlan {
  const source = record(input);
  if (!source) throw new AiPlanError("The AI did not return a design.");
  const rawSizes = source.sizes ?? [], rawParts = source.parts;
  if (!Array.isArray(rawSizes) || rawSizes.length > maxAiSizes) throw new AiPlanError(`Use up to ${maxAiSizes} named sizes.`);
  const sizes = rawSizes.map((item): AiSize => {
    const size = record(item);
    const { id, value, min, max } = size ?? {};
    if (typeof id !== "string" || !idFormat.test(id) || Object.hasOwn(functions, id)) throw new AiPlanError("A named size has an invalid id.");
    if (typeof value !== "number" || typeof min !== "number" || typeof max !== "number" ||
        ![value, min, max].every(Number.isFinite) || min < 0 || max > maxLength || min >= max) {
      throw new AiPlanError(`The size “${id}” needs a value inside a sensible range.`);
    }
    return { id, label: words(size?.label, 40) || id, value: Math.min(max, Math.max(min, value)), min, max };
  });
  if (new Set(sizes.map(size => size.id)).size !== sizes.length) throw new AiPlanError("Two named sizes share an id.");
  if (!Array.isArray(rawParts) || !rawParts.length || rawParts.length > maxAiParts) {
    throw new AiPlanError(`A design needs 1 to ${maxAiParts} parts.`);
  }
  const parts = rawParts.map((item, index): AiPart => {
    const part = record(item);
    const name = words(part?.name, 60) || `Part ${index + 1}`;
    const shape = part?.shape;
    if (!part || !aiShapes.includes(shape as AiShape)) throw new AiPlanError(`${name} uses a shape this app does not have.`);
    const text = shape === "text" ? words(part.text, 24).toUpperCase() : undefined;
    if (text !== undefined && !validShapeText(text)) throw new AiPlanError(`${name} can use letters A to Z, numbers, spaces and hyphens.`);
    const color = typeof part.color === "string" && validDesignColor(part.color) ? part.color.toLowerCase() : undefined;
    return {
      name, shape: shape as AiShape, size: vector(part.size, `${name} needs three sizes.`),
      at: vector(part.at, `${name} needs a position.`),
      ...(part.turn === undefined || part.turn === null ? {} : { turn: vector(part.turn, `${name} has an invalid rotation.`) }),
      ...(part.hole === true ? { hole: true as const } : {}),
      ...(shape === "box" && isValue(part.round) ? { round: part.round } : {}),
      ...(Object.hasOwn(detailKeys, shape as string) && isValue(part.detail) ? { detail: part.detail } : {}),
      ...(text ? { text } : {}), ...(color ? { color } : {}),
      ...(words(part.piece, 40) ? { piece: words(part.piece, 40) } : {}),
    };
  });
  const pieces = [...new Set(parts.flatMap(part => part.piece ?? []))];
  if (pieces.length < 2) for (const part of parts) delete part.piece;
  else {
    if (pieces.length > maxAiPieces) throw new AiPlanError(`Use up to ${maxAiPieces} separate pieces.`);
    const lost = parts.find(part => !part.piece);
    if (lost) throw new AiPlanError(`${lost.name} needs the name of the piece it belongs to.`);
    const empty = pieces.find(piece => parts.every(part => part.piece !== piece || part.hole));
    if (empty) throw new AiPlanError(`The piece “${empty}” needs at least one solid part.`);
  }
  const flip = pieces.length > 1 && Array.isArray(source.flip) ? pieces.filter(piece => (source.flip as unknown[]).some(name => words(name, 40) === piece)) : [];
  if (parts.every(part => part.hole)) throw new AiPlanError("A design needs at least one solid part.");
  const plan = { title: words(source.title, 60) || "AI design", summary: words(source.summary, 400), sizes, parts, ...(flip.length ? { flip } : {}) };
  resolvePlan(plan);
  return plan;
}

/** The names of the separate pieces, in order. Empty when the design prints as one piece. */
export const planPieces = (plan: AiPlan) => [...new Set(plan.parts.flatMap(part => part.piece ?? []))];

type ResolvedPart = { part: AiPart; size: Vec3; at: Vec3; turn: Vec3; round: number; detail?: number };
export function resolvePlan(plan: AiPlan): ResolvedPart[] {
  const sizes = sizeValues(plan);
  return plan.parts.map(part => {
    const number = (value: AiValue) => evaluate(value, sizes);
    const size = part.size.map(number) as Vec3;
    if (size.some(value => value < minLength || value > maxLength)) {
      throw new AiPlanError(`${part.name} would be too small or too large at these sizes.`);
    }
    const at = part.at.map(number) as Vec3;
    if (at.some(value => Math.abs(value) > maxLength)) throw new AiPlanError(`${part.name} is placed too far away.`);
    const turn = (part.turn ?? [0, 0, 0]).map(value => number(value) % 360) as Vec3;
    const round = part.round === undefined ? 0 : Math.max(0, Math.min(number(part.round), Math.min(...size) / 2 - 0.01));
    const rule = Object.hasOwn(detailRules, part.shape) ? detailRules[part.shape as keyof typeof detailRules] : undefined;
    const detail = rule && Math.round(Math.min(rule[1], Math.max(rule[0], part.detail === undefined ? rule[2] : number(part.detail))));
    return { part, size, at, turn, round, detail };
  });
}

/** Tiny size differences, far below what a printer can show, that pull apart faces which almost line up. */
export const planNudgesMm = [0, 0.01, 0.023];

/** Builds the app's own editable shapes. The first position in a plan is measured from the middle of the build plate. */
export function planObjects(plan: AiPlan, plateId: string, plate: Vec3, nextId: () => string, separateMm = 0): ObjectNode[] {
  return resolvePlan(plan).map(({ part, size, at, turn, round, detail }, index) => {
    const [widthMm, depthMm, heightMm] = size.map(value => value + separateMm * (index % 7));
    const parameters: PrimitiveParameters = { widthMm, depthMm, heightMm,
      ...(detail === undefined ? {} : { [detailKeys[part.shape as keyof typeof detailKeys]]: detail }),
      ...(part.text ? { text: part.text } : {}) };
    const angles = turn.map(MathUtils.degToRad) as Vec3;
    return {
      id: nextId(), name: part.name, plateId, ...(part.hole ? { role: "hole" as const } : {}), ...(part.color ? { color: part.color } : {}),
      source: { kind: "primitive", primitive: part.shape, parameters,
        ...(round > 0.05 ? { rounding: { radiusMm: round, steps: roundSteps, basisMm: [widthMm, depthMm, heightMm] as Vec3 } } : {}) },
      transform: { translationMm: [at[0] + plate[0] / 2, at[1] + plate[1] / 2, at[2]], scale: [1, 1, 1],
        rotation: new Quaternion().setFromEuler(new Euler(...angles, "XYZ")).normalize().toArray() },
    };
  });
}

const tidy = (value: number) => Number(value.toFixed(3));

/** Describes an existing design so an AI can change it. Undefined when it holds shapes a plan cannot express. */
export function planFromObject(object: ObjectNode, plate: Vec3): AiPlan | undefined {
  const group = object.group;
  if (object.role || object.hidden || object.locked || object.linkedPattern || object.componentLink ||
      group && (group.operation || group.finish || group.bundles)) return undefined;
  const nodes = group ? group.members.map(member => memberOnPlate(object, member)) : [object];
  if (nodes.length > maxAiParts) return undefined;
  const parts: AiPart[] = [];
  for (const node of nodes) {
    const { source, transform } = node;
    if (node.group || source.kind !== "primitive" || !aiShapes.includes(source.primitive as AiShape) || source.edgeTreatment ||
        source.rounding && (source.primitive !== "box" || source.rounding.chamfer) || transform.shear || transform.mirroredX ||
        !(designMatrix(transform).determinant() > 0)) return undefined;
    const shape = source.primitive as AiShape, { widthMm, depthMm, heightMm } = source.parameters;
    const rotation = new Euler().setFromQuaternion(new Quaternion(...transform.rotation), "XYZ");
    const turn = [rotation.x, rotation.y, rotation.z].map(value => tidy(MathUtils.radToDeg(value))) as Vec3;
    const key = Object.hasOwn(detailKeys, shape) ? detailKeys[shape as keyof typeof detailKeys] : undefined;
    parts.push({
      name: node.name, shape, size: [widthMm, depthMm, heightMm].map((value, axis) => tidy(value * transform.scale[axis])) as Vec3,
      at: transform.translationMm.map((value, axis) => tidy(axis < 2 ? value - plate[axis] / 2 : value)) as Vec3,
      ...(turn.some(Boolean) ? { turn } : {}), ...(node.role === "hole" ? { hole: true as const } : {}),
      ...(source.rounding ? { round: tidy(source.rounding.radiusMm) } : {}),
      ...(key && source.parameters[key] !== undefined ? { detail: source.parameters[key] } : {}),
      ...(shape === "text" && source.parameters.text ? { text: source.parameters.text } : {}),
      ...(node.color ? { color: node.color } : {}),
    });
  }
  try { return readAiPlan({ title: object.name, summary: "", sizes: [], parts }); } catch { return undefined; }
}

export function parseAiReply(reply: string): { plan: AiPlan } | { refusal: string } {
  const start = reply.indexOf("{"), end = reply.lastIndexOf("}");
  let data: unknown;
  try { data = start < 0 || end < start ? undefined : JSON.parse(reply.slice(start, end + 1)); } catch { /* Reported below. */ }
  const object = record(data);
  if (!object) throw new AiPlanError("The AI did not return a design this app can read.");
  const refusal = words(object.refusal, 300);
  if (refusal && !object.parts) return { refusal };
  return { plan: readAiPlan(object) };
}
