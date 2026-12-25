import { Euler, MathUtils, Quaternion } from "three";
import { assembleObjects } from "../create/assembly";
import type { ObjectNode, Vec3 } from "../create/design";
import { planFromObject, planPieces, resolvePlan, type AiPlan, type AiValue } from "./plan";

// Joining may change sizes by a few hundredths of a millimetre.
const close = (a: number, b: number) => Math.abs(a - b) < 0.25;
const turned = (turn: readonly number[]) => new Quaternion().setFromEuler(new Euler(...turn.map(MathUtils.degToRad) as Vec3, "XYZ"));
const shifted = /^\((.*)\) \+ (-?\d+(?:\.\d+)?)$/;
function shift(value: AiValue, by: number): AiValue {
  if (Math.abs(by) < 0.001) return value;
  if (typeof value === "number") return Number((value + by).toFixed(3));
  const before = shifted.exec(value), total = Number(((before ? Number(before[2]) : 0) + by).toFixed(3));
  const inner = before ? before[1] : value;
  return total ? `(${inner}) + ${total}` : inner;
}

/**
 * Finds the design that a part came from, so its size sliders work again after the project was closed.
 * Undefined when the shapes were changed by hand since, because the sliders would undo that work.
 */
export function savedPlan(selected: ObjectNode, objects: readonly ObjectNode[], plate: Vec3): { plan: AiPlan; ids: string[] } | undefined {
  const plan = selected.aiPlan;
  if (!plan) return undefined;
  const names = planPieces(plan), set = selected.assembly?.id;
  let nodes = [selected];
  if (names.length > 1) {
    const parts = objects.filter(object => object.assembly?.id === set);
    if (!set || parts.length !== names.length || parts.some(part => part.locked || part.hidden || part.transform.scale.some(value => !close(value, 1)))) return undefined;
    const assembled = assembleObjects(parts);
    const ordered = names.map(name => assembled.find(part => part.assembly?.piece === name));
    if (ordered.some(part => !part)) return undefined;
    nodes = ordered as ObjectNode[];
  }
  let by: number[] | undefined;
  try {
    const wanted = resolvePlan(plan);
    const colors = new Map<number, string | undefined>();
    for (const [index, node] of nodes.entries()) {
      const actual = planFromObject(node, plate)?.parts;
      const expected = wanted.map((item, at) => ({ ...item, index: at })).filter(({ part }) => names.length < 2 || part.piece === names[index]);
      if (!actual || actual.length !== expected.length) return undefined;
      for (const [at, { part, size, at: spot, turn, round, detail, index: number }] of expected.entries()) {
        const now = actual[at], place = now.at as Vec3;
        by ??= place.map((value, axis) => value - spot[axis]);
        if (now.shape !== part.shape || Boolean(now.hole) !== Boolean(part.hole) || (now.text ?? "") !== (part.text ?? "") ||
            !(now.size as Vec3).every((value, axis) => close(value, size[axis])) || !place.every((value, axis) => close(value - by![axis], spot[axis])) ||
            turned((now.turn ?? [0, 0, 0]) as Vec3).angleTo(turned(turn)) > 0.01 || Math.abs(Number(now.round ?? 0) - (round > 0.05 ? round : 0)) > 0.25 ||
            (detail !== undefined && now.detail !== undefined && now.detail !== detail)) return undefined;
        if (part.color && now.color !== part.color) colors.set(number, now.color);
      }
    }
    const [x, y, z] = names.length > 1 ? [0, 0, 0] : by ?? [0, 0, 0];
    return { ids: nodes.map(node => node.id), plan: { ...plan, title: names.length > 1 ? plan.title : selected.name, parts: plan.parts.map((part, index) => ({ ...part,
      at: [shift(part.at[0], x), shift(part.at[1], y), shift(part.at[2], z)] as AiPlan["parts"][number]["at"],
      ...(colors.get(index) ? { color: colors.get(index) } : {}) })) } };
  } catch { return undefined; }
}

/** What an AI or the sliders can work on: the saved design, or else the shapes as they are now. */
export function editablePlan(selected: ObjectNode, objects: readonly ObjectNode[], plate: Vec3) {
  const saved = savedPlan(selected, objects, plate);
  if (saved) return saved;
  const plan = planFromObject(selected, plate);
  return plan && { plan, ids: [selected.id] };
}
