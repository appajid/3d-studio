import type { Vec3 } from "./design";

type PresetDetails = { name: string; size: Vec3; category: "Basic shapes" | "More shapes" | "Symbols & flat shapes" | "Hardware" };
const basic = (name: string, size: Vec3 = [24, 24, 20]): PresetDetails => ({ name, size, category: "Basic shapes" });
const more = (name: string, size: Vec3 = [24, 24, 20]): PresetDetails => ({ name, size, category: "More shapes" });
const symbol = (name: string, size: Vec3 = [25, 25, 5]): PresetDetails => ({ name, size, category: "Symbols & flat shapes" });
const hardware = (name: string, size: Vec3): PresetDetails => ({ name, size, category: "Hardware" });

export const catalogShapes = {
  pyramid: basic("Pyramid"), roof: basic("Roof"), roundRoof: basic("Round Roof"),
  halfSphere: basic("Half Sphere", [30, 30, 15]), paraboloid: basic("Paraboloid"),
  torus: basic("Torus", [30, 30, 8]), ring: basic("Ring", [26, 26, 4]),
  heart: basic("Heart", [28, 26, 8]), star: basic("Star", [28, 28, 7]),
  icosahedron: basic("Icosahedron"), dodecahedron: basic("Dodecahedron"),
  octahedron: basic("Octahedron"), tetrahedron: basic("Tetrahedron"),
  diamond: basic("Diamond", [30, 30, 17]), boxShell: basic("Box Shell", [30, 24, 12]),
  text: basic("Text", [36, 12, 4]),
  capsule: more("Capsule", [16, 16, 28]), egg: more("Egg", [22, 22, 30]),
  bowl: more("Bowl", [30, 30, 14]), cup: more("Cup", [24, 24, 26]),
  openBox: more("Open Box", [30, 24, 14]), spring: more("Spring", [22, 22, 30]),
  torusKnot: more("Torus Knot", [32, 32, 13]), sixPointStar: more("6-Point Star", [28, 28, 7]),
  burst: more("Burst", [28, 28, 7]), hexagonalPrism: more("Hexagonal Prism"),
  triangularPrism: more("Triangular Prism"), truncatedCone: more("Truncated Cone"),
  roundedBox: more("Rounded Box"), roundedCylinder: more("Rounded Cylinder"),
  diamondPrism: more("Diamond Prism", [28, 18, 10]), gem: more("Faceted Gem", [28, 28, 14]),
  arrow: symbol("Arrow", [32, 21, 5]), plus: symbol("Plus"), moon: symbol("Moon"),
  lightning: symbol("Lightning", [18, 29, 5]), drop: symbol("Drop", [21, 28, 6]),
  speechBubble: symbol("Speech Bubble", [31, 23, 5]), roundedSlot: symbol("Rounded Slot", [32, 14, 5]),
  trapezoid: symbol("Trapezoid"), parallelogram: symbol("Parallelogram"),
  semicircle: symbol("Semicircle", [30, 15, 5]), quarterCircle: symbol("Quarter Circle"),
  hexNut: hardware("Hex Nut Blank", [20, 18, 8]), washer: hardware("Washer", [24, 24, 2.5]),
  stairs: hardware("Stairs", [30, 20, 20]), arch: hardware("Arch", [30, 15, 24]),
  angleProfile: hardware("L Profile", [17, 17, 26]), channelProfile: hardware("U Channel", [23, 15, 26]),
  teeProfile: hardware("T Beam", [20, 17, 26]), iBeam: hardware("I Beam", [20, 23, 26]),
  zProfile: hardware("Z Profile", [20, 20, 26]),
} as const;
export type CatalogShape = keyof typeof catalogShapes;

export function isCatalogShape(value: string): value is CatalogShape {
  return Object.hasOwn(catalogShapes, value);
}

export function validShapeText(value: unknown): value is string {
  return typeof value === "string" && value.length <= 24 && /^[A-Z0-9 -]*[A-Z0-9][A-Z0-9 -]*$/.test(value);
}
