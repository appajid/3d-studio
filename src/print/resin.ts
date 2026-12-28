import type { Vec3 } from "../create/design";
import { defaultHollowDraft, type HollowDraft, type ResinHollowing } from "./resin-hollowing";
import type { EngineStatus } from "./api";

export type ResinVendor = "PrusaResearchSLA" | "AnycubicSLA";
/** How a printer's job is made: PrusaSlicer's own archive, its Anycubic writer, or its archive rewritten as ELEGOO .goo. */
export type ResinWriter = "sl1" | "photon" | "goo";
/** Platform moves for .goo printers, in mm and mm per minute. The slow part of each move is the one next to the film. */
export type GooMotion = { restSec: number; slowMm: number; slowSpeed: number; fastMm: number; fastSpeed: number };
type ResinProfile = {
  maker: "Prusa" | "Anycubic" | "ELEGOO";
  printer: string;
  /** The PrusaSlicer printer profile to start from, when it is not the printer itself. */
  preset?: string;
  model: string;
  vendor: ResinVendor;
  process: string;
  material: string;
  resin: string;
  bounds: Vec3;
  offset: [number, number];
  resolution: [number, number];
  layerMm: number;
  exposure: number;
  initialExposure: number;
  writer: ResinWriter;
  extension: string;
  goo?: { mirror: [boolean, boolean]; motion: GooMotion };
};

const anycubic = { maker: "Anycubic", vendor: "AnycubicSLA", material: "Generic Blue Resin @MONO 0.05",
  resin: "Generic Blue Resin", layerMm: 0.05, exposure: 2.5, initialExposure: 40, writer: "photon" } as const;

// PrusaSlicer has no ELEGOO profiles. Its Photon Mono X print and support settings are the starting point, and the
// screen, exposure and platform moves are replaced. Screens and mirroring: the Open Resin Alliance ELEGOO plugin (MIT).
// Exposure and moves: ELEGOO's published Standard Resin settings at 0.05 mm, as collected by the SoulCrafted Slicer.
const elegoo = { maker: "ELEGOO", vendor: "AnycubicSLA", preset: "Anycubic Photon Mono X", model: "PHOTON MONO X", process: "0.05 Normal @ANYCUBIC MONO X",
  material: "Generic Blue Resin @MONO 0.05", resin: "ELEGOO Standard Resin", offset: [0, 0] as [number, number],
  layerMm: 0.05, exposure: 2.5, initialExposure: 30, writer: "goo", extension: "goo" } as const;
const marsMotion = { slowMm: 2, slowSpeed: 75, fastMm: 3, fastSpeed: 230 };

export const resinProfiles = {
  sl1s: {
    maker: "Prusa", printer: "Original Prusa SL1S SPEED", model: "SL1S", vendor: "PrusaResearchSLA",
    process: "0.05 Normal @SL1S", material: "Prusament Resin Tough Prusa Orange @0.05 SL1S",
    resin: "Prusament Resin Tough · Prusa Orange", bounds: [127, 80, 150], offset: [-0.5, -0.5],
    resolution: [1620, 2560], layerMm: 0.05, exposure: 2, initialExposure: 25, writer: "sl1", extension: "sl1s",
  },
  sl1: {
    maker: "Prusa", printer: "Original Prusa SL1", model: "SL1", vendor: "PrusaResearchSLA",
    process: "0.05 Normal", material: "Prusament Resin Tough Prusa Orange @0.05",
    resin: "Prusament Resin Tough · Prusa Orange", bounds: [118, 66, 150], offset: [-1.48, -1.02],
    resolution: [1440, 2560], layerMm: 0.05, exposure: 6, initialExposure: 35, writer: "sl1", extension: "sl1",
  },
  pwmo: {
    ...anycubic, printer: "Anycubic Photon Mono", model: "PHOTON MONO", process: "0.05 Normal @ANYCUBIC MONO",
    bounds: [82.62, 130.56, 165], offset: [0, 0], resolution: [1620, 2560], extension: "pwmo",
  },
  pwms: {
    ...anycubic, printer: "Anycubic Photon Mono SE", model: "PHOTON MONO SE", process: "0.05 Normal @ANYCUBIC MONO SE",
    bounds: [82.62, 130.56, 160], offset: [0, 0], resolution: [1620, 2560], extension: "pwms",
  },
  pwmx: {
    ...anycubic, printer: "Anycubic Photon Mono X", model: "PHOTON MONO X", process: "0.05 Normal @ANYCUBIC MONO X",
    bounds: [192, 120, 245], offset: [-1.48, -1.02], resolution: [3840, 2400], extension: "pwmx",
  },
  mars4: {
    ...elegoo, printer: "ELEGOO Mars 4", bounds: [153.36, 77.76, 175], resolution: [8520, 4320],
    goo: { mirror: [false, true], motion: { ...marsMotion, restSec: 0.5 } },
  },
  mars4dlp: {
    ...elegoo, printer: "ELEGOO Mars 4 DLP", bounds: [132.8, 74.7, 150], resolution: [2560, 1440],
    goo: { mirror: [true, false], motion: { ...marsMotion, restSec: 1 } },
  },
  mars4max: {
    ...elegoo, printer: "ELEGOO Mars 4 Max", bounds: [195.84, 122.4, 150], resolution: [5760, 3600],
    goo: { mirror: [true, false], motion: { restSec: 1, slowMm: 3, slowSpeed: 75, fastMm: 4, fastSpeed: 230 } },
  },
  mars5: {
    ...elegoo, printer: "ELEGOO Mars 5", bounds: [143.43, 89.6, 150], resolution: [4098, 2560], initialExposure: 32,
    goo: { mirror: [false, true], motion: { ...marsMotion, restSec: 0.5 } },
  },
  saturn4: {
    ...elegoo, printer: "ELEGOO Saturn 4", bounds: [218.88, 122.88, 220], resolution: [11520, 5120],
    goo: { mirror: [false, true], motion: { restSec: 0.5, slowMm: 3, slowSpeed: 65, fastMm: 4, fastSpeed: 180 } },
  },
} satisfies Record<string, ResinProfile>;

