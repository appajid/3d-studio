import { posix } from "node:path";
import { SaxesParser, type SaxesAttributeNS } from "saxes";
import { Matrix4, Vector3 } from "three";
import { maxCoordinate, maxObjects } from "../create/design";
import { importedMeshPart, type ImportedMesh } from "./mesh-part";
import { openThreeMfPackage } from "./package";
import { coreNamespace, maxThreeMfTriangles, modelRelationship, productionNamespace, relationshipsNamespace } from "./three-mf";

type Element = { local: string; uri: string; attrs: Record<string, SaxesAttributeNS>; children: Element[] };
type Mesh = { points: Float64Array; faces: Uint32Array };
type Reference = { id: number; path?: string; matrix: Matrix4 };
type Resource = { name?: string; type?: string; mesh?: Mesh; components?: Reference[] };
type Part = { resources: Map<number, Resource>; items: Reference[] };

export type ImportedThreeMf = ImportedMesh;

const extensionNames: Record<string, string> = {
  beamlattice: "beam lattice", material: "materials", booleanoperations: "Boolean operations",
  displacement: "surface displacement", slice: "slices", volumetric: "volumetric geometry",
};
const ignoredOptional = "3MF materials or optional extensions were omitted.";
const knownNamespaces = new Set([coreNamespace, productionNamespace, "http://www.w3.org/XML/1998/namespace",
  "http://www.w3.org/2000/xmlns/", ""]);
const unitMm = new Map([["micron", 0.001], ["millimeter", 1], ["centimeter", 10], ["inch", 25.4],
  ["foot", 304.8], ["meter", 1000]]);
const numeric = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
const smallPart = 4 * 1024 * 1024;
const fail = (message = "The 3MF contains missing or invalid model data."): never => { throw new Error(message); };

function xmlElement(bytes: Uint8Array, label: string, opened?: (element: Element, resolve: (prefix: string) => string | undefined) => void) {
  const parser = new SaxesParser({ xmlns: true });
  const stack: Element[] = [];
  let root: Element | undefined;
  let nodes = 0;
  parser.on("doctype", () => fail("3MF XML document type declarations are unsupported."));
  parser.on("error", () => fail("Invalid 3MF XML in " + label + "."));
  parser.on("opentag", tag => {
    if (++nodes > 1_450_000 || stack.length >= 32) fail("The 3MF XML is too complex.");
    const element: Element = { local: tag.local, uri: tag.uri, attrs: tag.attributes, children: [] };
    opened?.(element, prefix => parser.resolve(prefix));
    if (stack.length) stack.at(-1)!.children.push(element);
    else root = element;
    stack.push(element);
  });
  parser.on("closetag", () => { stack.pop(); });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).close();
  return root ?? fail();
}

