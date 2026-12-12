import type { Vec3 } from "./design";
import type { Point2 } from "./sketch";

export type LoftSection = {
  profile: "circle" | "rectangle";
  center: Point2;
  z: number;
  width: number;
  depth: number;
};
export type Loft = { sections: LoftSection[]; wall: number };
export const maxLoftSections = 8;
export const maxLoftOffset = 200;
export const maxLoftHeight = 500;
export const minLoftSpacing = 0.5;
export const loftSamples = 48;

export const defaultLoft = (): Loft => ({
  sections: [
    { profile: "rectangle", center: [0, 0], z: 0, width: 50, depth: 38 },
    { profile: "circle", center: [8, 0], z: 36, width: 24, depth: 24 },
  ], wall: 0,
});

const within = (value: number, min: number, max: number) =>
  Number.isFinite(value) && value >= min && value <= max;

export function loftIssue(loft: Loft): string | undefined {
  const { sections, wall } = loft;
  if (!Array.isArray(sections) || sections.length < 2 || sections.length > maxLoftSections) {
    return "Use 2 to 8 parallel sections.";
  }
  if (!within(wall, 0, 80) || wall > 0 && wall < 0.1) {
    return "Use zero for a solid or enter a wall thickness of at least 0.1 mm.";
  }
  for (const [i, section] of sections.entries()) {
    if (!section || !Array.isArray(section.center) || section.center.length !== 2 ||
        !section.center.every(v => within(v, -maxLoftOffset, maxLoftOffset)) ||
        !within(section.z, 0, maxLoftHeight) || !within(section.width, 1, 200) ||
        !within(section.depth, 1, 200) ||
        (section.profile !== "rectangle" && section.profile !== "circle") ||
        (section.profile === "circle" && section.depth !== section.width)) {
      return `Check the size, height and offsets of section ${i + 1}.`;
    }
    if (i === 0 ? section.z !== 0 : section.z - sections[i - 1].z < minLoftSpacing) {
      return "Start at height zero and leave at least 0.5 mm between consecutive sections.";
    }
    if (wall && Math.min(section.width, section.depth) - 2 * wall < 0.2 - 1e-9) {
      return `The wall is too thick at section ${i + 1}. Leave at least 0.2 mm of opening.`;
    }
  }
}

export function isLoft(value: unknown): value is Loft {
  return Boolean(value && typeof value === "object" && !loftIssue(value as Loft));
}

export function loftBounds({ sections }: Loft) {
  const min: Vec3 = [
    Math.min(...sections.map(s => s.center[0] - s.width / 2)),
    Math.min(...sections.map(s => s.center[1] - s.depth / 2)), 0,
  ];
  const max: Vec3 = [
    Math.max(...sections.map(s => s.center[0] + s.width / 2)),
    Math.max(...sections.map(s => s.center[1] + s.depth / 2)), sections[sections.length - 1].z,
  ];
  return { center: max.map((v, i) => (v + min[i]) / 2) as Vec3, size: max.map((v, i) => v - min[i]) as Vec3 };
}

export function loftRing(section: LoftSection, inset = 0): Point2[] {
  return Array.from({ length: loftSamples }, (_, i) => {
    const angle = i * 2 * Math.PI / loftSamples;
    const x = Math.cos(angle), y = Math.sin(angle);
    // Equal angles on the square's perimeter give the circle and rectangle compatible corners and axes.
    const divisor = section.profile === "rectangle" ? Math.max(Math.abs(x), Math.abs(y)) : 1;
    return [section.center[0] + (section.width / 2 - inset) * x / divisor,
      section.center[1] + (section.depth / 2 - inset) * y / divisor];
  });
}
