import { prusaRoutes, type PrusaModel } from "./prusa-routes";
import { resolveSettings, type PrintSettings } from "./setup";
import type { PreviewHeader } from "./preview";

function total(values: string | undefined, limit: number) {
  const numbers = values?.split(",").map(value => Number(value.trim()));
  const sum = numbers?.reduce((combined, value) => combined + value, 0);
  if (sum === undefined || !numbers!.every(value => Number.isFinite(value) && value >= 0) || sum > limit) {
    throw new Error("PrusaSlicer returned invalid filament estimates.");
  }
  return sum;
}

export function parsePrusaOutput(text: string, model: PrusaModel, setup: PrintSettings, names: string[]): PreviewHeader {
  const route = prusaRoutes[model];
  const settings = resolveSettings(setup);
  const configMarker = "; prusaslicer_config = begin";
  const start = text.lastIndexOf(configMarker);
  if (start < 0 || text.length - start > 1_000_000 || !text.trimEnd().endsWith("; prusaslicer_config = end")) {
    throw new Error("PrusaSlicer did not include the applied printer, tool and material settings.");
  }
  const config = new Map<string, string>();
  for (const match of text.slice(start).matchAll(/^; (\w+) = ([^\r\n]*)$/gm)) {
    if (config.has(match[1]) && match[1] !== "prusaslicer_config") throw new Error("PrusaSlicer returned duplicate settings.");
    config.set(match[1], match[2]);
  }
  const [width, depth, height] = route.bounds;
  const sizes = config.get("nozzle_diameter")?.split(",");
  const expectedTypes = names.map(name => name.includes("PETG") ? "PETG" : "PLA");
  const actualNames = config.get("filament_settings_id")?.split(";").map(name => name.replace(/^"|"$/g, ""));
  const numberMatches = (key: string, value: number) => parseFloat(config.get(key) ?? "") === value;
  if (config.get("printer_settings_id") !== route.name || config.get("print_settings_id") !== route.process ||
      config.get("printer_model") !== route.model || config.get("gcode_flavor") !== "marlin2" ||
      config.get("bed_shape") !== `0x0,${width}x0,${width}x${depth},0x${depth}` || !numberMatches("max_print_height", height) ||
      config.get("arc_fitting") !== "disabled" || config.get("binary_gcode") !== "0" ||
      config.get("single_extruder_multi_material") !== (route.singleNozzle ? "1" : "0") ||
      sizes?.length !== route.channels || sizes.some(size => Number(size) !== 0.4) ||
      JSON.stringify(actualNames) !== JSON.stringify(names) || config.get("filament_type") !== expectedTypes.join(";") ||
      !numberMatches("layer_height", settings.layer_height) || !numberMatches("perimeters", settings.wall_loops) ||
      !numberMatches("fill_density", settings.sparse_infill_density) ||
      !numberMatches("external_perimeter_speed", settings.outer_wall_speed) ||
      !numberMatches("perimeter_speed", settings.inner_wall_speed) || !numberMatches("infill_speed", settings.sparse_infill_speed) ||
      (settings.top_surface_speed !== undefined && !numberMatches("top_solid_infill_speed", settings.top_surface_speed)) ||
      (settings.support_threshold_angle !== undefined && !numberMatches("support_material_threshold", settings.support_threshold_angle)) ||
      config.get("support_material") !== (settings.enable_support ? "1" : "0")) {
    throw new Error("PrusaSlicer returned a different printer, tool layout, filament preset, or print setting.");
  }

  const body = text.slice(0, start);
  const z: number[] = [];
  for (const match of body.matchAll(/^;LAYER_CHANGE\r?\n;Z:(\d+(?:\.\d+)?)\r?$/gm)) {
    const altitude = Number(match[1]);
    if (altitude <= (z.at(-1) ?? 0) || altitude > height || z.length >= 7000) {
      throw new Error("PrusaSlicer returned invalid layer heights.");
    }
    z.push(altitude);
  }
  if (!z.length) throw new Error("PrusaSlicer did not return a layer preview.");
  const duration = /^; estimated printing time \(normal mode\) = ([\ddhms ]+)\r?$/m.exec(body)?.[1];
  const unit = { d: 86400, h: 3600, m: 60, s: 1 };
  const seconds = duration && [...duration.matchAll(/(\d+)([dhms])/g)]
    .reduce((sum, token) => sum + Number(token[1]) * unit[token[2] as keyof typeof unit], 0);
  if (!seconds || seconds > 31_536_000) throw new Error("PrusaSlicer returned an invalid print duration.");
  return {
    z, seconds, grams: total(/^; filament used \[g\] = ([\d., ]+)\r?$/m.exec(body)?.[1], 100_000),
    filamentMm: total(/^; filament used \[mm\] = ([\d., ]+)\r?$/m.exec(body)?.[1], 100_000_000),
  };
}
