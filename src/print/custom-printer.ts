import type { Vec3 } from "../create/design";

export const firmwareLabels = { marlin2: "Marlin 2", klipper: "Klipper", reprapfirmware: "RepRapFirmware" };
export const printerProfileExtension = ".studio-printer.json";
export const maxPrinterProfileBytes = 16_384;
export type CustomPrinter = {
  format: "3d-studio-fff"; version: 1; name: string;
  firmware: keyof typeof firmwareLabels; shape: "rectangle" | "circle"; origin: "front-left" | "center";
  width: number; depth: number; height: number; extruders: 1; nozzle: 0.4;
  xySpeed: number; acceleration: number; nozzleMax: number; bedMax: number;
};
export const defaultCustomPrinter: CustomPrinter = {
  format: "3d-studio-fff", version: 1, name: "My FFF printer", firmware: "marlin2", shape: "rectangle", origin: "front-left",
  width: 220, depth: 220, height: 250, extruders: 1, nozzle: 0.4,
  xySpeed: 100, acceleration: 1500, nozzleMax: 250, bedMax: 80,
};
export const profileRanges = {
  width: [80, 500], depth: [80, 500], height: [30, 500], xySpeed: [25, 300],
  acceleration: [100, 8000], nozzleMax: [205, 300], bedMax: [55, 120],
} as const;
const stockTemps = { pla: { nozzle: 205, bed: 55 }, petg: { nozzle: 235, bed: 75 } };

export function validateCustomPrinter(input: unknown): asserts input is CustomPrinter {
  const profile = input as CustomPrinter;
  if (!profile || typeof profile !== "object" || Array.isArray(profile) ||
      Object.keys(profile).length !== Object.keys(defaultCustomPrinter).length ||
      !Object.keys(defaultCustomPrinter).every(key => Object.hasOwn(profile, key)) ||
      profile.format !== "3d-studio-fff" || profile.version !== 1 ||
      typeof profile.name !== "string" || profile.name !== profile.name.trim() ||
      !/^[\p{L}\p{N}][\p{L}\p{N} ._()+-]{0,59}$/u.test(profile.name) ||
      typeof profile.firmware !== "string" || !Object.hasOwn(firmwareLabels, profile.firmware) ||
      !["rectangle", "circle"].includes(profile.shape) ||
      !["front-left", "center"].includes(profile.origin) || profile.extruders !== 1 || profile.nozzle !== 0.4) {
    throw new Error("Choose a version 1 3D Studio FFF profile for one standard 0.4 mm nozzle.");
  }
  for (const [field, [min, max]] of Object.entries(profileRanges)) {
    const value = profile[field as keyof typeof profileRanges];
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error("Enter whole numbers within the stated printer limits.");
    }
  }
  if (profile.shape === "circle" && (profile.width !== profile.depth || profile.origin !== "center")) {
    throw new Error("A round bed needs one diameter and a centered firmware origin.");
  }
}

export function checkCustomMaterial(profile: CustomPrinter, material: keyof typeof stockTemps) {
  const { nozzle, bed } = stockTemps[material];
  if (profile.nozzleMax < nozzle || profile.bedMax < bed) {
    throw new Error(`This ${material.toUpperCase()} preset needs a ${nozzle} °C nozzle and a ${bed} °C bed. Check the printer limits or choose another material.`);
  }
}

export function bedOffset(profile: CustomPrinter): [number, number] {
  return profile.origin === "center" ? [profile.width / 2, profile.depth / 2] : [0, 0];
}
export function customBed(profile: CustomPrinter) {
  const bounds: Vec3 = [profile.width, profile.depth, profile.height];
  const offset = bedOffset(profile);
  const diameter = profile.shape === "circle" ? profile.width : undefined;
  const round = (value: number) => Number(value.toFixed(3));
  const points = diameter ? Array.from({ length: 64 }, (_, index) => {
    const angle = index * 2 * Math.PI / 64;
    return [round(diameter / 2 * Math.cos(angle)), round(diameter / 2 * Math.sin(angle))];
  }) : [[0, 0], [bounds[0], 0], [bounds[0], bounds[1]], [0, bounds[1]]]
    .map(([x, y]) => [x - offset[0], y - offset[1]]);
  return { bounds, offset, diameter, area: points.map(point => point.join("x")) };
}

export const customProcessName = "3D Studio FFF Standard";
export const customMaterialNames = { pla: "3D Studio Generic PLA", petg: "3D Studio Generic PETG" };

export function customPresets(profile: CustomPrinter, material: keyof typeof stockTemps) {
  checkCustomMaterial(profile, material);
  const { area } = customBed(profile);
  const { nozzle, bed } = stockTemps[material];
  const speed = String(profile.xySpeed), accel = String(profile.acceleration);
  return {
    machine: {
      name: profile.name, type: "machine", from: "system", printer_model: profile.name, printer_technology: "FFF",
      nozzle_diameter: ["0.4"], filament_diameter: ["1.75"], gcode_flavor: profile.firmware,
      printable_area: area, printable_height: String(profile.height), bed_exclude_area: [],
      machine_max_speed_x: [speed, speed], machine_max_speed_y: [speed, speed],
      machine_max_acceleration_x: [accel, accel], machine_max_acceleration_y: [accel, accel],
      machine_max_acceleration_extruding: [accel, accel], machine_max_acceleration_travel: [accel, accel],
      use_relative_e_distances: "1", before_layer_change_gcode: "G92 E0",
      machine_start_gcode: "G90\nM83\nM190 S[bed_temperature_initial_layer_single]\nG28\nM109 S[nozzle_temperature_initial_layer]",
      machine_end_gcode: "M400\nM104 S0\nM140 S0\nM107",
    },
    process: {
      name: customProcessName, type: "process", from: "system",
      travel_speed: speed, default_acceleration: accel, travel_acceleration: accel,
      initial_layer_acceleration: String(Math.min(500, profile.acceleration)),
      initial_layer_speed: "20", initial_layer_infill_speed: "20",
      outer_wall_speed: ["25"], inner_wall_speed: ["25"], sparse_infill_speed: ["25"],
      internal_solid_infill_speed: ["25"], top_surface_speed: ["25"], gap_infill_speed: ["25"],
      bridge_speed: ["25"], internal_bridge_speed: ["25"], support_speed: ["25"],
      support_interface_speed: ["25"], ironing_speed: "15", skirt_loops: "0", brim_type: "no_brim",
    },
    filament: {
      name: customMaterialNames[material], type: "filament", from: "system", filament_type: [material === "pla" ? "PLA" : "PETG"],
      filament_diameter: ["1.75"], filament_density: [material === "pla" ? "1.24" : "1.27"],
      nozzle_temperature: [String(nozzle)], nozzle_temperature_initial_layer: [String(nozzle)],
      textured_plate_temp: [String(bed)], textured_plate_temp_initial_layer: [String(bed)],
      hot_plate_temp: [String(bed)], hot_plate_temp_initial_layer: [String(bed)],
      filament_start_gcode: [""], filament_end_gcode: [""],
    },
  };
}