const attribute = (node: Element, key: string) => node.attrs[key]?.value;
const child = (node: Element, name: string) => node.children.filter(element => element.uri === coreNamespace && element.local === name);
function single(node: Element, name: string) {
  const matches = child(node, name);
  return matches.length === 1 ? matches[0] : fail();
}
function integer(value: string | undefined, min: number, max: number) {
  if (!value || !/^\+?[0-9]+$/.test(value)) return fail();
  const number = Number(value);
  return number >= min && number <= max && Number.isInteger(number) ? number : fail();
}
function decimal(value: string | undefined) {
  if (!value || !numeric.test(value.trim()) || !Number.isFinite(Number(value))) return fail();
  return Number(value);
}
function matrix(value: string | undefined, unit: number) {
  if (value === undefined) return new Matrix4();
  const parts = value.trim().split(/\s+/).map(decimal);
  if (parts.length !== 12 || parts.some(value => Math.abs(value) > 1e9)) return fail();
  const [a, b, c, d, e, f, g, h, i, x, y, z] = parts;
  const result = new Matrix4().set(a, d, g, x * unit, b, e, h, y * unit, c, f, i, z * unit, 0, 0, 0, 1);
  if (Math.abs(result.determinant()) < 1e-15) fail("A 3MF placement has a singular transform.");
  return result;
}
function internalPath(target: string | undefined, from: string) {
  if (!target || /[?#\\:]/.test(target)) return fail("A 3MF model link must point inside the package.");
  let decoded: string;
  try { decoded = decodeURIComponent(target); }
  catch { return fail("Invalid 3MF model link."); }
  if (/[?#\\:\u0000-\u001f]/.test(decoded) || /%2f/i.test(target)) return fail("Invalid 3MF model link.");
  const path = decoded.startsWith("/") ? decoded.slice(1) : posix.join(from ? posix.dirname(from) : "", decoded);
  if (path.split("/").some(segment => !segment || segment === "." || segment === "..") ||
      !path.toLowerCase().endsWith(".model")) return fail("Invalid 3MF model link.");
  return path;
}

async function relationships(pkg: Awaited<ReturnType<typeof openThreeMfPackage>>, path: string, from: string) {
  const root = xmlElement(await pkg.read(path, smallPart), "package relationships");
  if (root.uri !== relationshipsNamespace || root.local !== "Relationships") return fail();
  return root.children.filter(node => node.uri === relationshipsNamespace && node.local === "Relationship" &&
    attribute(node, "Type") === modelRelationship).map(node => {
      if ([undefined, "Internal"].includes(attribute(node, "TargetMode"))) return internalPath(attribute(node, "Target"), from);
      return fail("External 3MF models are unsupported.");
    });
}
function readReference(node: Element, partPath: string, unit: number): Reference {
  const link = Object.values(node.attrs).find(attr => attr.uri === productionNamespace && attr.local === "path")?.value;
  return { id: integer(attribute(node, "objectid"), 1, 2147483647),
    path: link === undefined ? undefined : internalPath(link, partPath), matrix: matrix(attribute(node, "transform"), unit) };
}

function readPart(data: Uint8Array, path: string, warnings: Set<string>, geometry: { faces: number; vertices: number }, isRoot: boolean): Part {
  const root = xmlElement(data, path, (node, resolve) => {
    if (!knownNamespaces.has(node.uri) || Object.values(node.attrs).some(attr => !knownNamespaces.has(attr.uri))) {
      warnings.add(ignoredOptional);
    }
    if (node.local !== "model" || node.uri !== coreNamespace) return;
    for (const prefix of (attribute(node, "requiredextensions") ?? "").trim().split(/\s+/).filter(Boolean)) {
      const namespace = resolve(prefix);
      if (namespace === productionNamespace) continue;
      const extension = namespace?.match(/\/3dmanufacturing\/([a-z]+)\//i)?.[1].toLowerCase() ?? "";
      fail("Unsupported required 3MF extension (" + (extensionNames[extension] ?? prefix.slice(0, 80)) +
        "). Export as a standard mesh 3MF and try again.");
    }
  });
  const unit = unitMm.get(attribute(root, "unit") ?? "millimeter") ?? fail("Unsupported 3MF model unit.");
  if (root.uri !== coreNamespace || root.local !== "model") return fail("This file does not contain a supported 3MF Core model.");
  const resources = new Map<number, Resource>();
  const children = single(root, "resources").children;
  const ids = new Set<number>();
  for (const node of children) {
    if (node.uri !== coreNamespace || node.local !== "object") {
      warnings.add(ignoredOptional);
      continue;
    }
    const id = integer(attribute(node, "id"), 1, 2147483647);
    if (ids.has(id) || ids.size >= 10_000) fail("Duplicate or excessive 3MF resource IDs.");
    ids.add(id);
    const name = attribute(node, "name")?.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, 80);
    const type = attribute(node, "type") ?? "model";
    const meshes = child(node, "mesh");
    const groups = child(node, "components");
    if (attribute(node, "pid") !== undefined) warnings.add(ignoredOptional);
    if (meshes.length + groups.length !== 1) {
      if (type === "other") { resources.set(id, { name, type }); continue; }
      fail("An object uses unsupported 3MF geometry.");
    }
    if (groups.length) {
      const references = child(groups[0], "component");
      if (!references.length || references.length > 10_000) fail("Invalid or oversized 3MF component assembly.");
      resources.set(id, { name, type, components: references.map(entry => readReference(entry, path, unit)) });
      continue;
    }
    const vertices = child(single(meshes[0], "vertices"), "vertex");
    const triangles = child(single(meshes[0], "triangles"), "triangle");
    geometry.vertices += vertices.length;
    geometry.faces += triangles.length;
    if (!vertices.length || !triangles.length || geometry.vertices > maxThreeMfTriangles * 3 ||
        geometry.faces > maxThreeMfTriangles) fail("Import up to 350,000 triangles in one 3MF.");
    const points = new Float64Array(vertices.length * 3);
    const faces = new Uint32Array(triangles.length * 3);
    for (const [index, vertex] of vertices.entries()) {
      for (const [axis, key] of ["x", "y", "z"].entries()) points[index * 3 + axis] = decimal(attribute(vertex, key)) * unit;
    }
    for (const [index, triangle] of triangles.entries()) {
      if (Object.values(triangle.attrs).some(attr => !["v1", "v2", "v3"].includes(attr.name))) {
        warnings.add(ignoredOptional);
      }
      for (const [corner, key] of ["v1", "v2", "v3"].entries()) {
        faces[index * 3 + corner] = integer(attribute(triangle, key), 0, vertices.length - 1);
      }
    }
    resources.set(id, { name, type, mesh: { points, faces } });
  }
  const builds = child(root, "build");
  if (builds.length > 1 || (isRoot && builds.length !== 1) ||
      (!isRoot && builds.some(build => build.children.length))) fail("Only one 3MF build plate is supported.");
  const items: Reference[] = [];
  for (const item of builds.flatMap(build => child(build, "item"))) {
    const printable = attribute(item, "printable");
    if (printable === "0" || printable === "false") {
      warnings.add("Items marked non-printable were omitted.");
      continue;
    }
    items.push(readReference(item, path, unit));
  }
  return { resources, items };
}

export async function importThreeMf(bytes: Uint8Array): Promise<ImportedThreeMf> {
  const pkg = await openThreeMfPackage(bytes);
  try {
    if (pkg.paths.some(path => /(?:^|\/)plate[^/]*\.gcode(?:\.md5)?$/i.test(path))) {
      fail("This 3MF contains sliced G-code. Export the unsliced model or project from your slicer.");
    }
    const contentTypes = xmlElement(await pkg.read("[Content_Types].xml", smallPart), "content types");
    if (contentTypes.local !== "Types" || contentTypes.uri !== "http://schemas.openxmlformats.org/package/2006/content-types") return fail();
    const [root, ...extra] = await relationships(pkg, "_rels/.rels", "");
    if (!root || extra.length) return fail("The 3MF must contain one primary model relationship.");
    const warnings = new Set<string>();
    if (pkg.paths.some(path => /^metadata\/.*\.(config|ini|json|xml)$/i.test(path))) {
      warnings.add("Slicer settings and color assignments were omitted.");
    }
    const settings = pkg.paths.find(path => /^metadata\/model_settings\.config$/i.test(path));
    if (settings) {
      const config = xmlElement(await pkg.read(settings, smallPart), "slicer model settings");
      if (config.children.filter(node => node.local === "plate").length > 1) {
        fail("This 3MF contains multiple build plates. Export each plate separately before importing.");
      }
      if (config.children.some(node => node.local === "object" &&
          node.children.some(part => part.local === "part" && ![undefined, "normal_part"].includes(attribute(part, "subtype"))))) {
        fail("This 3MF contains slicer modifier parts. Export the printable models as geometry before importing.");
      }
    }
    if (pkg.paths.filter(path => /^metadata\/plate_\d+\.json$/i.test(path)).length > 1) {
      fail("This 3MF contains multiple build plates. Export each plate separately before importing.");
    }
    const budgets = { faces: 0, vertices: 0, instances: 0, traversed: 0 };
    const models = new Map<string, Part>();
    const primary = readPart(await pkg.read(root), root, warnings, budgets, true);
    models.set(root, primary);
    if (!primary.items.length || primary.items.length > maxObjects) fail("The 3MF needs 1 to 500 printable build objects.");
    let links: Set<string> | undefined;
    const load = async (path: string) => {
      const cached = models.get(path);
      if (cached) return cached;
      const relPath = posix.join(posix.dirname(root), "_rels", posix.basename(root) + ".rels");
      links ??= new Set(await relationships(pkg, relPath, root));
      if (!links.has(path) || models.size >= 128) return fail("An external 3MF model part has no internal relationship or exceeds the part limit.");
      const model = readPart(await pkg.read(path), path, warnings, budgets, false);
      models.set(path, model);
      return model;
    };
    const parts: ImportedThreeMf["parts"] = [];
    for (const item of primary.items) {
      const chunks: Float64Array[] = [];
      const ancestors = new Set<Resource>();
      const low = new Vector3(Infinity, Infinity, Infinity);
      const high = new Vector3(-Infinity, -Infinity, -Infinity);
      const point = new Vector3();
      async function visit(ref: Reference, from: string, transform: Matrix4) {
        if (++budgets.traversed > 30_000 || ancestors.size >= 24) return fail("The 3MF assembly is too complex.");
        if (from !== root && ref.path) return fail("Nested external 3MF model links are unsupported.");
        const path = ref.path ?? from;
        const resource = (await load(path)).resources.get(ref.id) ?? fail("A 3MF build item references a missing object.");
        if (ancestors.has(resource)) return fail("This 3MF contains a cyclic component assembly.");
        if (resource.type !== "model" && resource.type !== "solidsupport") {
          fail("This 3MF contains unsupported object types in its build. Export printable model geometry first.");
        }
        const placement = transform.clone().multiply(ref.matrix);
        if (resource.mesh) {
          if (resource.type === "solidsupport") warnings.add("Solid support objects were imported as ordinary geometry.");
          const { points, faces } = resource.mesh;
          budgets.instances += faces.length / 3;
          if (budgets.instances > maxThreeMfTriangles) fail("Import up to 350,000 placed triangles in one 3MF.");
          const placed = new Float64Array(faces.length * 3);
          const corners = placement.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
          for (let triangle = 0; triangle < faces.length; triangle += 3) {
            for (const [index, corner] of corners.entries()) {
              point.fromArray(points, faces[triangle + corner] * 3).applyMatrix4(placement);
              if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > maxCoordinate ||
                  !Number.isFinite(point.x + point.y + point.z)) {
                fail("A 3MF object extends beyond the supported coordinate range.");
              }
              low.min(point);
              high.max(point);
              point.toArray(placed, (triangle + index) * 3);
            }
          }
          chunks.push(placed);
        } else {
          ancestors.add(resource);
          for (const component of resource.components ?? []) await visit(component, path, placement);
          ancestors.delete(resource);
        }
        return resource.name;
      }
      const name = await visit(item, root, new Matrix4()) || "3MF object " + (parts.length + 1);
      if (!chunks.length) fail("A 3MF object has no printable geometry.");
      const center = low.clone().add(high).multiplyScalar(0.5).toArray();
      const dimensionsMm = high.clone().sub(low).toArray();
      if (dimensionsMm.some(value => value < 0.001 || value > maxCoordinate)) {
        fail("A 3MF object is too small, too large, or has no usable thickness.");
      }
      const positions = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
      let offset = 0;
      for (const chunk of chunks) {
        for (let index = 0; index < chunk.length; index++) positions[offset++] = chunk[index] - center[index % 3];
      }
      parts.push(importedMeshPart(name, center, dimensionsMm, positions));
    }
    return { parts, warnings: [...warnings] };
  } finally { pkg.close(); }
}
