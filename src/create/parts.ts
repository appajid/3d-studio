import { sketchIssue, type Sketch } from "./sketch";
import type { Vec3 } from "./design";

export const gridPitchMm = 42;
export const gridBinWidthMm = gridPitchMm - 0.5;
export const gridFootHeightMm = 4.75;
export const gridLipHeightMm = 4;

type Field = { label: string; initial: number; min: number; max: number; integer?: boolean; optional?: true; toggle?: true };
const mm = (label: string, initial: number, min = 0.4, max = 200): Field => ({ label, initial, min, max });
const count = (label: string, initial: number, min: number, max: number): Field => ({ label, initial, min, max, integer: true });
const toggle = (label: string): Field => ({ ...count(label, 0, 0, 1), toggle: true, optional: true });
const footprint = { width: mm("Outside width", 60, 12), length: mm("Outside length", 42, 12) };
const enclosure = { ...footprint, wall: mm("Wall thickness", 2, 0.8, 24) };
const thread = {
  diameter: mm("Major diameter", 12, 5, 35), depth: mm("Thread depth", 1, 0.35, 3),
  pitch: mm("Thread pitch", 2, 1.2, 5),
};

const hingeLeaf = {
  span: mm("Hinge length along pin", 40, 15, 120),
  leaf: mm("Leaf extension", 20, 6, 70),
  thickness: mm("Leaf thickness", 2.4, 1.2, 8),
  pin: mm("Pin diameter", 4, 2, 12),
  clearance: mm("Radial pin clearance", 0.25, 0.1, 0.8),
  gap: mm("Gap between knuckles", 0.5, 0.2, 2),
  knuckles: count("Knuckle count", 5, 3, 9),
};

