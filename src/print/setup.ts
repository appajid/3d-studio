import { isPrusaModel, prusaRoutes, validatePrusaAssignments, type PrusaAssignments } from "./prusa-routes";
import { validateSurfacePaint, type SurfacePaint } from "./surface-paint";
import { validateMaterialTuning, validatePurgeControls, type MaterialTuningByType, type PurgeControls } from "./material-controls";
import { validateObjectTuning, type ObjectTuningById } from "./object-tuning";
import { coreOverrides, validateCoreControls, type CoreControls } from "./core-controls";
import { customBed, customMaterialNames, customProcessName, defaultCustomPrinter, validateCustomPrinter, type CustomPrinter } from "./custom-printer";
import crossBrandCatalog from "./cross-brand-catalog.json";
import type { Vec3 } from "../create/design";

export const orcaVersion = "2.5.3";
const bambuSpeeds = { quiet: [55, 80, 95], normal: [85, 135, 155], fast: [120, 175, 200] };
const crossBrandSpeeds = { quiet: [30, 45, 50], normal: [45, 65, 75], fast: [65, 85, 95] };
const texturedPei = "Textured PEI Plate";
export const printers = {
  p1s: {
    label: "Bambu Lab P1S", name: "Bambu Lab P1S 0.4 nozzle", process: "0.20mm Standard @BBL X1C",
    bounds: [256, 256, 250] as Vec3, offset: [0, 2] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL X1C", petg: "Bambu PETG HF @BBL X1C" },
    speeds: bambuSpeeds,
  },
  p1p: {
    label: "Bambu Lab P1P", name: "Bambu Lab P1P 0.4 nozzle", process: "0.20mm Standard @BBL P1P",
    bounds: [256, 256, 250] as Vec3, offset: [0, 2] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL P1P", petg: "Generic PETG HF @BBL P1P" }, speeds: bambuSpeeds,
  },
  a1: {
    label: "Bambu Lab A1", name: "Bambu Lab A1 0.4 nozzle", process: "0.20mm Standard @BBL A1",
    bounds: [256, 256, 256] as Vec3, offset: [0, 0] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL A1", petg: "Bambu PETG HF @BBL A1" }, speeds: bambuSpeeds,
  },
  a1mini: {
    label: "Bambu Lab A1 mini", name: "Bambu Lab A1 mini 0.4 nozzle", process: "0.20mm Standard @BBL A1M",
    bounds: [180, 180, 180] as Vec3, offset: [0, 0] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL A1M", petg: "Bambu PETG HF @BBL A1M" }, speeds: bambuSpeeds,
  },
  x1c: {
    label: "Bambu Lab X1 Carbon", name: "Bambu Lab X1 Carbon 0.4 nozzle", process: "0.20mm Standard @BBL X1C",
    bounds: [256, 256, 250] as Vec3, offset: [0, 2] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL X1C", petg: "Bambu PETG HF @BBL X1C" }, speeds: bambuSpeeds,
  },
  a2l: {
    label: "Bambu Lab A2L", name: "Bambu Lab A2L 0.4 nozzle", process: "0.20mm Standard @BBL A2L",
    bounds: [330, 320, 325] as Vec3, offset: [0, 0] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL A2L 0.4 nozzle", petg: "Bambu PETG HF @BBL A2L" }, speeds: bambuSpeeds,
  },
  x1: {
    label: "Bambu Lab X1", name: "Bambu Lab X1 0.4 nozzle", process: "0.20mm Standard @BBL X1C",
    bounds: [256, 256, 250] as Vec3, offset: [0, 2] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL X1", petg: "Bambu PETG HF @BBL X1C" }, speeds: bambuSpeeds,
  },
  x1e: {
    label: "Bambu Lab X1E", name: "Bambu Lab X1E 0.4 nozzle", process: "0.20mm Standard @BBL X1C",
    bounds: [256, 256, 250] as Vec3, offset: [0, 2] as const, bed: texturedPei,
    materials: { pla: "Bambu PLA Basic @BBL X1C", petg: "Bambu PETG HF @BBL X1C" }, speeds: bambuSpeeds,
  },
  p2s: {
    label: "Bambu Lab P2S", name: "Bambu Lab P2S 0.4 nozzle", process: "0.20mm Standard @BBL P2S",
    bounds: [256, 256, 256] as Vec3, offset: [0, 0] as const, bed: texturedPei, singleMaterialPrimary: true,
    materials: { pla: "Bambu PLA Basic @BBL P2S", petg: "Bambu PETG HF @BBL P2S 0.4 nozzle" }, speeds: bambuSpeeds,
  },
  x2d: {
    label: "Bambu Lab X2D", name: "Bambu Lab X2D 0.4 nozzle", process: "0.20mm Standard @BBL X2D",
    bounds: [256, 256, 261] as Vec3, offset: [0, 0] as const, bed: texturedPei, singleMaterialPrimary: true,
    machineBounds: [256, 256, 261] as Vec3,
    materials: { pla: "Bambu PLA Basic @BBL X2D 0.4 nozzle", petg: "Bambu PETG HF @BBL X2D 0.4 nozzle" }, speeds: bambuSpeeds,
  },
  h2d: {
    label: "Bambu Lab H2D", name: "Bambu Lab H2D 0.4 nozzle", process: "0.20mm Standard @BBL H2D",
    bounds: [325, 320, 320] as Vec3, offset: [0, 0] as const, bed: texturedPei, singleMaterialPrimary: true,
    machineBounds: [350, 320, 325] as Vec3,
    materials: { pla: "Bambu PLA Basic @BBL H2D", petg: "Bambu PETG HF @BBL H2D 0.4 nozzle" }, speeds: bambuSpeeds,
  },
  h2dpro: {
    label: "Bambu Lab H2D Pro", name: "Bambu Lab H2D Pro 0.4 nozzle", process: "0.20mm Standard @BBL H2DP",
    bounds: [325, 320, 320] as Vec3, offset: [0, 0] as const, bed: texturedPei, singleMaterialPrimary: true,
    machineBounds: [350, 320, 325] as Vec3,
    materials: { pla: "Bambu PLA Basic @BBL H2DP", petg: "Bambu PETG HF @BBL H2DP 0.4 nozzle" }, speeds: bambuSpeeds,
  },
  h2s: {
    label: "Bambu Lab H2S", name: "Bambu Lab H2S 0.4 nozzle", process: "0.20mm Standard @BBL H2S",
    bounds: [340, 320, 340] as Vec3, offset: [0, 0] as const, bed: texturedPei, singleMaterialPrimary: true,
    materials: { pla: "Bambu PLA Basic @BBL H2S", petg: "Bambu PETG HF @BBL H2S" }, speeds: bambuSpeeds,
  },
  h2c: {
    label: "Bambu Lab H2C", name: "Bambu Lab H2C 0.4 nozzle", process: "0.20mm Standard @BBL H2C",
    bounds: [325, 320, 320] as Vec3, offset: [0, 0] as const, bed: texturedPei, singleMaterialPrimary: true,
    machineBounds: [330, 320, 325] as Vec3,
    materials: { pla: "Bambu PLA Basic @BBL H2C", petg: "Bambu PETG HF @BBL H2C" }, speeds: bambuSpeeds,
  },
  p3c: {
    label: "Bambu Lab P3C", name: "Bambu Lab P3C 0.4 nozzle", process: "0.20mm Standard @BBL P3C",
    bounds: [256, 256, 260] as Vec3, offset: [0, 0] as const, bed: texturedPei, speeds: bambuSpeeds,
    materials: { pla: "Bambu PLA Basic @BBL P3C", petg: "Bambu PETG HF @BBL P3C" },
    secondaryPla: "Bambu PLA Matte @BBL P3C",
  },
  h3c: {
    label: "Bambu Lab H3C", name: "Bambu Lab H3C 0.4 nozzle", process: "0.20mm Standard @BBL H3C",
    bounds: [330, 320, 325] as Vec3, offset: [0, 0] as const, bed: texturedPei, speeds: bambuSpeeds,
    materials: { pla: "Bambu PLA Basic @BBL H3C", petg: "Bambu PETG HF @BBL H3C" },
    secondaryPla: "Bambu PLA Matte @BBL H3C",
  },
  mk4s: { ...crossBrandCatalog.mk4s, bounds: crossBrandCatalog.mk4s.bounds as Vec3, offset: [0, 0] as const, speeds: crossBrandSpeeds },
  ender3v3se: { ...crossBrandCatalog.ender3v3se, bounds: crossBrandCatalog.ender3v3se.bounds as Vec3, offset: [0, 0] as const, speeds: crossBrandSpeeds },
  kobra3: { ...crossBrandCatalog.kobra3, bounds: crossBrandCatalog.kobra3.bounds as Vec3, offset: [0, 0] as const, speeds: crossBrandSpeeds },
  neptune4pro: { ...crossBrandCatalog.neptune4pro, bounds: crossBrandCatalog.neptune4pro.bounds as Vec3, offset: [0, 0] as const, speeds: crossBrandSpeeds },
  voron24: { ...crossBrandCatalog.voron24, bounds: crossBrandCatalog.voron24.bounds as Vec3, offset: [0, 0] as const, speeds: crossBrandSpeeds },
  custom: {
    label: defaultCustomPrinter.name, name: defaultCustomPrinter.name, process: customProcessName,
    ...customBed(defaultCustomPrinter), bed: texturedPei, materials: customMaterialNames,
    firmware: defaultCustomPrinter.firmware, speeds: { quiet: [25, 35, 40], normal: [35, 45, 50], fast: [45, 55, 60] },
  },
  mk4smmu3: { ...prusaRoutes.mk4smmu3, offset: [0, 0] as const, bed: null, speeds: crossBrandSpeeds },
  xl2: { ...prusaRoutes.xl2, offset: [0, 0] as const, bed: null, speeds: crossBrandSpeeds },
  mk3s: {
    label: "Prusa i3 MK3S", name: "Prusa MK3S 0.4 nozzle", process: "0.20mm Speed @MK3S 0.4",
    bounds: [250, 210, 210] as Vec3, offset: [0, 0] as const, bed: null,
    materials: { pla: "Prusament PLA @MK3S", petg: "Prusament PETG @MK3S" },
    speeds: { quiet: [28, 40, 53], normal: [42, 58, 80], fast: [55, 72, 100] },
  },
};
export const isCrossBrandPrinter = (id: unknown) => typeof id === "string" && Object.hasOwn(crossBrandCatalog, id);
export type PrinterId = keyof typeof printers;
export type BambuOfflineModel = "p3c" | "h3c";
export function isBambuOfflineModel(value: unknown): value is BambuOfflineModel {
  return value === "p3c" || value === "h3c";
}
export const materials = { pla: "PLA", petg: "PETG" };
export const details = { draft: 0.28, standard: 0.20, fine: 0.16, "ultra-fine": 0.12 };
export const finishes = { standard: 1, smooth: 0.8, "extra-smooth": 0.6 };
const strengthValues = { light: [2, 10, 7], balanced: [3, 18, 12], strong: [4, 28, 20], "extra-strength": [6, 38, 30] };
export const overrideSpecs = {
  layer_height: { label: "Layer height", unit: "mm", min: 0.10, max: 0.28, step: 0.01, whole: false },
  wall_loops: { label: "Wall count", unit: "walls", min: 2, max: 6, step: 1, whole: true },
  sparse_infill_density: { label: "Infill", unit: "%", min: 5, max: 50, step: 1, whole: true },
  outer_wall_speed: { label: "Outer wall speed", unit: "mm/s", min: 20, max: 120, step: 1, whole: true },
};
export type OverrideKey = keyof typeof overrideSpecs;
export type PrintSettings = {
  version: 2; printer: PrinterId | ""; material: keyof typeof materials;
  detail: keyof typeof details; finish: keyof typeof finishes; strength: keyof typeof strengthValues;
  speed: "quiet" | "normal" | "fast";
  materialUse: "balanced" | "economical"; supports: "automatic" | "only-where-needed" | "off";
  overrides: Partial<Record<OverrideKey, number>>; customPrinter?: CustomPrinter; core?: CoreControls; objectTuning?: ObjectTuningById;
  materialTuning?: MaterialTuningByType; purge?: PurgeControls; surfacePaint?: SurfacePaint; prusaAssignments?: PrusaAssignments; secondPrintTool?: "petg";
};
export const defaultPrintSettings: PrintSettings = {
  version: 2, printer: "", material: "pla", detail: "standard", finish: "standard", strength: "balanced",
  speed: "normal", materialUse: "balanced", supports: "automatic", overrides: {},
};

