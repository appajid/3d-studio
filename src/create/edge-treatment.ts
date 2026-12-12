import type { ObjectNode, Primitive, PrimitiveParameters, Source } from "./design";
import type { Point2 } from "./sketch";

export type EdgeTreatment = {
  mode: "chamfer" | "fillet";
  sizeMm: number;
  edges: number[];
  axis?: 0 | 1 | 2;
};
export type EdgePrimitive = Extract<Source, { kind: "primitive" }>;
export const minEdgeSize = 0.05;
const minStraight = 0.05;
export const edgeAxes = ["X", "Y", "Z"] as const;

export function edgeSection(source: Pick<EdgePrimitive, "primitive" | "parameters">, axis = 2): Point2[] {
  const { primitive, parameters } = source;
  const { widthMm, depthMm, heightMm, borePercent } = parameters;
  if (primitive === "box") {
    const dimensions = [widthMm, depthMm, heightMm];
    const u = dimensions[(axis + 1) % 3], v = dimensions[(axis + 2) % 3];
    return [[0, 0], [u, 0], [u, v], [0, v]];
  }
  const outer = widthMm / 2;
  const inner = primitive === "tube" ? outer * (borePercent ?? 60) / 100 : 0;
  return [[inner, 0], [outer, 0], [outer, heightMm], [inner, heightMm]];
}

export function edgeChoices(primitive: Primitive, axis = 2) {
  if (primitive === "box") {
    const u = edgeAxes[(axis + 1) % 3], v = edgeAxes[(axis + 2) % 3];
    return [
      { id: 0, label: `Min ${u} · Min ${v}` }, { id: 1, label: `Max ${u} · Min ${v}` },
      { id: 2, label: `Max ${u} · Max ${v}` }, { id: 3, label: `Min ${u} · Max ${v}` },
    ];
  }
  const outer = [{ id: 1, label: "Bottom outer rim" }, { id: 2, label: "Top outer rim" }];
  return primitive === "tube" ? [...outer, { id: 0, label: "Bottom inner rim" }, { id: 3, label: "Top inner rim" }] : outer;
}

export function maximumEdgeSize(source: EdgePrimitive, treatment: Pick<EdgeTreatment, "edges" | "axis">) {
  const section = edgeSection(source, treatment.axis);
  const limits = section.flatMap(([x, y], i) => {
    const next = (i + 1) % section.length;
    const count = Number(treatment.edges.includes(i)) + Number(treatment.edges.includes(next));
    return count ? [(Math.hypot(section[next][0] - x, section[next][1] - y) - minStraight) / count] : [];
  });
  return Math.max(0, Math.min(1000, ...limits));
}

export function edgeTreatmentIssue(source: EdgePrimitive, treatment: EdgeTreatment): string | undefined {
  const { primitive, parameters } = source;
  const { axis, mode, sizeMm, edges } = treatment;
  if (primitive !== "box" && primitive !== "cylinder" && primitive !== "tube") return "Choose a box, round cylinder or round tube.";
  if (primitive === "box" && axis !== 0 && axis !== 1 && axis !== 2 ||
      primitive !== "box" && axis !== undefined) return "Choose an edge direction for the box.";
  if (primitive !== "box" && Math.abs(parameters.widthMm - parameters.depthMm) > parameters.widthMm * 1e-9) {
    return "Use equal width and depth for circular rims.";
  }
  if (mode !== "chamfer" && mode !== "fillet") return "Choose a chamfer or fillet.";
  if (!Array.isArray(edges) || !edges.length || edges.length > 4 || new Set(edges).size !== edges.length ||
      edges.some(edge => !edgeChoices(primitive, axis).some(choice => choice.id === edge))) return "Select at least one available edge.";
  if (!Number.isFinite(sizeMm) || sizeMm < minEdgeSize || sizeMm > maximumEdgeSize(source, treatment) + 1e-9) {
    return "Reduce the treatment size to leave material between adjoining edges.";
  }
}

export function isEdgeTreatment(source: EdgePrimitive, value: unknown): value is EdgeTreatment {
  return Boolean(value && typeof value === "object" && !edgeTreatmentIssue(source, value as EdgeTreatment));
}

export function defaultEdgeTreatment(source: EdgePrimitive): EdgeTreatment {
  const axis = source.primitive === "box" ? 2 : undefined;
  const edges = source.primitive === "tube" ? [2] : edgeChoices(source.primitive, axis).map(choice => choice.id);
  const sizeMm = Math.min(2, maximumEdgeSize(source, { axis, edges }) * 0.5);
  return { mode: "chamfer", sizeMm: Math.max(minEdgeSize, sizeMm), edges, ...(axis === undefined ? {} : { axis }) };
}

export function edgeEditableObject(object: ObjectNode, limit: number): (ObjectNode & { source: EdgePrimitive }) | undefined {
  const source = object.source;
  if (source.kind !== "primitive" || !["box", "cylinder", "tube"].includes(source.primitive)) return;
  if (source.rounding || object.transform.shear) return;
  if (source.edgeTreatment) return { ...object, source };
  const [x, y, z] = object.transform.scale;
  const widthMm = source.parameters.widthMm * x, depthMm = source.parameters.depthMm * y;
  const heightMm = source.parameters.heightMm * z;
  if ([widthMm, depthMm, heightMm].some(v => v < 0.001 || v > limit)) return;
  if (source.primitive !== "box" && Math.abs(widthMm - depthMm) > widthMm * 1e-9) return;
  const parameters: PrimitiveParameters = { ...source.parameters, widthMm, depthMm, heightMm };
  return { ...object, source: { ...source, parameters }, transform: { ...object.transform, scale: [1, 1, 1] } };
}

export function treatedSection(source: EdgePrimitive, treatment: EdgeTreatment): Point2[] {
  const section = edgeSection(source, treatment.axis);
  return section.flatMap((corner, i): Point2[] => {
    if (!treatment.edges.includes(i)) return [corner];
    const previous = section[(i + section.length - 1) % section.length], next = section[(i + 1) % section.length];
    const direction = (point: Point2) => {
      const size = Math.hypot(point[0] - corner[0], point[1] - corner[1]);
      return [(point[0] - corner[0]) / size, (point[1] - corner[1]) / size] as Point2;
    };
    const u = direction(previous), v = direction(next), r = treatment.sizeMm;
    if (treatment.mode === "chamfer") return [
      [corner[0] + r * u[0], corner[1] + r * u[1]], [corner[0] + r * v[0], corner[1] + r * v[1]],
    ];
    return Array.from({ length: 13 }, (_, j): Point2 => {
      const angle = Math.PI * j / 24;
      const a = r * (1 - Math.sin(angle)), b = r * (1 - Math.cos(angle));
      return [corner[0] + a * u[0] + b * v[0], corner[1] + a * u[1] + b * v[1]];
    });
  });
}