export const partCatalog = {
  enclosure: { name: "Enclosure body", category: "Starter designs", fields: {
    ...enclosure, height: mm("Outside height", 20, 4), floor: mm("Floor thickness", 2, 0.8, 30),
  } },
  lid: { name: "Enclosure lid", category: "Starter designs", fields: {
    ...enclosure, cap: mm("Lid thickness", 2, 0.8, 10), lip: mm("Locating lip depth", 2.5, 0.8, 10),
    clearance: mm("Clearance per side", 0.25, 0.05, 2),
  } },
  bracket: { name: "Mounting bracket", category: "Starter designs", fields: {
    width: mm("Outside width", 64, 12), length: mm("Outside length", 48, 12),
    legX: mm("Vertical leg width", 18, 4), legY: mm("Horizontal leg width", 18, 4),
    hole: mm("Hole diameter", 5, 1, 40), depth: mm("Part thickness", 5, 0.8, 40),
  } },
  bin: { name: "Storage bin", category: "Hardware", fields: {
    width: mm("Outside width", 76, 12), length: mm("Outside length", 64, 12),
    wall: mm("Wall thickness", 2.4, 0.8, 24), floor: mm("Floor thickness", 2.4, 0.8, 30),
    height: mm("Outside height", 32, 4),
  } },
  gear: { name: "Spur gear", category: "Hardware", fields: {
    teeth: count("Teeth", 24, 18, 60), module: mm("Tooth module", 1.5, 0.8, 3),
    bore: mm("Bore diameter", 5, 1, 80), depth: mm("Part thickness", 6, 1, 30),
    clearance: mm("Tooth flank clearance", 0.1, 0.02, 0.4),
  } },
  rack: { name: "Gear rack", category: "Hardware", fields: {
    teeth: count("Teeth", 12, 3, 25), module: mm("Tooth module", 1.5, 0.8, 3),
    backing: mm("Backing height", 5, 1.5, 35), depth: mm("Part thickness", 6, 1, 30),
    clearance: mm("Tooth flank clearance", 0.1, 0.02, 0.4),
  } },
  pulley: { name: "Grooved pulley", category: "Hardware", fields: {
    diameter: mm("Outside diameter", 28, 8, 100), bore: mm("Bore diameter", 5, 1, 70),
    groove: mm("Groove depth", 3, 0.6, 20), depth: mm("Part thickness", 9, 3, 40),
  } },
  standoff: { name: "Standoff", category: "Generators", fields: {
    diameter: mm("Outside diameter", 9, 3, 40), bore: mm("Through-hole diameter", 3.2, 1, 38),
    depth: mm("Length", 14, 2, 80),
  } },
  knob: { name: "Fluted knob", category: "Generators", fields: {
    diameter: mm("Outside diameter", 30, 10, 80), bore: mm("Shaft diameter", 6, 1, 76),
    depth: mm("Height", 14, 3, 50), flutes: count("Flutes", 12, 6, 24),
  } },
  countersink: { name: "Countersunk screw hole", category: "Generators", fields: {
    bore: mm("Through-hole diameter", 3.4, 1, 12), diameter: mm("Head diameter", 6.5, 1.5, 24),
    depth: mm("Total depth", 10, 1.5, 80), recess: mm("Taper depth", 1.6, 0.2, 15),
  } },
  counterbore: { name: "Counterbored screw hole", category: "Generators", fields: {
    bore: mm("Through-hole diameter", 4.3, 1, 12), diameter: mm("Head diameter", 8, 1.5, 24),
    depth: mm("Total depth", 12, 1.5, 80), recess: mm("Recess depth", 3.5, 0.3, 25),
  } },
  honeycomb: { name: "Honeycomb panel", category: "Generators", fields: {
    columns: count("Columns", 5, 1, 10), rows: count("Rows", 4, 1, 10),
    cell: mm("Cell width across flats", 6, 2, 20), web: mm("Web thickness", 1.3, 0.6, 5),
    rim: mm("Border", 2.2, 1, 10), depth: mm("Panel thickness", 3, 0.8, 18),
  } },
  cableClip: { name: "Cable Clip", category: "Generators", fields: {
    bore: mm("Cable diameter", 7, 2, 25), wall: mm("Wall thickness", 2, 0.8, 8),
    opening: count("Opening angle", 64, 25, 120), depth: mm("Clip width", 8, 2, 40),
  } },
  hingeLeafA: { name: "Hinge leaf A", category: "Generators", fields: hingeLeaf },
  hingeLeafB: { name: "Hinge leaf B", category: "Generators", fields: hingeLeaf },
  hingePin: { name: "Hinge pin", category: "Generators", fields: {
    span: hingeLeaf.span, pin: hingeLeaf.pin, headDiameter: mm("Head diameter", 6, 3, 20),
    headHeight: mm("Head thickness", 1.8, 0.8, 6),
  } },
  gridBin: { name: "Grid Bin", category: "Generators", fields: {
    columns: { ...count("Columns (42 mm pitch)", 1, 1, 6), optional: true },
    rows: { ...count("Rows (42 mm pitch)", 1, 1, 6), optional: true },
    units: count("Height (7 mm units)", 3, 2, 15),
    wall: mm("Wall thickness", 1.4, 0.8, 4),
    floor: mm("Floor above foot", 2.25, 0.8, 12),
    stackingLip: toggle("Stacking lip"),
    magnetRecesses: toggle("Magnet recesses (6 × 2 mm)"),
  } },
  gridBase: { name: "Grid Base Plate", category: "Generators", fields: {
    columns: count("Columns (42 mm pitch)", 2, 1, 6),
    rows: count("Rows (42 mm pitch)", 2, 1, 6),
    clearance: mm("Socket clearance per side", 0.15, 0.05, 0.2),
  } },
  wallHook: { name: "Wall Hook", category: "Generators", fields: {
    width: mm("Hook width", 18, 6, 80), height: mm("Mounting plate height", 55, 18, 180),
    reach: mm("Inside opening", 16, 4, 80), thickness: mm("Wall thickness", 4, 2, 12),
    tip: mm("Tip rise", 10, 0, 45), hole: mm("Mounting-hole diameter", 4, 0, 10),
    holes: count("Mounting holes", 2, 1, 3),
  } },
  snapClip: { name: "Snap Clip", category: "Generators", fields: {
    length: mm("Arm length", 18, 5, 80), width: mm("Clip width", 6, 2, 40),
    thickness: mm("Arm thickness", 1.6, 0.8, 6), hook: mm("Latch height", 1.4, 0.4, 6),
    ramp: mm("Lead-in length", 3, 0.8, 24), land: mm("Latch land length", 1.2, 0.4, 12),
    base: mm("Mounting block length", 6, 0, 30), rise: mm("Mounting block rise", 3, 0, 20),
  } },
  bolt: { name: "Threaded bolt", category: "Generators", fields: {
    ...thread, length: mm("Threaded length", 20, 4, 80),
    flats: mm("Head width across flats", 18, 6, 90), headHeight: mm("Head height", 5, 1, 30),
  } },
  nut: { name: "Threaded nut", category: "Generators", fields: {
    ...thread, length: mm("Nut height", 8, 2.4, 35), flats: mm("Width across flats", 18, 8, 90),
    clearance: mm("Radial clearance", 0.25, 0.05, 2),
  } },
  rod: { name: "Threaded rod", category: "Hardware", fields: {
    ...thread, length: mm("Rod length", 18, 4, 80),
  } },
} satisfies Record<string, { name: string; category: string; fields: Record<string, Field> }>;

