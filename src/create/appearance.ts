import type { ObjectNode } from "./design";

export const designPalette = ["#707070", "#eb9b56", "#6787b8", "#986879", "#9b875c"];
export const defaultDesignColor = (index: number) => designPalette[Math.max(0, index) % designPalette.length];
export const validDesignColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

export function designFacePalette(object: ObjectNode, fallback: string) {
  if (object.colorMode !== "members" || !object.group) return undefined;
  const body = object.color ?? fallback;
  return [body, ...object.group.members.map((member, index) =>
    member.role === "hole" ? body : member.color ?? defaultDesignColor(index))];
}


export const minimumDesignOpacity = 10;
export const transparentDesignOpacity = 35;
export const validDesignOpacity = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= minimumDesignOpacity && value < 100;

export function setDesignOpacity(object: ObjectNode, opacityPercent: number): ObjectNode {
  if (object.role === "hole" || object.locked || object.hidden ||
      (object.opacityPercent ?? 100) === opacityPercent ||
      (opacityPercent !== 100 && !validDesignOpacity(opacityPercent))) return object;
  const { opacityPercent: previous, ...rest } = object;
  return opacityPercent === 100 ? rest : { ...rest, opacityPercent };
}
