import type { Vec3 } from "../create/design";

export const prusaVersion = "2.9.7";
export const prusaRoutes = {
  mk4smmu3: {
    label: "Original Prusa MK4S MMU3", name: "Original Prusa MK4S MMU3 0.4 nozzle",
    process: "0.20mm SPEED @MK4S 0.4", model: "MK4SMMU3", channels: 5, singleNozzle: true,
    bounds: [250, 210, 220] as Vec3,
    materials: { pla: "Prusament PLA @MK4S", petg: "Prusament PETG @MK4S" },
    alternatePla: "Generic PLA @MK4S",
  },
  xl2: {
    label: "Original Prusa XL 2T", name: "Original Prusa XL - 2T Input Shaper 0.4 nozzle",
    process: "0.20mm SPEED @XLIS 0.4", model: "XL2IS", channels: 2, singleNozzle: false,
    bounds: [360, 360, 360] as Vec3,
    materials: { pla: "Prusament PLA @XLIS", petg: "Prusament PETG @XL" },
    alternatePla: "Generic PLA @XLIS",
  },
} as const;
export type PrusaModel = keyof typeof prusaRoutes;
export type PrusaAssignments = Record<string, number>;
export const prusaColors = ["#F0F0F0", "#E66F22", "#2866A7", "#5E8731", "#9F57A4"] as const;

export function isPrusaModel(value: unknown): value is PrusaModel {
  return typeof value === "string" && Object.hasOwn(prusaRoutes, value);
}

export function validatePrusaAssignments(value: unknown): asserts value is PrusaAssignments {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length > 500 || Object.entries(value).some(([id, channel]) =>
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
        typeof channel !== "number" || !Number.isInteger(channel) || channel < 0 || channel >= 5)) {
    throw new Error("Choose valid Prusa filament slots or tools for the objects on this plate.");
  }
}

export function prusaFilaments(model: PrusaModel, material: "pla" | "petg", secondTool?: "petg") {
  const route = prusaRoutes[model];
  return Array.from({ length: route.channels }, (_, channel) => {
    if (channel === 1) {
      if (model === "xl2" && secondTool === "petg") return route.materials.petg;
      if (material === "pla") return route.alternatePla;
    }
    return route.materials[material];
  });
}