export type PartKind = keyof typeof partCatalog;
export type Part = { kind: PartKind; values: Record<string, number> };
export const gearAngle = Math.PI / 9;

export function partFields(kind: PartKind): Record<string, Field> {
  return partCatalog[kind].fields;
}

export function defaultPart(kind: PartKind): Part {
  return { kind, values: Object.fromEntries(Object.entries(partFields(kind)).map(([key, field]) => [key, field.initial])) };
}

export function hingeBarrelRadius(values: Part["values"]) {
  return values.pin / 2 + values.clearance + Math.max(1.2, values.thickness * 0.55);
}

export function matchingNut({ diameter, depth, pitch, length, flats }: Part["values"]): Part {
  const nut = defaultPart("nut");
  const clearance = nut.values.clearance;
  return { ...nut, values: { ...nut.values, diameter, depth, pitch,
    length: Math.max(2 * pitch, Math.min(nut.values.length, length)),
    flats: Math.max(partCatalog.nut.fields.flats.min, flats, diameter + 2 * clearance + 2),
  } };
}

export function bracketSketch({ values: p }: Part): Sketch {
  return { outline: { kind: "bracket", width: p.width, length: p.length, legX: p.legX, legY: p.legY },
    cutouts: [
      { kind: "circle", center: [p.legX / 2, (p.length + p.legY) / 2], diameter: p.hole },
      { kind: "circle", center: [(p.width + p.legX) / 2, p.legY / 2], diameter: p.hole },
    ], depth: p.depth };
}

export function partIssue({ kind, values: p }: Part): string | undefined {
  if (kind === "enclosure" || kind === "bin" || kind === "lid") {
    const inset = p.wall + (kind === "lid" ? p.clearance : 0);
    const smallestInterior = kind === "enclosure" ? 2.25 : 2;
    if (Math.min(p.width, p.length) < 2 * inset + smallestInterior) return "Increase the space inside the walls or lid lip.";
    if (kind !== "lid" && p.height - p.floor < 1) return "Leave at least 1 mm above the floor.";
  }
  if (kind === "bracket") return sketchIssue(bracketSketch({ kind, values: p }));
  if ((kind === "gear" || kind === "rack") && p.clearance > 0.15 * p.module) return "Reduce the tooth flank clearance for this module.";
  if (kind === "gear" && p.bore + 2 > (p.teeth - 2.5) * p.module) return "Leave at least 1 mm between the bore and the tooth roots.";
  if (kind === "pulley" && p.bore + 2 * p.groove + 2 > p.diameter) return "Leave at least 1 mm of material under the groove.";
  if ((kind === "standoff" || kind === "knob") && p.bore + 2 > p.diameter * (kind === "knob" ? 0.84 : 1)) {
    return "Leave at least 1 mm of wall around the bore.";
  }
  if ((kind === "countersink" || kind === "counterbore") &&
    (p.diameter <= p.bore || p.recess >= p.depth)) return "Use a wider head and a recess shallower than the through-hole.";
  if (kind === "hingeLeafA" || kind === "hingeLeafB") {
    if (p.knuckles % 2 === 0) return "Choose an odd knuckle count: 3, 5, 7, or 9.";
    if ((p.span - (p.knuckles - 1) * p.gap) / p.knuckles < 1.5) {
      return "Leave at least 1.5 mm of length for each knuckle.";
    }
  }
  if (kind === "hingePin" && p.headDiameter < p.pin + 1) return "Make the head at least 1 mm wider than the pin.";
  if (kind === "gridBin" && p.units * 7 - gridFootHeightMm - p.floor < 1) {
    return "Leave at least 1 mm of storage depth above the floor.";
  }
  if (kind === "wallHook") {
    const plate = p.height - p.thickness - p.reach / 2;
    if (plate < 1) return "Increase the plate height or reduce the opening and wall thickness.";
    if (p.hole > 0 && (p.width < p.hole + 2 || plate < p.holes * p.hole + p.holes + 1)) {
      return "Leave 1 mm of material between the mounting holes and around the plate edges.";
    }
  }
  if (kind === "snapClip" && p.ramp + p.land > p.length - 1) {
    return "Leave at least 1 mm of arm ahead of the mounting block.";
  }
  if ((kind === "rod" || kind === "bolt" || kind === "nut") &&
    (p.diameter - 2 * p.depth < 2 || p.depth > p.pitch * 0.7 || p.length < 2 * p.pitch || p.length > 24 * p.pitch)) {
    return "Use 2 to 24 turns, a 2 mm minimum core, and a thread depth up to 70% of the pitch.";
  }
  if (kind === "bolt" && p.flats < p.diameter + 1) return "Make the bolt head at least 1 mm wider than the thread.";
  if (kind === "nut" && p.flats < p.diameter + 2 * p.clearance + 2) {
    return "Leave at least 1 mm of wall outside the threaded bore.";
  }
}

