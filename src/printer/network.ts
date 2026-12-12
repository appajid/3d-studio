import type { PrintSettings, PrinterId } from "../print/setup";
import type { SliceSummary } from "../print/api";
import type { CustomPrinter } from "../print/custom-printer";

export const networkNames = { moonraker: "Moonraker", octoprint: "OctoPrint" } as const;
export type NetworkProtocol = keyof typeof networkNames;
export type NetworkPairing = { protocol: NetworkProtocol; address: string; apiKey: string; snapshot?: string; settings: PrintSettings };
export type NetworkState = "idle" | "printing" | "paused" | "complete" | "failed" | "unavailable";
export type NetworkStatus = {
  protocol: NetworkProtocol; address: string; device: string; version: string;
  printer: PrinterId; customPrinter?: CustomPrinter; state: NetworkState; filename?: string;
  nozzle?: number; bed?: number; progress?: number; elapsed?: number; remaining?: number; filamentMm?: number;
  camera: boolean; tracked?: { filename: string; state: "waiting" | "printing" | "paused" | "complete" | "failed" | "unconfirmed" };
};

export function networkProfileSupported(protocol: NetworkProtocol, profile: Pick<PrintSettings, "printer" | "customPrinter">) {
  if (profile.printer === "custom") {
    return profile.customPrinter?.shape === "rectangle" && profile.customPrinter.origin === "front-left" &&
      profile.customPrinter.firmware === (protocol === "moonraker" ? "klipper" : "marlin2");
  }
  return protocol === "moonraker" ? profile.printer === "voron24" :
    profile.printer === "mk3s" || profile.printer === "mk4s" || profile.printer === "ender3v3se";
}

export function networkJobMatches(job: SliceSummary, status: NetworkStatus) {
  return job.printer === status.printer && !job.partial && !job.connectedPackage &&
    job.materials.length === 1 && job.materials[0].tool === 0 &&
    (job.printer !== "custom" || Boolean(job.customPrinter && status.customPrinter &&
      Object.entries(job.customPrinter).every(([key, value]) => status.customPrinter![key as keyof CustomPrinter] === value)));
}
export interface NetworkPrinterBridge {
  connectNetworkPrinter(pairing: NetworkPairing): Promise<NetworkStatus | null>;
  disconnectNetworkPrinter(): Promise<void>;
  networkPrinterStatus(): Promise<NetworkStatus | null>;
  networkCameraFrame(): Promise<string>;
  startNetworkPrint(id: string): Promise<boolean>;
}
