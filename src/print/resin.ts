import type { Vec3 } from "../create/design";
import { defaultHollowDraft, type HollowDraft, type ResinHollowing } from "./resin-hollowing";
import type { EngineStatus } from "./api";

export type ResinVendor = "PrusaResearchSLA" | "AnycubicSLA";
type ResinProfile = {
  printer: string;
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
};

export const resinProfiles = {
  sl1s: {
    printer: "Original Prusa SL1S SPEED", model: "SL1S", vendor: "PrusaResearchSLA",
    process: "0.05 Normal @SL1S", material: "Prusament Resin Tough Prusa Orange @0.05 SL1S",
    resin: "Prusament Resin Tough · Prusa Orange", bounds: [127, 80, 150], offset: [-0.5, -0.5],
    resolution: [1620, 2560], layerMm: 0.05, exposure: 2, initialExposure: 25,
  },
  sl1: {
    printer: "Original Prusa SL1", model: "SL1", vendor: "PrusaResearchSLA",
    process: "0.05 Normal", material: "Prusament Resin Tough Prusa Orange @0.05",
    resin: "Prusament Resin Tough · Prusa Orange", bounds: [118, 66, 150], offset: [-1.48, -1.02],
    resolution: [1440, 2560], layerMm: 0.05, exposure: 6, initialExposure: 35,
  },
  pwmo: {
    printer: "Anycubic Photon Mono", model: "PHOTON MONO", vendor: "AnycubicSLA",
    process: "0.05 Normal @ANYCUBIC MONO", material: "Generic Blue Resin @MONO 0.05",
    resin: "Generic Blue Resin", bounds: [82.62, 130.56, 165], offset: [0, 0],
    resolution: [1620, 2560], layerMm: 0.05, exposure: 2.5, initialExposure: 40,
  },
} satisfies Record<string, ResinProfile>;

export type ResinFormat = keyof typeof resinProfiles;
export const isResinFormat = (value: unknown): value is ResinFormat =>
  typeof value === "string" && Object.hasOwn(resinProfiles, value);

export type ResinPlateSetup = { format: ResinFormat; supports: boolean; hollow: HollowDraft };
export const defaultResinSetup: ResinPlateSetup = { format: "sl1s", supports: true, hollow: defaultHollowDraft };

export type ResinRequest = { id: string; parts: Uint8Array[]; supports: boolean; format: ResinFormat; hollowing?: ResinHollowing };
export type ResinSummary = {
  id: string;
  format: ResinFormat;
  layers: number;
  layerMm: number;
  exposure: number;
  initialExposure: number;
  seconds: number;
  resinMl: number;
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
