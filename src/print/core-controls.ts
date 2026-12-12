export const coreChoices = {
  adaptive: { label: "Adaptive layers", choices: { slopes: "Refine sloped surfaces" } },
  walls: { label: "Wall generator", choices: { classic: "Classic", arachne: "Arachne (variable width)" } },
  infill: { label: "Infill pattern", choices: { grid: "Grid", gyroid: "Gyroid", rectilinear: "Rectilinear" } },
  seam: { label: "Seam placement", choices: { aligned: "Aligned", back: "Back", nearest: "Nearest", random: "Random" } },
  supportStyle: { label: "Support shape", choices: { grid: "Grid", tree: "Tree (hybrid)", organic: "Organic tree" } },
  ironing: { label: "Ironing", choices: { off: "Off", top: "All top surfaces", topmost: "Topmost surface only" } },
} as const;

export type CoreChoicesField = keyof typeof coreChoices;
export type CoreControls = {
  [K in CoreChoicesField]?: keyof typeof coreChoices[K]["choices"];
} & {
  bridgeSpeed?: number;
  bridgeFlow?: number;
};

export const coreNumbers = {
  bridgeSpeed: { label: "Bridge speed (mm/s)", min: 10, max: 45 },
  bridgeFlow: { label: "Bridge flow (%)", min: 60, max: 110 },
} as const;

export function validateCoreControls(input: unknown): asserts input is CoreControls {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Choose valid slicing controls.");
  for (const [key, value] of Object.entries(input)) {
    if (Object.hasOwn(coreChoices, key) && typeof value === "string" &&
        Object.hasOwn(coreChoices[key as CoreChoicesField].choices, value)) continue;
    if (Object.hasOwn(coreNumbers, key)) {
      const { min, max } = coreNumbers[key as keyof typeof coreNumbers];
      if (typeof value === "number" && Number.isInteger(value) && value >= min && value <= max) continue;
    }
    throw new Error("Choose a supported slicing control and value.");
  }
}

export function coreOverrides(tuning: CoreControls | undefined) {
  const values: Record<string, string | string[]> = {};
  if (tuning?.walls) values.wall_generator = tuning.walls;
  if (tuning?.infill) values.sparse_infill_pattern = tuning.infill;
  if (tuning?.seam) values.seam_position = tuning.seam;
  if (tuning?.supportStyle) {
    values.support_type = tuning.supportStyle === "grid" ? "normal(auto)" : "tree(auto)";
    values.support_style = tuning.supportStyle === "tree" ? "tree_hybrid" : tuning.supportStyle;
  }
  if (tuning?.ironing) values.ironing_type = tuning.ironing === "off" ? "no ironing" : tuning.ironing;
  if (tuning?.bridgeSpeed !== undefined) values.bridge_speed = [String(tuning.bridgeSpeed)];
  if (tuning?.bridgeFlow !== undefined) values.bridge_flow = String(tuning.bridgeFlow / 100);
  return values;
}
