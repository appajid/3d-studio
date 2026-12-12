import { maxGroupMembers, maxTranslationMm, type ObjectNode, type Vec3 } from "./design";
import type { PatternAxis } from "./pattern";
import { moveObjectBy } from "./precision";

export type LinkedPattern = { axis: PatternAxis; count: number; spacing: number };

export function isLinkedPattern(value: unknown): value is LinkedPattern {
  if (!value || typeof value !== "object") return false;
  const pattern = value as Partial<LinkedPattern>;
  return (pattern.axis === "X" || pattern.axis === "Y") &&
    typeof pattern.count === "number" && Number.isInteger(pattern.count) && pattern.count >= 2 && pattern.count <= maxGroupMembers &&
    typeof pattern.spacing === "number" && Number.isFinite(pattern.spacing) && Math.abs(pattern.spacing) >= 0.001 &&
    Math.abs(pattern.spacing) <= maxTranslationMm;
}

export function linkedPatternMembers(master: ObjectNode, pattern: LinkedPattern, previous: readonly ObjectNode[],
  nextId: () => string): ObjectNode[] {
  if (master.group || master.role || !isLinkedPattern(pattern)) throw new Error("Choose a single solid and valid pattern settings.");
  return [master, ...Array.from({ length: pattern.count - 1 }, (_, i) => {
    const distance = (i + 1) * pattern.spacing;
    const offset: Vec3 = pattern.axis === "X" ? [distance, 0, 0] : [0, distance, 0];
    return { ...moveObjectBy(master, offset), id: previous[i + 1]?.id ?? nextId(),
      name: `${master.name.slice(0, 65).trimEnd()} copy ${i + 2}` };
  })];
}
