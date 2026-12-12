import type { PrintSettings } from "./setup";

export type FilamentChannel = 0 | 1 | 2 | 3;
export const filamentChannels = [
  { name: "White", color: "#FFFFFF" }, { name: "Black", color: "#161616" },
  { name: "Green", color: "#0ACC38" }, { name: "Lavender", color: "#D4B1DD" },
] as const;
export type ImportedFilament = {
  id: string; name: string; brand: "ELEGOO" | "Anycubic" | "eSUN"; material: PrintSettings["material"];
};
export type FilamentImportResult = { profiles: ImportedFilament[]; skipped: number };

export type FilamentPlan = {
  colors: Record<string, FilamentChannel>;
  profiles: Partial<Record<PrintSettings["material"], Partial<Record<FilamentChannel, string>>>>;
};
