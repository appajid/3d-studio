import type { CommandFinding, LayerPreview, LayerView } from "./preview";
import type { CustomPrinter } from "./custom-printer";
import type { PrintSettings, PrinterId } from "./setup";
import type { FilamentChannel, FilamentImportResult, ImportedFilament } from './filaments';
import type { HandoffRequest, HandoffResult } from "../printer/bambu";

export type EngineStatus = { ready: boolean; message: string; updating?: true; needs?: "engine" | "profiles" };
export type SliceRequest = { id: string; plateTitle?: string; settings: PrintSettings; parts: Uint8Array[]; objectIds?: string[]; packageForBambu?: boolean; objectColors?: FilamentChannel[]; channelPalette?: FilamentChannel[]; materialChannel?: FilamentChannel; prusaTools?: number[]; filamentProfileIds?: (string | null)[] };
export type SliceSummary = {
  id: string; plateTitle?: string; version: string; seconds?: number; grams?: number; filamentMm?: number;
  layers: number; customPrinter?: CustomPrinter; nozzleRoutes?: number[]; printer: PrinterId; printerPreset: string; processPreset: string;
  material: PrintSettings["material"]; materialPreset: string; warnings: string[];
  filamentNames?: string[]; connectedPackage: boolean; partial: boolean; findings: CommandFinding[]; omittedFindings: number; materials: LayerPreview["materials"];
};
export type SliceResponse = SliceSummary | { cancelled: true };
export interface PrintBridge {
  listFilamentProfiles(): Promise<ImportedFilament[]>;
  importFilamentProfiles(): Promise<FilamentImportResult>;
  printEngine(printer?: PrinterId | ""): Promise<EngineStatus>;
  choosePrintEngine(printer?: PrinterId | ""): Promise<EngineStatus>;
  importPrinterProfile(): Promise<CustomPrinter | null>;
  exportPrinterProfile(profile: CustomPrinter): Promise<string | null>;
  choosePrintProfiles(printer?: PrinterId | ""): Promise<EngineStatus>;
  slicePlate(request: SliceRequest): Promise<SliceResponse>;
  discardSlice(id: string): Promise<void>;
  cancelSlice(id: string): Promise<void>;
  previewLayer(id: string, index: number, through?: boolean): Promise<LayerView>;
  exportGcode(id: string, name: string): Promise<string | null>;
  reviewBambuHandoff(request: HandoffRequest): Promise<HandoffResult>;
}