function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
export function validatePrintSettings(input: unknown): asserts input is PrintSettings {
  if (!record(input) || input.version !== 2 || (input.printer !== "" &&
      (typeof input.printer !== "string" || !Object.hasOwn(printers, input.printer))) ||
      typeof input.material !== "string" || !Object.hasOwn(materials, input.material) ||
      typeof input.detail !== "string" || !Object.hasOwn(details, input.detail) ||
      typeof input.finish !== "string" || !Object.hasOwn(finishes, input.finish) ||
      typeof input.strength !== "string" || !Object.hasOwn(strengthValues, input.strength) ||
      !["quiet", "normal", "fast"].includes(input.speed as string) ||
      !["balanced", "economical"].includes(input.materialUse as string) ||
      !["automatic", "only-where-needed", "off"].includes(input.supports as string) || !record(input.overrides)) {
    throw new Error("Choose valid print settings.");
  }
  if (input.customPrinter !== undefined || input.printer === "custom") validateCustomPrinter(input.customPrinter);
  if (input.core !== undefined) validateCoreControls(input.core);
  if (input.objectTuning !== undefined) validateObjectTuning(input.objectTuning);
  if (input.materialTuning !== undefined) validateMaterialTuning(input.materialTuning);
  if (input.surfacePaint !== undefined) validateSurfacePaint(input.surfacePaint);
  if (input.purge !== undefined) validatePurgeControls(input.purge);
  if (input.prusaAssignments !== undefined) validatePrusaAssignments(input.prusaAssignments);
  if (input.secondPrintTool !== undefined && input.secondPrintTool !== "petg") throw new Error("Choose a supported PrintTool material.");
  const keys = new Set([...Object.keys(defaultPrintSettings), "customPrinter", "core", "objectTuning", "materialTuning", "purge", "surfacePaint", "secondPrintTool", "prusaAssignments"]);
  if (Object.keys(input).some(key => !keys.has(key))) throw new Error("Unknown print setting.");
  for (const [key, value] of Object.entries(input.overrides)) {
    if (!Object.hasOwn(overrideSpecs, key)) throw new Error("Unknown custom print setting.");
    const rule = overrideSpecs[key as OverrideKey];
    if (typeof value !== "number" || !Number.isFinite(value) ||
        value < rule.min || value > rule.max || (rule.whole && !Number.isInteger(value))) {
      throw new Error(`Choose a valid value for ${rule.label.toLowerCase()}.`);
    }
  }
}

