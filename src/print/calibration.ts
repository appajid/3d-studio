import { createPrimitive, type Project, type Vec3 } from "../create/design";
import type { PrintSettings } from "./setup";

export const calibrationTemplates = {
  dimensions: { title: "20 mm dimension cube", size: [20, 20, 20] },
  firstLayer: { title: "First-layer adhesion patch", size: [30, 30, 0.2] },
  surface: { title: "Top-surface flow coupon", size: [24, 20, 2] },
} as const;
export type CalibrationTemplate = keyof typeof calibrationTemplates;

export function makeCalibrationPlate(project: Project, template: CalibrationTemplate, settings: PrintSettings,
  plateId: string, objectId: string, bounds: Vec3) {
  const { title, size } = calibrationTemplates[template];
  const plate = { id: plateId, title, sizeMm: [...bounds] as Vec3 };
  const object = createPrimitive("box", { ...project, plate }, objectId);
  object.name = title;
  object.source = { kind: "primitive", primitive: "box", parameters: { widthMm: size[0], depthMm: size[1], heightMm: size[2] } };
  object.transform.translationMm = [bounds[0] / 2, bounds[1] / 2, size[2] / 2];
  const printSetup: PrintSettings = {
    version: 2, printer: settings.printer, material: settings.material, detail: "standard",
    finish: "standard", strength: "balanced", speed: "quiet", materialUse: "balanced",
    supports: "off", overrides: { layer_height: 0.2 },
    ...(settings.customPrinter ? { customPrinter: settings.customPrinter } : {}),
    ...(settings.materialTuning ? { materialTuning: settings.materialTuning } : {}),
  };
  return { plate, design: { revision: 1, objects: [object] }, printSetup };
}
