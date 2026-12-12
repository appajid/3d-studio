import type { ObjectNode, Project } from "./design";
import { defaultPart, partCatalog, partDimensions, type Part } from "./parts";

export function createHingeSet(leaf: Part, project: Project, id: () => string) {
  const other: Part = { kind: "hingeLeafB", values: { ...leaf.values } };
  const pin = defaultPart("hingePin");
  const { span, pin: diameter } = leaf.values;
  pin.values = { ...pin.values, span, pin: diameter, headDiameter: diameter + 2 };
  const members = [leaf, other, pin];
  const gap = 5;
  const width = members.reduce((total, member) => total + partDimensions(member)[1], 2 * gap);
  let edge = (project.plate.sizeMm[1] - width) / 2;
  return members.map((part): ObjectNode => {
    const [, depth, height] = partDimensions(part);
    const center = edge + depth / 2;
    edge += depth + gap;
    return {
      id: id(), name: partCatalog[part.kind].name, plateId: project.plate.id,
      source: { kind: "part", part },
      transform: { translationMm: [project.plate.sizeMm[0] / 2, center, height / 2],
        rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    };
  });
}