export function migratePrintSettings(input: unknown): PrintSettings {
  if (!record(input) || input.version !== 1 || Object.hasOwn(input, "finish") ||
      input.detail === "ultra-fine" || input.strength === "extra-strength" || input.supports === "only-where-needed") {
    throw new Error("Choose valid legacy print settings.");
  }
  const migrated = { ...input, version: 2, finish: "standard" };
  validatePrintSettings(migrated);
  return migrated;
}

export function printPrinterFor(settings: PrintSettings) {
  if (settings.printer === "custom" && settings.customPrinter) {
    const profile = settings.customPrinter;
    return { ...printers.custom, ...customBed(profile), name: profile.name, label: profile.name, firmware: profile.firmware };
  }
  return settings.printer ? printers[settings.printer] : undefined;
}

export function resolveSettings(setup: PrintSettings) {
  validatePrintSettings(setup);
  if (!setup.printer) throw new Error("Select a printer before slicing.");
  if ((isBambuOfflineModel(setup.printer) || isPrusaModel(setup.printer)) && Object.keys(setup.core ?? {}).length) {
    throw new Error("Set advanced slicing controls to Profile default for this printer. These controls require OrcaSlicer.");
  }
  if (setup.printer !== "p1s" && (setup.core?.adaptive || Object.keys(setup.objectTuning ?? {}).length)) {
    throw new Error("Adaptive layers and object overrides are qualified for the P1S.");
  }
  const printer = printers[setup.printer];
  const limit = setup.printer === "custom" ? setup.customPrinter!.xySpeed : Infinity;
  const [outer, inner, fill] = printer.speeds[setup.speed].map(speed => Math.min(limit, speed));
  const [wall, dense, light] = strengthValues[setup.strength];
  const finishFactor = finishes[setup.finish];
  const selected = {
    layer_height: details[setup.detail], wall_loops: wall,
    sparse_infill_density: setup.materialUse === "economical" ? light : dense,
    outer_wall_speed: Math.max(20, Math.round(outer * finishFactor)), ...setup.overrides,
  };
  if (setup.printer === "custom" && selected.outer_wall_speed > limit) {
    throw new Error(`Set the outside wall speed to ${limit} mm/s or less for this printer.`);
  }
  if (setup.core?.bridgeSpeed !== undefined && setup.core.bridgeSpeed > limit) {
    throw new Error(`Set the bridge speed to ${limit} mm/s or less for this printer.`);
  }
  if (setup.printer === "mk3s" && selected.outer_wall_speed > 65) {
    throw new Error("Set the MK3S outer wall speed to 65 mm/s or less.");
  }
  return {
    ...selected, inner_wall_speed: inner, sparse_infill_speed: fill,
    ...(setup.finish !== "standard" ? { top_surface_speed: Math.max(20, Math.round(outer * finishFactor)) } : {}),
    ...(setup.supports === "only-where-needed" ? { support_threshold_angle: 20 } : {}),
    enable_support: setup.supports !== "off", enable_arc_fitting: false,
  };
}

export function processOverrides(setup: PrintSettings) {
  const values = resolveSettings(setup);
  const printer = printers[setup.printer as PrinterId];
  return {
    layer_height: String(values.layer_height), wall_loops: String(values.wall_loops),
    sparse_infill_density: `${values.sparse_infill_density}%`,
    outer_wall_speed: [String(values.outer_wall_speed)], inner_wall_speed: [String(values.inner_wall_speed)],
    sparse_infill_speed: [String(values.sparse_infill_speed)],
    ...(values.top_surface_speed !== undefined ? { top_surface_speed: [String(values.top_surface_speed)] } : {}),
    ...(values.support_threshold_angle !== undefined ? { support_threshold_angle: String(values.support_threshold_angle) } : {}),
    enable_support: values.enable_support ? "1" : "0", enable_arc_fitting: "disabled",
    ...(printer.bed ? { curr_bed_type: printer.bed } : {}),
    ...coreOverrides(setup.core),
  };
}
