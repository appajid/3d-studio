export const materialControlSpecs = {
  temperature: { label: "Nozzle temperature", unit: "°C", min: 190, max: 260, step: 1 },
  flow: { label: "Extrusion flow ratio", unit: "", min: 0.85, max: 1.15, step: 0.01 },
  volumetric: { label: "Maximum volumetric flow", unit: "mm³/s", min: 2, max: 30, step: 0.1 },
} as const;

export type MaterialTuning = Partial<Record<keyof typeof materialControlSpecs, number>>;
export type MaterialTuningByType = Partial<Record<"pla" | "petg", Partial<Record<0 | 1 | 2 | 3, MaterialTuning>>>>;
export type PurgeControls = { minimumPrime?: number; towerWidth?: number };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function validateMaterialTuning(value: unknown): asserts value is MaterialTuningByType {
  const invalid = () => { throw new Error("Choose valid material tuning for the P1S."); };
  if (!record(value)) return invalid();
  for (const [material, channels] of Object.entries(value)) {
    if ((material !== "pla" && material !== "petg") || !record(channels)) return invalid();
    for (const [channel, tuning] of Object.entries(channels)) {
      if (!/^[0-3]$/.test(channel) || !record(tuning)) return invalid();
      for (const [key, number] of Object.entries(tuning)) {
        if (!Object.hasOwn(materialControlSpecs, key) || typeof number !== "number" || !Number.isFinite(number)) return invalid();
        const rule = materialControlSpecs[key as keyof MaterialTuning];
        if (number < rule.min || number > rule.max || (key === "temperature" &&
          (!Number.isInteger(number) || (material === "pla" ? number > 235 : number < 220)))) return invalid();
      }
    }
  }
}

export function validatePurgeControls(value: unknown): asserts value is PurgeControls {
  if (!record(value) || Object.entries(value).some(([key, amount]) =>
    typeof amount !== "number" || !Number.isInteger(amount) ||
    (key === "minimumPrime" ? amount < 15 || amount > 80 : key !== "towerWidth" || amount < 25 || amount > 55))) {
    throw new Error("Use a prime tower width of 25–55 mm and minimum tower purge of 15–80 mm³.");
  }
}

export function materialOverrides(tuning: MaterialTuning | undefined, minimumPrime?: number): Record<string, [string]> {
  return {
    ...(tuning?.temperature === undefined ? {} : {
      nozzle_temperature: [String(tuning.temperature)], nozzle_temperature_initial_layer: [String(tuning.temperature)],
    }),
    ...(tuning?.flow === undefined ? {} : { filament_flow_ratio: [String(tuning.flow)] }),
    ...(tuning?.volumetric === undefined ? {} : { filament_max_volumetric_speed: [String(tuning.volumetric)] }),
    ...(minimumPrime === undefined ? {} : { filament_minimal_purge_on_wipe_tower: [String(minimumPrime)] }),
  };
}
