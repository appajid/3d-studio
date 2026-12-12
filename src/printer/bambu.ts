import type { PrintSettings } from "../print/setup";

export type Filament = PrintSettings["material"];
export type Tray = 1 | 2 | 3 | 4;
export type FilamentRoute =
  | { source: "external"; polymer: Filament }
  | { source: "ams"; tray: Tray; polymer: Filament };
export type HandoffRequest = { sliceId: string; route: FilamentRoute };
export type HandoffResult = { state: "cancelled" } | { state: "handed-off"; route: FilamentRoute };

export const trays = [1, 2, 3, 4] as const;
export function routeName(route: FilamentRoute) {
  return route.source === "ams" ? `AMS slot ${route.tray}` : "External spool";
}

export function validateRoute(input: unknown, expected: Filament): FilamentRoute {
  if (!input || typeof input !== "object") throw new Error("Choose how the filament is loaded.");
  const route = input as Record<string, unknown>;
  if (route.source !== "ams" && route.source !== "external") throw new Error("Choose AMS or the external spool.");
  if (route.polymer !== expected) throw new Error("The loaded filament must match the material used to slice this job.");
  if (route.source === "external") return { source: "external", polymer: expected };
  if (route.tray !== 1 && route.tray !== 2 && route.tray !== 3 && route.tray !== 4) {
    throw new Error("Choose a slot from 1 to 4 on the original AMS.");
  }
  return { source: "ams", tray: route.tray, polymer: expected };
}
