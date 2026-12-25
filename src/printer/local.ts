import type { LocalBambuModel } from './bambu-models';
import type { Tray } from "./bambu";
import type { SliceSummary } from "../print/api";

export type LocalPairing = { host: string; accessCode: string };
export type LocalSlot = { tray: Tray; occupied: boolean | null; material: string; color: string };
export type LocalFeed = Tray | "external";
export type LocalStatus = {
  model: LocalBambuModel; extraFeeders: boolean; feederUnit: number | null; state: string; layer: number | null; slots: LocalSlot[];
  active: Tray | "external" | "unloaded" | null;
  job: string;
  primaryRoute?: { ready: boolean; nozzle: number | null; firmware?: string; feederFirmware?: string };
};
export type LocalProgress = { expected: LocalFeed[]; seen: LocalFeed[]; observed: LocalStatus["active"]; state: "waiting" | "matched" | "mismatch"; ended?: "finished" | "stopped" };
export interface LocalPrinterBridge {
  pairLocalPrinter(pairing: LocalPairing): Promise<LocalStatus>;
  disconnectLocalPrinter(): Promise<void>;
  localPrinterStatus(): Promise<{ status: LocalStatus; progress: LocalProgress | null }>;
  localCamera(enabled: boolean): Promise<void>;
  localCameraFrame(): Promise<string | null>;
  startLocalPrint(sliceId: SliceSummary["id"], mapping: LocalFeed[]): Promise<boolean>;
}
