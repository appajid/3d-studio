import { catalogShapes, isCatalogShape } from "./catalog-shapes";
import { createPrimitive, primitiveNames, type ObjectNode, type Primitive, type Project } from "./design";

export const shapeCategories = ["Basic shapes", "More shapes", "Symbols & flat shapes", "Letters & numbers",
  "Starter designs", "Hardware", "Generators", "All shapes"] as const;
export type ShapeCategory = typeof shapeCategories[number];

export type ShapePreset = {
  id: string; name: string; primitive: Primitive; category: ShapeCategory;
  hole?: true; text?: string;
};

const baseShapes: ShapePreset[] = (Object.keys(primitiveNames) as Primitive[]).map(primitive => ({
  id: primitive, name: primitiveNames[primitive], primitive,
  category: isCatalogShape(primitive) ? catalogShapes[primitive].category : "Basic shapes",
}));
const holePresets: ShapePreset[] = (["box", "cylinder", "sphere"] as const).map(primitive => ({
  id: primitive + "-hole", name: primitiveNames[primitive] + " Hole", primitive, category: "Basic shapes", hole: true,
}));
const lettersAndNumbers: ShapePreset[] = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", text => ({
  id: "glyph-" + text, name: text, primitive: "text", category: "Letters & numbers", text,
}));
export const shapePresets = [...baseShapes, ...holePresets, ...lettersAndNumbers];

export function createShapePreset(preset: ShapePreset, project: Project, id: string): ObjectNode {
  const object = createPrimitive(preset.primitive, project, id);
  if (preset.hole) return { ...object, name: preset.name, role: "hole" };
  if (preset.text && object.source.kind === "primitive") {
    return { ...object, name: preset.name, source: { ...object.source, parameters: {
      ...object.source.parameters, text: preset.text, widthMm: 13, depthMm: 15,
    } } };
  }
  return object;
}
