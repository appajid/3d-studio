import type { PreviewHeader } from "./preview";

export const bambuOfflineVersion = "02.09.02.62";

export function parseBambuStatistics(stats: unknown, gcode: string, channels: number): PreviewHeader {
  const result = stats as { return_code?: number; plate_index?: number; sliced_plates?: {
    id?: number; total_predication?: number; filaments?: { id: number; main_used_g: number; total_used_g: number }[];
  }[] };
  const plate = result?.sliced_plates?.[0];
  const captured = (regex: RegExp) => regex.exec(gcode)?.[1];
  const z = [...gcode.matchAll(/^; Z_HEIGHT: (\d+(?:\.\d+)?)\r?$/gm)].map(marker => Number(marker[1]));
  const lengths = captured(/^; total filament length \[mm\]\s*:\s*([\d.,]+)\s*$/m)?.split(",").map(Number);
  const seconds = plate?.total_predication;
  const finite = (value: unknown, max: number): value is number =>
    typeof value === "number" && Number.isFinite(value) && value > 0 && value <= max;
  if (result?.return_code !== 0 || result.plate_index !== 1 || result.sliced_plates?.length !== 1 || plate?.id !== 1 ||
      !finite(seconds, 31_536_000) || !lengths || lengths.length !== channels ||
      lengths.some(length => !finite(length, 100_000_000)) || !Array.isArray(plate.filaments) ||
      plate.filaments.length !== channels || Array.from({ length: channels }, (_, index) => index + 1).some(id =>
        !plate.filaments!.some(item => item.id === id && finite(item.main_used_g, 100_000) && finite(item.total_used_g, 100_000))) ||
      !z.length || z.length > 7000 || z.length !== Number(captured(/^; total layer number: (\d+)\r?$/m)) ||
      z.some((height, index) => !finite(height, 500) || (index > 0 && height <= z[index - 1])) ||
      captured(/^; extruder_ams_count = ([^\r\n]*)/m) !== "1#0|4#0" ||
      !/^; EXECUTABLE_BLOCK_END\r?$/m.test(gcode)) {
    throw new Error("Bambu Studio did not return a complete single-plate toolpath and material report.");
  }
  return { z, seconds, grams: plate.filaments.reduce((sum, item) => sum + item.total_used_g, 0),
    filamentMm: lengths.reduce((sum, length) => sum + length, 0) };
}