export function isPart(value: unknown): value is Part {
  if (!value || typeof value !== "object") return false;
  const { kind, values } = value as Part;
  if (typeof kind !== "string" || !Object.hasOwn(partCatalog, kind) || !values || typeof values !== "object") return false;
  const fields = partFields(kind);
  return Object.keys(values).every(key => Object.hasOwn(fields, key)) && Object.entries(fields).every(([key, field]) => {
    if (!Object.hasOwn(values, key)) return field.optional === true;
    const v = values[key];
    return Number.isFinite(v) && v >= field.min && v <= field.max && (!field.integer || Number.isInteger(v));
  }) && !partIssue({ kind, values });
}

export function partDimensions({ kind, values: p }: Part): Vec3 {
  if (kind === "enclosure" || kind === "bin") return [p.width, p.length, p.height];
  if (kind === "lid") return [p.width, p.length, p.cap + p.lip];
  if (kind === "bracket") return [p.width, p.length, p.depth];
  if (kind === "rack") return [p.teeth * Math.PI * p.module, p.backing + 2.25 * p.module, p.depth];
  if (kind === "hingeLeafA" || kind === "hingeLeafB") {
    const radius = hingeBarrelRadius(p);
    return [2 * radius + p.thickness / 2 + p.leaf, 2 * radius, p.span];
  }
  if (kind === "hingePin") return [p.headDiameter, p.headDiameter, p.span + p.headHeight];
  if (kind === "gridBin") return [
    gridBinWidthMm + ((p.columns ?? 1) - 1) * gridPitchMm,
    gridBinWidthMm + ((p.rows ?? 1) - 1) * gridPitchMm,
    p.units * 7 + (p.stackingLip ? gridLipHeightMm : 0),
  ];
  if (kind === "gridBase") return [p.columns * gridPitchMm, p.rows * gridPitchMm, gridFootHeightMm];
  if (kind === "wallHook") {
    return [p.width, Math.max(p.height, p.thickness + p.reach / 2 + p.tip), p.reach + 2 * p.thickness];
  }
  if (kind === "snapClip") return [p.base + p.length, p.width, p.thickness + Math.max(p.hook, p.base ? p.rise : 0)];
  if (kind === "rod") return [p.diameter, p.diameter, p.length];
  if (kind === "bolt" || kind === "nut") {
    return [p.flats, p.flats / Math.cos(Math.PI / 6), p.length + (kind === "bolt" ? p.headHeight : 0)];
  }
  if (kind === "gear") {
    const outline = gearOutline(p);
    const x = outline.map(point => point[0]), y = outline.map(point => point[1]);
    return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y), p.depth];
  }
  if (kind === "honeycomb") {
    const pitch = p.cell + p.web;
    return [(p.columns - 1) * pitch + (p.rows > 1 ? pitch / 2 : 0) + p.cell + 2 * p.rim,
      (p.rows - 1) * pitch * Math.sqrt(3) / 2 + 2 * p.cell / Math.sqrt(3) + 2 * p.rim, p.depth];
  }
  if (kind === "cableClip") {
    const outer = p.bore + 2 * p.wall;
    return [outer, outer / 2 * (1 + Math.cos(p.opening * Math.PI / 360)), p.depth];
  }
  return [p.diameter, p.diameter, p.depth];
}

export function gearOutline(p: Part["values"]): [number, number][] {
  const pitch = p.teeth * p.module / 2;
  const base = pitch * Math.cos(gearAngle);
  const root = pitch - 1.25 * p.module;
  const tip = pitch + p.module;
  const involute = (radius: number) => {
    const angle = Math.acos(Math.min(1, base / radius));
    return Math.tan(angle) - angle;
  };
  const halfAngle = (radius: number) => Math.PI / (2 * p.teeth) - p.clearance / pitch + involute(pitch) - involute(radius);
  const start = Math.max(base, root);
  const flank = Array.from({ length: 7 }, (_, index) => start + (tip - start) * index / 6);
  if (root < start) flank.unshift(root);
  const halfPitch = Math.PI / p.teeth;
  return Array.from({ length: p.teeth }, (_, tooth) => {
    const mid = 2 * tooth * halfPitch;
    const at = (radius: number, offset: number): [number, number] =>
      [radius * Math.cos(mid + offset), radius * Math.sin(mid + offset)];
    return [at(root, -halfPitch), ...flank.map(radius => at(radius, -halfAngle(radius))),
      at(tip, 0), ...[...flank].reverse().map(radius => at(radius, halfAngle(radius)))];
  }).flat();
}