export type ResinFormat = keyof typeof resinProfiles;
export const resinProfile = (format: ResinFormat): ResinProfile => resinProfiles[format];
export const isResinFormat = (value: unknown): value is ResinFormat =>
  typeof value === "string" && Object.hasOwn(resinProfiles, value);

/** Seconds of light for each normal layer and for the first layers. Every resin needs its own. */
export type ResinExposure = { layer: number; initial: number };
// The range PrusaSlicer accepts on every printer here.
export const exposureRange = { layer: { min: 1, max: 120 }, initial: { min: 1, max: 300 } };
export const factoryExposure = (format: ResinFormat): ResinExposure =>
  ({ layer: resinProfiles[format].exposure, initial: resinProfiles[format].initialExposure });
export function isResinExposure(value: unknown): value is ResinExposure {
  if (!value || typeof value !== "object" || Object.keys(value).some(key => key !== "layer" && key !== "initial")) return false;
  const { layer, initial } = value as ResinExposure;
  return ([[layer, exposureRange.layer], [initial, exposureRange.initial]] as const).every(([seconds, { min, max }]) =>
    typeof seconds === "number" && Number.isFinite(seconds) && seconds >= min && seconds <= max &&
    Math.abs(seconds * 100 - Math.round(seconds * 100)) < 1e-6);
}

export type ResinPlateSetup = { format: ResinFormat; supports: boolean; hollow: HollowDraft; exposure?: ResinExposure };
export const defaultResinSetup: ResinPlateSetup = { format: "sl1s", supports: true, hollow: defaultHollowDraft };

export type ResinRequest = { id: string; parts: Uint8Array[]; supports: boolean; format: ResinFormat; hollowing?: ResinHollowing; exposure?: ResinExposure };
/** A part of a layer with nothing under it. x and y are its middle, as a share of the layer picture. */
export type LooseSpot = { layer: number; x: number; y: number; areaMm2: number };
export type ResinSummary = {
  id: string;
  format: ResinFormat;
  layers: number;
  layerMm: number;
  exposure: number;
  initialExposure: number;
  seconds: number;
  resinMl: number;
  looseSpots: { total: number; first: LooseSpot[] };
};

export interface ResinBridge {
  resinEngine(format: ResinFormat): Promise<EngineStatus>;
  chooseResinEngine(format: ResinFormat): Promise<EngineStatus>;
  sliceResin(request: ResinRequest): Promise<ResinSummary | { cancelled: true }>;
  cancelResin(id: string): Promise<void>;
  discardResin(id: string): Promise<void>;
  resinLayer(id: string, index: number): Promise<string>;
  exportResin(id: string, name: string): Promise<string | null>;
}
