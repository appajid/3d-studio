import { Matrix4, Vector3 } from "three";
import { treatedSection, type EdgePrimitive, type EdgeTreatment } from "../create/edge-treatment";
import { profileGeometry } from "./extrusion";
import { revolveGeometry } from "./revolve";

export function edgeTreatmentGeometry(source: EdgePrimitive, treatment: EdgeTreatment) {
  const profile = treatedSection(source, treatment);
  if (source.primitive !== "box") return revolveGeometry({ profile, sweep: 360 });
  const { widthMm, depthMm, heightMm } = source.parameters;
  const dimensions = [widthMm, depthMm, heightMm];
  const axis = treatment.axis ?? 2, u = (axis + 1) % 3, v = (axis + 2) % 3;
  const geometry = profileGeometry(profile, [], dimensions[axis], [dimensions[u] / 2, dimensions[v] / 2]);
  const basis = (i: number) => new Vector3().setComponent(i, 1);
  return geometry.applyMatrix4(new Matrix4().makeBasis(basis(u), basis(v), basis(axis)));
}
