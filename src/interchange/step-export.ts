import { Vector3 } from "three";
import { maxCoordinate, type ObjectNode } from "../create/design";
import { objectMatrix, trianglePositions, type MeshData } from "../geometry/mesh";
import { topology } from "../geometry/topology";
import { maxStepBytes, maxStepFacets, stepSignature } from "./step";

function stepText(value: string) {
  return "'" + value.replace(/[^\u0020-\u007e]+|['\\]/g, text =>
    text === "'" ? "''" : text === "\\" ? "\\\\" :
      "\\X2\\" + text.split("").map(character => character.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()).join("") + "\\X0\\") + "'";
}

function real(value: number): string {
  const [mantissa, exp] = value.toPrecision(14).toUpperCase().split("E");
  const digits = mantissa.includes(".") ? mantissa.replace(/0+$/, "") : mantissa;
  return (digits.includes(".") ? digits : digits + ".") + (exp === undefined ? "" : "E" + exp);
}

export function exportStep(objects: ObjectNode[], meshes: Record<string, MeshData>): Uint8Array {
  const lines = [
    stepSignature, "HEADER;", "FILE_DESCRIPTION(('Faceted solids exported by 3D Studio'),'2;1');",
    `FILE_NAME('3D Studio',${stepText(new Date().toISOString().slice(0, 19))},(''),(''),'3D Studio','3D Studio','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));", "ENDSEC;", "DATA;",
  ];
  let count = 0, facetCount = 0;
  const add = (record: string) => {
    const id = `#${++count}`;
    lines.push(`${id}=${record};`);
    return id;
  };
  const context = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${context})`);
  const productContext = add(`PRODUCT_CONTEXT('',${context},'mechanical')`);
  const design = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${context},'design')`);
  const millimetre = add("(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))");
  const radian = add("(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))");
  const steradian = add("(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())");
  const tolerance = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.000001),${millimetre},'distance_accuracy_value','')`);
  const space = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${tolerance})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${millimetre},${radian},${steradian})) REPRESENTATION_CONTEXT('',''))`);
  const origin = add("CARTESIAN_POINT('',(0.,0.,0.))");
  const axes = add(`AXIS2_PLACEMENT_3D('',${origin},$,$)`);
  const vector = (data: Vector3) => data.toArray().map(real).join(",");
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), u = new Vector3(), n = new Vector3();
  let partNumber = 0;
  for (const object of objects) {
    if (object.role === "hole") continue;
    const positions = trianglePositions(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
    facetCount += positions.length / 9;
    if (facetCount > maxStepFacets) throw new Error("Export up to 60,000 STEP facets at a time.");
    const data = topology(positions);
    const report = data.report;
    if (!data.faces.length || report.boundaryEdges || report.nonManifoldEdges || report.windingConflicts ||
      report.degenerateFaces || report.duplicateFaces) {
      throw new Error(`${object.name} needs closed, consistently oriented geometry for STEP export.`);
    }
    const matrix = objectMatrix(object.transform);
    const world: Vector3[] = [];
    const points: string[] = [];
    for (let i = 0; i < data.points.length; i += 3) {
      const point = new Vector3().fromArray(data.points, i).applyMatrix4(matrix);
      if (point.toArray().some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
        throw new Error("An object exceeds the supported STEP coordinate range.");
      }
      world.push(point);
      points.push(add(`CARTESIAN_POINT('',(${vector(point)}))`));
    }
    const name = stepText(object.name);
    const solids = data.groups.map(group => {
      const reference = world[data.faces[group[0]][0]];
      let signedVolume = 0;
      const faces = group.map(index => {
        const [first, second, third] = data.faces[index];
        a.copy(world[first]).sub(reference);
        b.copy(world[second]).sub(reference);
        c.copy(world[third]).sub(reference);
        signedVolume += a.dot(n.crossVectors(b, c));
        u.subVectors(b, a).normalize();
        n.crossVectors(u, c.sub(a)).normalize();
        const loop = add(`POLY_LOOP('',(${points[first]},${points[second]},${points[third]}))`);
        const bound = add(`FACE_OUTER_BOUND('',${loop},.T.)`);
        const normal = add(`DIRECTION('',(${vector(n)}))`);
        const direction = add(`DIRECTION('',(${vector(u)}))`);
        const frame = add(`AXIS2_PLACEMENT_3D('',${points[first]},${normal},${direction})`);
        const plane = add(`PLANE('',${frame})`);
        return add(`FACE_SURFACE('',(${bound}),${plane},.T.)`);
      });
      if (signedVolume <= 0) throw new Error(`${object.name} has an inward shell. Use Prepare to check its surface before STEP export.`);
      const shell = add(`CLOSED_SHELL('',(${faces.join(",")}))`);
      return add(`FACETED_BREP(${name},${shell})`);
    });
    const product = add(`PRODUCT('${++partNumber}',${name},'',(${productContext}))`);
    const revision = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
    const definition = add(`PRODUCT_DEFINITION('design','',${revision},${design})`);
    const shape = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
    const geometry = add(`FACETED_BREP_SHAPE_REPRESENTATION(${name},(${[axes, ...solids].join(",")}),${space})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${shape},${geometry})`);
  }
  if (!partNumber) throw new Error("Add a solid before exporting STEP.");
  lines.push("ENDSEC;", "END-ISO-10303-21;", "");
  const result = new TextEncoder().encode(lines.join("\n"));
  if (result.byteLength > maxStepBytes) throw new Error("STEP export exceeds the 32 MiB file limit.");
  return result;
}
