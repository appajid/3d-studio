import { sampledShellInset } from "./shell-inset";
import { convexFacePlanes, coplanarFacePatch, facePlane, placedFaceTriangles, sameFacePlane, shellBoundaryVolume } from "./mesh-face";
import { shellTriangleLimit, shellOpeningEntries, validIndividualShellOpenings, validProfileShellOpenings, validRoundShellOpenings, validShellFaces, validShellWall, type SurfaceShellOpenings, type ShellOpeningAnchor, type ShellOpeningProfile, type ShellOpeningSize } from "../create/mesh-shell";
import { patternCuts, type MeshPatternSettings } from "../create/mesh-pattern";
import loadManifold from "manifold-3d";
import binary from "manifold-3d/manifold.wasm";
import { priorFinishSteps, type SolidFinish } from "../create/solid-finish";
import { memberOnPlate } from "../create/groups";
import { stabilizeTreatedSurface } from "./solid-precision";
import { finishSolid, rimSweepInputLimit } from "./solid-finish";
import { Box3, Matrix3, Ray, Vector3 } from "three";
import { designMatrix } from "../create/affine";
import { sculptRadiusRange, sculptSampleLimit, sculptStrengthRange, type SculptBrush, type SculptSample } from "../create/sculpt";
import { groupDepth, maxCoordinate, maxGroupDepth, maxGroupMembers, maxObjects, type GroupOperation, type ObjectNode, type Vec3 } from "../create/design";
import { exportStl, objectMatrix, parseStl, tagGroupFaces, trianglePositions, type MeshData } from "./mesh";
import { inspectionTriangleLimit, topology, toTrianglePositions, type MeshReport, type Topology } from "./topology";

export type BooleanMode = "union" | "difference" | "intersection";
let instance: ReturnType<typeof loadManifold> | undefined;
export const kernel = () => instance ??= loadManifold({ wasmBinary: binary } as unknown as Parameters<typeof loadManifold>[0])
  .then(manifold => { manifold.setup(); return manifold; });
const closed = ({ report, faces }: Topology) => !report.limited && faces.length > 0 &&
  !(report.boundaryEdges || report.nonManifoldEdges || report.windingConflicts || report.degenerateFaces || report.duplicateFaces);
type Kernel = Awaited<ReturnType<typeof kernel>>;
function toSolid(manifold: Kernel, data: Topology, originalId?: number) {
  return manifold.Manifold.ofMesh(new manifold.Mesh({
    numProp: 3, vertProperties: data.points, triVerts: Uint32Array.from(data.faces.flat()),
    ...(originalId === undefined ? {} : { runIndex: Uint32Array.of(0, data.faces.length * 3),
      runOriginalID: Uint32Array.of(originalId) }),
  }));
}

export async function closedSolidForInspection(data: Topology) {
  if (!closed(data)) return { status: "unchecked" } as const;
  const solid = toSolid(await kernel(), data);
  if (solid.status() === "NoError" && !solid.isEmpty() && solid.volume() > 0) {
    return { status: "solid", solid } as const;
  }
  solid.delete();
  return { status: "rejected" } as const;
}

export async function solidStatus(data: Topology): Promise<MeshReport["manifold"]> {
  const result = await closedSolidForInspection(data);
  if (result.status === "solid") result.solid.delete();
  return result.status;
}

export async function booleanSolid(mode: BooleanMode, objects: [ObjectNode, ObjectNode], meshes: Record<string, MeshData>) {
  if (!(["union", "difference", "intersection"] as const).includes(mode) ||
      !objects[0] || !objects[1] || objects[0].id === objects[1].id) throw new Error("Choose two different solids.");
  const kernelInstance = await kernel();
  const solids: ReturnType<typeof toSolid>[] = [];
  try {
    solids.push(...verifiedOperands(kernelInstance, objects, meshes));
    const [a, b] = solids;
    const result = mode === "union" ? a.add(b) : mode === "difference" ? a.subtract(b) : a.intersect(b);
    solids.push(result);
    return { ...await encodeSolid(result, objects[0]), operands: objects.map(object => exportStl([object], meshes)) };
  } finally { solids.reverse().forEach(solid => solid.delete()); }
}

export type ClearanceReading =
  | { kind: "separated"; gapMm: number }
  | { kind: "touching"; gapMm: 0 }
  | { kind: "overlapping"; gapMm: 0; volumeMm3: number };

export const clearanceContactMm = 0.00001;

export async function measureClearance(objects: readonly ObjectNode[], meshes: Record<string, MeshData>): Promise<ClearanceReading> {
  if (objects.length !== 2 || objects[0].id === objects[1].id || objects.some(object => object.hidden || object.role === "hole")) {
    throw new Error("Select two different visible solids to measure clearance.");
  }

  // Use a common origin so large plate offsets do not lose precision in the mesh coordinates.
  const origin = objects[0].transform.translationMm.map((value, axis) =>
    (value + objects[1].transform.translationMm[axis]) / 2);
  const operands = objects.map(object => ({
    ...object, transform: { ...object.transform,
      translationMm: object.transform.translationMm.map((value, axis) => value - origin[axis]) as Vec3 },
  }));
  const solids = verifiedOperands(await kernel(), operands, meshes);
  const [a, b] = solids;
  try {
    const first = a.boundingBox(), second = b.boundingBox();
    const axes = [0, 1, 2] as const;
    if (axes.every(axis => first.min[axis] < second.max[axis] && second.min[axis] < first.max[axis])) {
      const shared = a.intersect(b);
      try {
        if (shared.status() !== "NoError") throw new Error("The shared volume could not be verified.");
        const volume = shared.volume();
        if (volume > 0) return { kind: "overlapping", gapMm: 0, volumeMm3: volume };
      } finally {
        shared.delete();
      }
    }

    const lower = Math.hypot(...axes.map(axis =>
      Math.max(0, first.min[axis] - second.max[axis], second.min[axis] - first.max[axis])));
    const upper = Math.hypot(...axes.map(axis =>
      Math.max(Math.abs(first.min[axis] - second.max[axis]), Math.abs(second.min[axis] - first.max[axis])))) + 1;
    // minGap returns the search radius if no closer geometry was found.
    let radius = Math.min(upper, lower + 0.01);
    for (;;) {
      const gap = a.minGap(b, radius);
      if (!Number.isFinite(gap) || gap < 0) break;
      if (gap < radius) return gap <= clearanceContactMm
        ? { kind: "touching", gapMm: 0 }
        : { kind: "separated", gapMm: gap };
      if (radius >= upper) break;
      radius = Math.min(upper, radius * 2);
    }
    throw new Error("The minimum clearance could not be verified.");
  } finally {
    solids.forEach(solid => solid.delete());
  }
}

export async function divideSolids(objects: [ObjectNode, ObjectNode], meshes: Record<string, MeshData>) {
  if (objects.length !== 2 || objects[0].id === objects[1].id || objects.some(object => object.role === "hole")) {
    throw new Error("Choose two different solids to divide.");
  }
  const [first, second] = verifiedOperands(await kernel(), objects, meshes);
  const temporary = [first, second];
  try {
    const [shared, firstOnly] = first.split(second);
    temporary.push(shared, firstOnly);
    const secondOnly = second.subtract(first);
    temporary.push(secondOnly);
    if ([shared, firstOnly, secondOnly].some(part => part.status() !== "NoError")) {
      throw new Error("The Divide operation could not produce valid solids.");
    }
    if (shared.isEmpty() || shared.volume() <= 0) throw new Error("Divide needs two solids with shared volume.");
    if (firstOnly.isEmpty() && secondOnly.isEmpty()) throw new Error("The solids coincide. There is nothing to divide.");
    for (const [original, remainder] of [[first, firstOnly], [second, secondOnly]]) {
      const volume = original.volume();
      if (Math.abs(volume - (shared.volume() + remainder.volume())) > Math.max(0.000001, volume * 0.00001)) {
        throw new Error("Divide could not preserve the selected volumes.");
      }
    }
    const parts = [];
    for (const [region, part] of [["first", firstOnly], ["shared", shared], ["second", secondOnly]] as const) {
      if (!part.isEmpty()) parts.push({ region, ...await encodeSolid(part, objects[0]) });
    }
    return parts;
  } finally { temporary.reverse().forEach(solid => solid.delete()); }
}

export async function splitSolid(
  object: ObjectNode, axis: 0 | 1 | 2, offset: number, mesh?: MeshData,
) {
  if (object.role === "hole" || ![0, 1, 2].includes(axis) || !Number.isFinite(offset) ||
      Math.abs(offset) > maxCoordinate) throw new Error("Choose a solid and a valid section plane.");
  const kernelInstance = await kernel();
  const meshes = object.source.kind === "mesh" && mesh ? { [object.source.assetPath]: mesh } : {};
  const [original] = verifiedOperands(kernelInstance, [object], meshes);
  try {
    const normal: [number, number, number] = [0, 0, 0];
    normal[axis] = 1;
    const [upper, lower] = original.splitByPlane(normal, offset);
    try {
      if (lower.isEmpty() || upper.isEmpty()) throw new Error("Move the plane so there is solid material on both sides.");
      const parts = [];
      for (const half of [lower, upper]) parts.push(await encodeSolid(half, object));
      const before = original.volume();
      const after = parts.reduce((volume, part) => volume + part.volumeMm3, 0);
      if (Math.abs(after - before) > Math.max(0.000001, before * 0.00001)) {
        throw new Error("The split could not preserve the original volume.");
      }
      return parts;
    } finally {
      lower.delete();
      upper.delete();
    }
  } finally { original.delete(); }
}

export async function separateSolidShells(object: ObjectNode, mesh: MeshData, capacity: number) {
  if (object.source.kind !== "mesh" || object.role === "hole" || object.group) {
    throw new Error("Select one mesh object in Design.");
  }
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > maxObjects) {
    throw new Error("The project needs room for at least two objects.");
  }
  const data = operandTopology(object, mesh);
  if (data.report.shells < 2) throw new Error("This mesh contains one connected solid.");
  if (data.report.shells > capacity) throw new Error("Separating this mesh would exceed the project’s object limit.");

  const kernelInstance = await kernel();
  const original = toSolid(kernelInstance, data);
  try {
    if (original.status() !== "NoError" || original.isEmpty() || !(original.volume() > 0)) {
      throw new Error("This mesh could not be verified as a closed solid.");
    }
    const shells = original.decompose();
    try {
      const volumes = shells.map(shell => shell.volume());
      if (volumes.some(volume => !(volume > 0))) {
        throw new Error("This mesh contains an internal cavity or inward-facing shell. Keep its surfaces together.");
      }
      const total = volumes.reduce((sum, volume) => sum + volume, 0);
      const tolerance = Math.max(0.000001, total * 0.000001);
      if (Math.abs(total - original.volume()) > tolerance || shells.length !== data.report.shells) {
        throw new Error("The mesh’s disconnected shells could not be verified.");
      }
      const boxes = shells.map(shell => shell.boundingBox());
      if (boxes.some((a, i) => boxes.slice(i + 1).some(b =>
        a.min.every((min, axis) => min < b.max[axis] && b.min[axis] < a.max[axis])))) {
        const union = kernelInstance.Manifold.union(shells);
        try {
          if (union.status() !== "NoError" || Math.abs(union.volume() - total) > tolerance) {
            throw new Error("This mesh contains overlapping or nested solids. Resolve the overlap before separating.");
          }
        } finally { union.delete(); }
      }
      const parts = [];
      for (const shell of shells) parts.push(await encodeSolid(shell, object));
      return parts.sort((a, b) => b.volumeMm3 - a.volumeMm3 ||
        a.centerMm[0] - b.centerMm[0] || a.centerMm[1] - b.centerMm[1] || a.centerMm[2] - b.centerMm[2]);
    } finally { shells.forEach(shell => shell.delete()); }
  } finally { original.delete(); }
}

export async function cutMeshShell(object: ObjectNode, mesh: MeshData | undefined, face: number | number[] | SurfaceShellOpenings, wallMm: number,
  originalMesh?: MeshData) {
  if (object.group || object.role === "hole" || object.hidden || object.locked || !validShellWall(wallMm)) {
    throw new Error("Choose one visible, unlocked solid and enter a valid wall thickness.");
  }
  const originalObject = { ...object, transform: { ...object.transform, translationMm: [0, 0, 0] as Vec3 } };
  const sourceBytes = originalMesh ? undefined : exportStl([originalObject], mesh && object.source.kind === "mesh"
    ? { [object.source.assetPath]: mesh } : {});
  const source = sourceBytes ? parseStl(sourceBytes) : originalMesh!;
  if (source.positions.length / 9 > shellTriangleLimit) throw new Error("Simplify the source to 100,000 triangles or fewer first.");
  const sourceCenterMm = sourceBytes
    ? new Box3().setFromArray(placedFaceTriangles(originalObject, mesh)).getCenter(new Vector3()).toArray()
    : undefined;
  const sourceFaces: number[] = [];
  const data = topology(source.positions, sourceFaces);
  if (!closed(data)) throw new Error("Shell editing requires closed solids. Inspect the mesh in Print Studio first.");
  if (data.groups.length > 16) throw new Error("Shell editing supports up to 16 disconnected bodies in one mesh.");
  const openings = typeof face === "number" ? [face] : face;
  const surface = validIndividualShellOpenings(openings) || validProfileShellOpenings(openings) ||
    validRoundShellOpenings(openings) ? shellOpeningEntries(openings) : undefined;
  if (!surface && !validShellFaces(openings)) throw new Error("Choose valid opening locations on the selected solid.");
  if (surface?.some(({ anchor }) => !sourceFaces.includes(anchor.face))) {
    throw new Error("Choose a position on a face with measurable area.");
  }
  const planarFaces = Array.isArray(openings) ? openings : [];
  const patches = planarFaces.map(index => {
    const seed = sourceFaces.indexOf(index);
    if (seed < 0) throw new Error("Choose a face with measurable area.");
    return coplanarFacePatch(data, seed);
  });
  const seen = new Set<number>();
  for (const patch of patches) {
    const key = patch.indices.reduce((lowest, index) => Math.min(lowest, index));
    if (seen.has(key)) throw new Error("Choose a different face for each opening.");
    seen.add(key);
  }
  const inward = data.groups.map(indices => shellBoundaryVolume(data, indices) < -1e-8);
  const preserveCavities = inward.some(Boolean);
  if (preserveCavities && !surface) throw new Error("Use Place surface openings to open existing mesh cavities.");
  const api = await kernel();
  const resources: Solid[] = [];
  const track = (solid: Solid) => { resources.push(solid); return solid; };
  try {
    const original = track(toSolid(api, data));
    if (original.status() !== "NoError" || !(original.volume() > 0)) throw new Error("The source mesh could not be verified as a solid.");
    let result: Solid;
    if (preserveCavities && surface) {
      result = cutExistingCavities(api, track, data, original, sourceFaces, inward, surface);
    } else if (data.groups.length === 1) {
      result = cutShellBody(api, track, data, original, sourceFaces, patches, surface, wallMm);
    } else {
      const bodies = data.groups.map(indices => {
        const bodyFaces = indices.map(index => sourceFaces[index]);
        const keys = new Set(bodyFaces);
        const bodyData = topology(toTrianglePositions(data.points, indices.map(index => data.faces[index])));
        const body = track(toSolid(api, bodyData));
        if (body.status() !== "NoError" || !(body.volume() > 0)) {
          throw new Error("Each separate body must have consistent outward winding.");
        }
        return { body, bodyData, bodyFaces, keys };
      });
      // A union volume check rejects intersecting or nested outward bodies before cutting either one.
      const union = track(api.Manifold.union(bodies.map(({ body }) => body)));
      const bodiesVolume = bodies.reduce((sum, { body }) => sum + body.volume(), 0);
      if (union.status() !== "NoError" || Math.abs(union.volume() - bodiesVolume) > Math.max(1e-7, bodiesVolume * 1e-8)) {
        throw new Error("Separate or merge overlapping bodies before shell editing.");
      }
      const pieceResults = bodies.map(({ body, bodyData, bodyFaces, keys }) => {
        const bodyPatches = patches.filter(patch => keys.has(sourceFaces[patch.indices[0]]))
          .map(patch => coplanarFacePatch(bodyData, bodyFaces.indexOf(sourceFaces[patch.indices[0]])));
        const bodyOpenings = surface?.filter(({ anchor }) => keys.has(anchor.face));
        return cutShellBody(api, track, bodyData, body, bodyFaces, bodyPatches,
          bodyPatches.length ? undefined : bodyOpenings ?? [], wallMm, true);
      });
      result = track(api.Manifold.compose(pieceResults));
      if (!pieceResults.some((piece, index) => piece !== bodies[index].body)) {
        throw new Error("The wall thickness leaves no usable cavity. Reduce it and try again.");
      }
    }
    return { ...await encodeSolid(result, object, undefined, false, true), sourceBytes, sourceCenterMm, preserveCavities };
  } finally { resources.reverse().forEach(solid => solid.delete()); }
}

type ShellBoundary = {
  solid: Solid; inward: boolean; bounds: ReturnType<Solid["boundingBox"]>; volume: number;
  keys: Set<number>; parent?: ShellBoundary; children: ShellBoundary[];
};

function existingShellBoundaries(api: Kernel, track: (solid: Solid) => Solid, data: Topology,
  inward: boolean[], sourceFaces: number[]) {
  const boundaries: ShellBoundary[] = data.groups.map((indices, group) => {
    const triangles = indices.map((index): Topology["faces"][number] => {
      const [a, b, c] = data.faces[index];
      return inward[group] ? [a, c, b] : [a, b, c];
    });
    const solid = track(toSolid(api, topology(toTrianglePositions(data.points, triangles))));
    const volume = solid.volume();
    if (solid.status() !== "NoError" || volume <= 0.000001) {
      throw new Error("Each cavity boundary must be a closed, consistently wound surface.");
    }
    return { solid, inward: inward[group], volume, bounds: solid.boundingBox(),
      keys: new Set(indices.map(index => sourceFaces[index])), children: [] };
  });
  for (let i = 0; i < boundaries.length; i++) {
    const a = boundaries[i];
    for (const b of boundaries.slice(i + 1)) {
      if (a.bounds.max.some((max, axis) => max < b.bounds.min[axis] || b.bounds.max[axis] < a.bounds.min[axis])) continue;
      const [inner, outer] = a.volume < b.volume ? [a, b] : [b, a];
      const overlap = track(inner.solid.intersect(outer.solid));
      const volume = overlap.volume();
      const tolerance = Math.max(1e-7, inner.volume * 1e-8);
      if (overlap.status() !== "NoError") throw new Error("The nested boundaries could not be verified.");
      if (volume <= tolerance) continue;
      const strictBounds = inner.bounds.min.every((value, axis) => value > outer.bounds.min[axis] + 1e-6 &&
        inner.bounds.max[axis] < outer.bounds.max[axis] - 1e-6);
      if (!strictBounds || Math.abs(volume - inner.volume) > tolerance) {
        throw new Error("Nested cavity boundaries must be enclosed without crossing or touching their parent surface.");
      }
      if (!inner.parent || outer.volume < inner.parent.volume) inner.parent = outer;
    }
  }
  for (const boundary of boundaries) {
    if (boundary.parent ? boundary.parent.inward === boundary.inward : boundary.inward) {
      throw new Error("Nested cavity winding must alternate between an outward solid and an inward cavity.");
    }
    boundary.parent?.children.push(boundary);
  }
  return boundaries;
}

function shellBoundaryMaterial(api: Kernel, track: (solid: Solid) => Solid, boundary: ShellBoundary) {
  if (!boundary.children.length) return boundary.solid;
  return track(boundary.solid.subtract(track(api.Manifold.compose(boundary.children.map(child => child.solid)))));
}

function cutExistingCavities(api: Kernel, track: (solid: Solid) => Solid, data: Topology, original: Solid,
  sourceFaces: number[], inward: boolean[], entries: ReturnType<typeof shellOpeningEntries>) {
  const boundaries = existingShellBoundaries(api, track, data, inward, sourceFaces);
  const bodies = boundaries.filter(boundary => !boundary.inward);
  if (entries.some(({ anchor }) => !bodies.some(body => body.keys.has(anchor.face)))) {
    throw new Error("Start an opening on an outward-facing body surface.");
  }
  if (!entries.length) return original;

  const pieces = bodies.map(body => {
    const openings = entries.filter(({ anchor }) => body.keys.has(anchor.face));
    const material = shellBoundaryMaterial(api, track, body);
    if (material.status() !== "NoError" || !(material.volume() > 0)) throw new Error("The original cavity wall could not be verified.");
    if (!openings.length) return material;
    if (!body.children.length) throw new Error("The selected body has no existing cavity to open.");
    const voids = body.children.map(child => shellBoundaryMaterial(api, track, child));
    if (voids.some(pocket => pocket.status() !== "NoError" || !(pocket.volume() > 0))) {
      throw new Error("An existing cavity has no usable space for the opening.");
    }
    const allVoids = track(api.Manifold.compose(voids));
    const counts = body.children.map(() => 0);
    const tools = openings.map(({ anchor, size }) => {
      const tool = surfaceMeshShellOpening(api, track, data, sourceFaces, anchor, size, body.solid, allVoids);
      const touched = voids.flatMap((pocket, index) => track(tool.intersect(pocket)).volume() > 0.000001 ? [index] : []);
      if (touched.length !== 1) throw new Error("Each opening must reach exactly one existing cavity. Reduce its size or move its center.");
      counts[touched[0]]++;
      return tool;
    });
    const result = track(material.subtract(track(api.Manifold.union(tools))));
    // Opening a void joins its boundary to the exterior. Each additional cut to that void adds a handle.
    let outerGenus = body.solid.genus();
    const expected: number[] = [];
    body.children.forEach(({ solid }, index) => {
      if (counts[index]) outerGenus += solid.genus() + counts[index] - 1;
      else expected.push(solid.genus());
    });
    expected.push(outerGenus);
    expected.sort((a, b) => a - b);
    const actual = result.status() === "NoError" ? shellGenera(result) : [];
    if (actual.length !== expected.length || actual.some((genus, i) => genus !== expected[i])) {
      throw new Error("The openings would merge or change an existing cavity boundary. Separate the centers or reduce the opening sizes.");
    }
    return result;
  });
  const result = track(api.Manifold.compose(pieces));
  if (result.status() !== "NoError" || !(result.volume() < original.volume() - 0.000001)) {
    throw new Error("The selected openings did not remove a usable amount of wall.");
  }
  return result;
}

function cutShellBody(api: Kernel, track: (solid: Solid) => Solid, data: Topology, original: Solid,
  sourceFaces: number[], patches: ReturnType<typeof coplanarFacePatch>[],
  surface: ReturnType<typeof shellOpeningEntries> | undefined, wallMm: number, allowSolid = false) {
  const planes = convexFacePlanes(data);
  const bounds = original.boundingBox();
  const minimum = new Vector3(...bounds.min);
  const maximum = new Vector3(...bounds.max);
  const size = maximum.clone().sub(minimum);
  const center = minimum.addScaledVector(size, 0.5).toArray();
  const length = Math.max(...size.toArray()) * 4;
  const hasOpenings = patches.length > 0 || !!surface?.length;
  if (allowSolid && !hasOpenings && Math.min(...size.toArray()) <= wallMm * 2) return original;
  if (!planes || patches.length > 1 || surface) {
    const insetTriangleLimit = surface ? 3200 : 2500;
    const sampled = !planes && data.faces.length > insetTriangleLimit;
    const cavity = planes
      ? insetConvexShell(api, track, planes, length, center, wallMm)
      : sampled ? track(sampledShellInset(api, data, original, wallMm))
        : track(original.minkowskiDifference(track(api.Manifold.sphere(wallMm, 16))));
    if (cavity.status() !== "NoError" || !(cavity.volume() > 0.000001)) {
      if (allowSolid && !hasOpenings && cavity.status() === "NoError") return original;
      throw new Error("The wall thickness leaves no usable cavity. Reduce it and try again.");
    }
    if (sampled && track(cavity.subtract(original)).volume() > 0.00001) {
      throw new Error("The sampled cavity extends outside the source. Increase the wall thickness and try again.");
    }
    const cutters = surface
      ? surface.map(({ anchor, size }) => surfaceMeshShellOpening(api, track, data, sourceFaces, anchor, size, original, cavity))
      : patches.map(patch => meshShellOpening(api, track, data, patch, wallMm, original, cavity));
    const removed = cutters.length ? track(api.Manifold.union([cavity, ...cutters])) : cavity;
    const result = track(original.subtract(removed));
    if (surface && cutters.length === 0) {
      // A sealed shell has an outer surface and separate inward-facing cavity surfaces.
      if (result.status() !== "NoError" || shellGenera(result).length !== 1 + shellGenera(cavity).length ||
          Math.abs(result.volume() - (original.volume() - cavity.volume())) > 0.0001) {
        throw new Error("The shell cavity could not be sealed at this thickness.");
      }
      return result;
    }
    const shells = result.status() === "NoError" ? shellGenera(result) : [];
    if (shells.length !== 1) {
      throw new Error("The selected openings could not make one connected shell. Try different faces or a thinner wall.");
    }
    if (surface) {
      // Joining the exterior to the cavity once creates one surface. Each additional opening adds one handle.
      const innerShells = shellGenera(cavity);
      if (innerShells.length !== 1 || shells[0] !== original.genus() + innerShells[0] + cutters.length - 1) {
        throw new Error("Each surface opening must reach one cavity separately. Move the centers farther apart or reduce the opening size.");
      }
    }
    return result;
  }

  const opening = patches[0].plane;
  let cavity = track(track(api.Manifold.cube([length, length, length], true)).translate(center));
  const openingMargin = Math.min(wallMm, 1);
  for (const plane of planes) {
    const offset = sameFacePlane(plane, opening) ? plane.offset + openingMargin : plane.offset - wallMm;
    const inward = plane.normal.clone().negate().toArray();
    cavity = track(cavity.trimByPlane(inward, -offset));
  }
  const beyondOpening = track(cavity.trimByPlane(opening.normal.toArray(), opening.offset + 0.00001));
  const insideOpening = track(cavity.trimByPlane(opening.normal.clone().negate().toArray(), -opening.offset));
  if (cavity.status() !== "NoError" || !(beyondOpening.volume() > 0.000001 && insideOpening.volume() > 0.000001)) {
    throw new Error("This thickness leaves no usable opening. Reduce it or choose a different face.");
  }
  const result = track(original.subtract(cavity));
  if (original.volume() - result.volume() <= 0.000001 || shellGenera(result).length !== 1) {
    throw new Error("Could not create one open shell. Try a smaller wall thickness.");
  }
  return result;
}

function insetConvexShell(api: Kernel, track: (solid: Solid) => Solid,
  planes: ReturnType<typeof facePlane>[], length: number, center: Vec3, wallMm: number) {
  let cavity = track(track(api.Manifold.cube([length, length, length], true)).translate(center));
  for (const plane of planes) {
    cavity = track(cavity.trimByPlane(plane.normal.clone().negate().toArray(), wallMm - plane.offset));
  }
  return cavity;
}

function surfaceMeshShellOpening(api: Kernel, track: (solid: Solid) => Solid, data: Topology,
  sourceFaces: number[], anchor: ShellOpeningAnchor, opening: ShellOpeningSize, original: Solid, cavity: Solid) {
  const index = sourceFaces.indexOf(anchor.face);
  if (index < 0) throw new Error("Choose a position on a face with measurable area.");
  const face = data.faces[index];
  const { normal } = facePlane(data.points, face);
  const center = new Vector3();
  const point = new Vector3();
  face.forEach((vertex, corner) => center.addScaledVector(point.fromArray(data.points, vertex * 3), anchor.barycentric[corner]));
  const round = "diameterMm" in opening;
  // Align noncircular profiles to the build axes rather than to a triangulation edge.
  const profileUp = Math.abs(normal.z) > 0.999999 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
  const tangent = round
    ? new Vector3().fromArray(data.points, face[1] * 3).sub(new Vector3().fromArray(data.points, face[0] * 3)).normalize()
    : profileUp.cross(normal).normalize().applyAxisAngle(normal, opening.angleDeg * Math.PI / 180);
  const bitangent = normal.clone().cross(tangent);
  const halfSpan = round ? opening.diameterMm / 2 : Math.min(opening.widthMm, opening.heightMm) / 2;
  const capDepth = Math.min(halfSpan / 10, 0.05);
  const reach = round ? halfSpan : Math.hypot(opening.widthMm, opening.heightMm) / 2;
  const outside = reach + capDepth * 2;
  const bounds = original.boundingBox();
  const span = new Vector3(...bounds.max).distanceTo(new Vector3(...bounds.min));
  const axisPoint = (depth: number) => center.clone().addScaledVector(normal, -depth);
  const rayStart = axisPoint(-outside);
  const rayEnd = axisPoint(span + capDepth);
  const hits = cavity.rayCast(rayStart.toArray(), rayEnd.toArray());
  const entry = hits.find(hit => normal.dot(point.set(...hit.normal)) > 1e-5);
  const exit = entry && hits.find(hit => hit.distance > entry.distance + 1e-6 && normal.dot(point.set(...hit.normal)) < -1e-5);
  if (!entry || !exit) throw new Error("The opening direction misses the cavity. Choose a different point or reduce the wall thickness.");
  const innerDepth = center.clone().sub(point.set(...entry.position)).dot(normal);
  const exitDepth = center.clone().sub(point.set(...exit.position)).dot(normal);
  const section = round ? undefined : new api.CrossSection([shellProfileContour(opening)]);
  try {
    const extrude = (start: number, end: number) => {
      const height = end - start;
      const body = track(section ? section.extrude(height) : api.Manifold.cylinder(height, halfSpan, halfSpan, 48));
      return track(body.transform([
        ...tangent.toArray(), 0, ...bitangent.toArray(), 0, ...normal.toArray(), 0, ...axisPoint(end).toArray(), 1,
      ]));
    };
    const innerEnd = (innerDepth + exitDepth) / 2;
    const outerCap = extrude(-outside, -outside + capDepth);
    const innerCap = extrude(innerEnd - capDepth, innerEnd);
    const outerMaterial = track(outerCap.intersect(original));
    const innerMaterial = track(innerCap.subtract(cavity));
    const capTolerance = Math.max(1e-8, innerCap.volume() * 1e-6);
    if (exitDepth - innerDepth <= 2 * capDepth || outerMaterial.volume() > capTolerance || innerMaterial.volume() > capTolerance) {
      throw new Error("The full opening does not fit between the outside surface and cavity. Reduce the opening size or choose a different point.");
    }
    return extrude(-outside, innerEnd);
  } finally { section?.delete(); }
}

function shellProfileContour({ kind, widthMm, heightMm }: ShellOpeningProfile): [number, number][] {
  const x = widthMm / 2;
  const y = heightMm / 2;
  if (kind === "rectangle") return [[-x, -y], [x, -y], [x, y], [-x, y]];
  if (kind === "ellipse") {
    return Array.from({ length: 64 }, (_, step) => {
      const angle = step * Math.PI / 32;
      return [x * Math.cos(angle), y * Math.sin(angle)];
    });
  }
  return [1, -1].flatMap(side => Array.from({ length: 33 }, (_, step): [number, number] => {
    const angle = step * Math.PI / 32 - side * Math.PI / 2;
    return [side * (x - y) + y * Math.cos(angle), y * Math.sin(angle)];
  }));
}

function meshShellOpening(api: Kernel, track: (solid: Solid) => Solid, data: Topology,
  patch: ReturnType<typeof coplanarFacePatch>, wallMm: number, original: Solid, cavity: Solid) {
  const { normal, offset } = patch.plane;
  const tangent = new Vector3().fromArray(data.points, patch.faces[0][1] * 3)
    .sub(new Vector3().fromArray(data.points, patch.faces[0][0] * 3)).normalize();
  const bitangent = normal.clone().cross(tangent);
  const point = new Vector3();
  const triangles = patch.faces.map(face => face.map(index => {
    point.fromArray(data.points, index * 3);
    return [point.dot(tangent), point.dot(bitangent)] as [number, number];
  }));
  const region = new api.CrossSection(triangles);
  try {
    // Keep the cutter just clear of coincident cavity walls at the opening rim.
    const clearance = Math.min(wallMm * 0.01, 0.01);
    const inset = region.offset(-(wallMm + clearance), "Round", 2, 16);
    try {
      if (inset.isEmpty()) throw new Error("An opening vanishes at this thickness. Reduce the wall or choose a larger face.");
      const overlap = Math.min(wallMm * 0.15, 0.25);
      const insideDepth = wallMm + overlap;
      const origin = normal.clone().multiplyScalar(offset - insideDepth);
      const prism = track(inset.extrude(insideDepth + overlap));
      const tool = track(prism.transform([
        ...tangent.toArray(), 0, ...bitangent.toArray(), 0, ...normal.toArray(), 0, ...origin.toArray(), 1,
      ]));
      const interior = track(tool.trimByPlane(normal.clone().negate().toArray(), -offset + 0.00001));
      const outsideStock = track(interior.subtract(original));
      const connection = track(tool.intersect(cavity));
      if (tool.status() !== "NoError" || connection.volume() <= 0.000001 ||
          outsideStock.volume() > Math.max(0.00001, interior.volume() * 0.000001)) {
        throw new Error("An opening cannot reach the cavity cleanly. Try a thinner wall or a different face.");
      }
      return tool;
    } finally { inset.delete(); }
  } finally { region.delete(); }
}

export async function cutMeshPattern(object: ObjectNode, mesh: MeshData | undefined, settings: MeshPatternSettings) {
  if (object.group || object.role === "hole" || object.hidden || object.locked) {
    throw new Error("Choose one visible, unlocked solid.");
  }
  const local: ObjectNode = { ...object, transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const sourceBytes = mesh ? undefined : exportStl([local], {});
  const sourceMesh = sourceBytes ? parseStl(sourceBytes) : mesh;
  if (!sourceMesh) throw new Error("The pattern source mesh is missing.");
  const sourceCenterMm = mesh ? [0, 0, 0] as Vec3 :
    new Box3().setFromArray(trianglePositions(local)).getCenter(new Vector3()).toArray();
  if (sourceMesh.positions.length / 9 > 100_000) throw new Error("Simplify the source to 100,000 triangles or fewer first.");
  const cuts = patternCuts(settings, sourceMesh.dimensionsMm);
  const topologyData = topology(sourceMesh.positions);
  if (!closed(topologyData)) throw new Error("Pattern editing requires a closed solid. Inspect it in Print Studio first.");

  const api = await kernel();
  const resources: Solid[] = [];
  const track = (solid: Solid) => { resources.push(solid); return solid; };
  try {
    const original = track(toSolid(api, topologyData));
    const beforeVolumeMm3 = original.volume();
    if (original.status() !== "NoError" || !(beforeVolumeMm3 > 0)) throw new Error("The source could not be verified as a closed solid.");
    const templates = new Map<number, Solid>();
    const openings = cuts.map(({ axis, centerMm }) => {
      let cutter = templates.get(axis);
      if (!cutter) {
        const length = sourceMesh.dimensionsMm[axis] + 2;
        if (settings.kind === "lattice") {
          const dimensions: Vec3 = [settings.openingMm, settings.openingMm, settings.openingMm];
          dimensions[axis] = length;
          cutter = track(api.Manifold.cube(dimensions, true));
        } else {
          const radius = settings.openingMm / 2;
          cutter = track(api.Manifold.cylinder(length, radius, radius, 48, true));
          if (axis !== 2) cutter = track(cutter.rotate(axis === 0 ? [0, 90, 0] : [90, 0, 0]));
        }
        templates.set(axis, cutter);
      }
      return track(cutter.translate(centerMm));
    });
    const tool = track(api.Manifold.union(openings));
    const result = track(original.subtract(tool));
    if (result.status() !== "NoError" || result.isEmpty() || beforeVolumeMm3 - result.volume() < 0.000001) {
      throw new Error("This pattern did not cut a usable solid. Adjust its pitch, opening, or margin.");
    }
    const encoded = await encodeSolid(result, object);
    return { ...encoded, sourceBytes, sourceCenterMm, beforeVolumeMm3 };
  } finally { resources.reverse().forEach(solid => solid.delete()); }
}

export async function simplifySolidMesh(object: ObjectNode, mesh: MeshData, toleranceMm: number) {
  if (object.source.kind !== "mesh" || object.role === "hole" || object.group) {
    throw new Error("Select one solid mesh object in Design.");
  }
  if (!Number.isFinite(toleranceMm) || toleranceMm < 0.001 || toleranceMm > 1) {
    throw new Error("Enter a simplification tolerance from 0.001 to 1 mm.");
  }
  const data = topology(mesh.positions);
  if (!closed(data)) throw new Error("Simplification requires a closed mesh of up to 350,000 triangles. Check it in Print Studio.");
  const scale = object.transform.scale;
  if (scale.some(value => !Number.isFinite(value) || value <= 0)) throw new Error("Set a valid object scale first.");
  const kernelInstance = await kernel();
  const original = toSolid(kernelInstance, data);
  try {
    if (original.status() !== "NoError" || original.isEmpty() || !(original.volume() > 0)) {
      throw new Error("The selected mesh could not be verified as a closed solid.");
    }
    const localTolerance = toleranceMm / Math.max(...scale);
    if (original.tolerance() > localTolerance) {
      throw new Error("This mesh requires a larger tolerance at its current size.");
    }
    const result = original.simplify(localTolerance);
    try {
      if (result.numTri() >= data.report.triangles) return null;
      const encoded = await encodeSolid(result, object);
      const checked = topology(encoded.mesh.positions);
      if (shellEulerCharacteristics(checked) !== shellEulerCharacteristics(data)) {
        throw new Error("This tolerance would change the mesh’s shells or holes. Try a smaller value.");
      }
      const volumeScale = scale[0] * scale[1] * scale[2];
      return {
        ...encoded, beforeTriangles: data.report.triangles, afterTriangles: checked.report.triangles,
        beforeVolumeMm3: original.volume() * volumeScale, volumeMm3: encoded.volumeMm3 * volumeScale,
      };
    } finally { result.delete(); }
  } finally { original.delete(); }
}

const remeshTriangleLimit = 250_000;
export const remeshEdgeRange = { min: 0.1, max: 100 };

function edgeStats(positions: Float32Array, target: number) {
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let longestMm = 0, budget = 0;
  for (let i = 0; i < positions.length; i += 9) {
    a.fromArray(positions, i); b.fromArray(positions, i + 3); c.fromArray(positions, i + 6);
    const edge = Math.sqrt(Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)));
    longestMm = Math.max(longestMm, edge);
    budget += Math.ceil(edge / target) ** 2;
  }
  return { longestMm, budget };
}

export async function remeshSolid(object: ObjectNode, mesh: MeshData, targetMm: number) {
  if (object.source.kind !== "mesh" || object.group || object.role === "hole" || object.locked || object.hidden) {
    throw new Error("Choose one visible, unlocked solid mesh.");
  }
  if (!Number.isFinite(targetMm) || targetMm < remeshEdgeRange.min || targetMm > remeshEdgeRange.max) {
    throw new Error("Enter a target edge length from 0.1 to 100 mm.");
  }
  if (mesh.positions.length / 9 > remeshTriangleLimit) {
    throw new Error("Remeshing supports up to 250,000 input triangles. Simplify the mesh first.");
  }
  // Work in physical millimetres without losing precision to translation on the plate.
  const placed: ObjectNode = { ...object, transform: { ...object.transform, translationMm: [0, 0, 0] } };
  const data = operandTopology(placed, mesh);
  const api = await kernel();
  const original = toSolid(api, data);
  try {
    if (original.status() !== "NoError" || original.isEmpty() || !(original.volume() > 0)) {
      throw new Error("Remeshing requires a verified closed solid.");
    }
    // Collapse redundant triangles at the kernel's existing precision, then retessellate.
    const base = original.simplify();
    try {
      if (edgeStats(solidTriangles(base.getMesh()), targetMm).budget > remeshTriangleLimit) {
        throw new Error("The target would create too many triangles. Choose a longer edge length.");
      }
      const refined = base.refineToLength(targetMm);
      try {
        if (base.numTri() === original.numTri() && refined.numTri() === base.numTri()) return null;
        if (refined.numTri() > remeshTriangleLimit) throw new Error("The result exceeds 250,000 triangles. Choose a longer edge length.");
        const triangles = solidTriangles(refined.getMesh());
        const inverse = designMatrix(placed.transform).invert();
        const point = new Vector3();
        const a = new Vector3(), b = new Vector3();
        for (let i = 0; i < triangles.length; i += 9) {
          for (const offset of [0, 3, 6]) point.fromArray(triangles, i + offset).applyMatrix4(inverse).toArray(triangles, i + offset);
          if (object.transform.mirroredX) {
            a.fromArray(triangles, i + 3);
            b.fromArray(triangles, i + 6).toArray(triangles, i + 3);
            a.toArray(triangles, i + 6);
          }
        }
        const candidate = topology(triangles);
        if (!closed(candidate)) throw new Error("The new mesh could not be verified. Try a longer edge length.");
        const local = toSolid(api, candidate);
        try {
          const encoded = await encodeSolid(local, object);
          const translationMm = new Vector3(...encoded.centerMm).applyMatrix4(designMatrix(object.transform)).toArray();
          const savedTransform = {
            ...placed.transform,
            translationMm: new Vector3(...encoded.centerMm).applyMatrix4(designMatrix(placed.transform)).toArray(),
          };
          const checked = operandTopology({ ...object, transform: savedTransform }, encoded.mesh);
          const before = original.boundingBox();
          const bounds = new Box3().setFromArray(checked.points);
          const boundsSlack = Math.max(0.0001, bounds.getSize(new Vector3()).length() * 0.000003);
          const volume = local.volume() * object.transform.scale.reduce((product, scale) => product * scale, 1);
          const beforeVolumeMm3 = original.volume();
          if (shellEulerCharacteristics(checked) !== shellEulerCharacteristics(data) ||
              Math.abs(volume - beforeVolumeMm3) > Math.max(1e-7, beforeVolumeMm3 * 0.00001) ||
              [bounds.min, bounds.max].some((value, index) =>
                value.distanceTo(new Vector3(...(index === 0 ? before.min : before.max))) > boundsSlack)) {
            throw new Error("Remeshing would change the shape or placement. Try a different edge length.");
          }
          return {
            ...encoded, translationMm, beforeTriangles: data.report.triangles, afterTriangles: checked.report.triangles,
            beforeVolumeMm3, volumeMm3: volume, longestEdgeMm: edgeStats(toTrianglePositions(checked.points, checked.faces), targetMm).longestMm,
          };
        } finally { local.delete(); }
      } finally { refined.delete(); }
    } finally { base.delete(); }
  } finally { original.delete(); }
}

const sculptTriangleLimit = 100_000;

function deformStroke(data: Topology, transform: ObjectNode["transform"], brush: SculptBrush, samples: SculptSample[]) {
  const matrix = designMatrix(transform);
  const normalMatrix = new Matrix3().getNormalMatrix(matrix);
  const worldToLocal = new Matrix3().setFromMatrix4(matrix).invert();
  const { points, faces } = data;
  const normals = new Float64Array(points.length);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const normal = new Vector3(), edge = new Vector3(), delta = new Vector3();
  const faceNormal = (vertices: Float32Array, [i, j, k]: Topology["faces"][number], target: Vector3) => {
    a.fromArray(vertices, i * 3);
    b.fromArray(vertices, j * 3);
    c.fromArray(vertices, k * 3);
    return target.subVectors(b, a).cross(edge.subVectors(c, a));
  };
  for (const face of faces) {
    faceNormal(points, face, normal);
    for (const i of face) {
      normals[i * 3] += normal.x;
      normals[i * 3 + 1] += normal.y;
      normals[i * 3 + 2] += normal.z;
    }
  }

  const result = new Float32Array(points);
  const path = samples.map(({ point, outward }) => ({
    point: new Vector3(...point), outward: new Vector3(...outward).normalize(),
  }));
  const depth = brush.radiusMm * brush.strength * 0.0015 * (brush.mode === "raise" ? 1 : -1);
  const world = new Float64Array(points.length);
  for (let i = 0; i < points.length; i += 3) a.fromArray(points, i).applyMatrix4(matrix).toArray(world, i);
  // Reject a stroke that reaches an opposing wall or an adjacent shell at a sampled point.
  const ray = new Ray(), crossing = new Vector3();
  const clearance = Math.abs(depth) * 2;
  for (const sample of path) {
    ray.origin.copy(sample.point);
    ray.direction.copy(sample.outward).multiplyScalar(Math.sign(depth));
    for (const [i, j, k] of faces) {
      a.fromArray(world, i * 3);
      b.fromArray(world, j * 3);
      c.fromArray(world, k * 3);
      const hit = ray.intersectTriangle(a, b, c, false, crossing);
      if (!hit) continue;
      const distance = hit.distanceTo(ray.origin);
      if (distance > 0.0001 && distance < clearance) {
        throw new Error("The brush is too deep near another surface. Reduce brush strength or radius.");
      }
    }
  }
  const radiusSq = brush.radiusMm ** 2;
  for (let i = 0; i < points.length; i += 3) {
    a.fromArray(world, i);
    normal.fromArray(normals, i).applyMatrix3(normalMatrix).normalize();
    let nearest = radiusSq;
    let direction: Vector3 | undefined;
    for (const sample of path) {
      const distance = a.distanceToSquared(sample.point);
      if (distance >= nearest || normal.dot(sample.outward) <= 0.2) continue;
      nearest = distance;
      direction = sample.outward;
    }
    if (!direction) continue;
    const falloff = (1 - nearest / radiusSq) ** 2;
    delta.copy(direction).multiplyScalar(depth * falloff).applyMatrix3(worldToLocal);
    b.fromArray(points, i).add(delta).toArray(result, i);
  }
  if (result.every((value, index) => value === points[index])) return null;
  for (const face of faces) {
    faceNormal(points, face, normal);
    faceNormal(result, face, delta);
    if (normal.dot(delta) <= 0) throw new Error("This stroke would fold the surface. Reduce brush strength.");
  }
  return result;
}

export async function sculptSolidStroke(object: ObjectNode, mesh: MeshData | undefined, brush: SculptBrush, samples: SculptSample[]) {
  if (object.group || object.role === "hole" || object.locked || object.hidden) {
    throw new Error("Choose one visible, unlocked solid.");
  }
  const inRange = (value: number, { min, max }: { min: number; max: number }) => Number.isFinite(value) && value >= min && value <= max;
  if (!inRange(brush.radiusMm, sculptRadiusRange) || !inRange(brush.strength, sculptStrengthRange) ||
      (brush.mode !== "raise" && brush.mode !== "lower") || !samples.length || samples.length > sculptSampleLimit ||
      samples.some(({ point, outward }) => ![...point, ...outward].every(Number.isFinite) || Math.hypot(...outward) < 1e-8)) {
    throw new Error("Choose a valid brush radius, strength and surface stroke.");
  }
  const local = { ...object, transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } } satisfies ObjectNode;
  const source = trianglePositions(local, mesh);
  if (source.length / 9 > sculptTriangleLimit) throw new Error("Sculpting supports up to 100,000 triangles. Simplify the mesh first.");
  let data = topology(source);
  if (!closed(data)) throw new Error("Sculpting requires a closed solid. Check the mesh in Print Studio.");
  const api = await kernel();
  const original = toSolid(api, data);
  try {
    if (original.status() !== "NoError" || original.isEmpty() || !(original.volume() > 0)) {
      throw new Error("The selected mesh could not be verified as a closed solid.");
    }
    const originalShells = shellEulerCharacteristics(data);
    let points = deformStroke(data, object.transform, brush, samples);
    if (!points && data.faces.length * 64 <= sculptTriangleLimit) {
      // Subdivide a sparse surface when the brush falls between its vertices.
      const refined = original.refine(8);
      try { data = topology(solidTriangles(refined.getMesh())); }
      finally { refined.delete(); }
      if (closed(data)) points = deformStroke(data, object.transform, brush, samples);
    }
    if (!points) return null;
    const changed = topology(toTrianglePositions(points, data.faces));
    if (!closed(changed) || shellEulerCharacteristics(changed) !== originalShells) {
      throw new Error("This stroke would damage the mesh. Reduce brush strength.");
    }
    const result = toSolid(api, changed);
    try {
      const encoded = await encodeSolid(result, local);
      if (shellEulerCharacteristics(topology(encoded.mesh.positions)) !== originalShells) {
        throw new Error("The sculpted mesh did not retain its shells and holes.");
      }
      const translationMm = new Vector3(...encoded.centerMm).applyMatrix4(designMatrix(object.transform)).toArray();
      return { ...encoded, translationMm };
    } finally { result.delete(); }
  } finally { original.delete(); }
}

function shellEulerCharacteristics({ groups, faces }: Topology) {
  return groups.map(group => {
    const vertices = new Set<number>();
    for (const index of group) {
      for (const vertex of faces[index]) vertices.add(vertex);
    }
    // On each closed triangle shell, two faces share every edge.
    return vertices.size - group.length / 2;
  }).sort((a, b) => a - b).join(",");
}

function operandTopology(object: ObjectNode, mesh?: MeshData) {
  const matrix = objectMatrix(object.transform);
  const triangles = trianglePositions(object, mesh);
  const v = new Vector3();
  for (let i = 0; i < triangles.length; i += 3) {
    v.fromArray(triangles, i).applyMatrix4(matrix).toArray(triangles, i);
  }
  if (triangles.some(value => !Number.isFinite(value) || Math.abs(value) > maxCoordinate)) {
    throw new Error("Move or scale the objects within the supported model size first.");
  }
  const data = topology(triangles);
  if (!closed(data)) throw new Error(`${object.name} must be a closed solid. Inspect it in Print Studio first.`);
  return data;
}

function verifiedOperands(kernelInstance: Kernel, objects: ObjectNode[], meshes: Record<string, MeshData>, firstId?: number) {
  const solids: ReturnType<typeof toSolid>[] = [];
  try {
    for (const [index, object] of objects.entries()) {
      const data = operandTopology(object, object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined);
      const solid = toSolid(kernelInstance, data, firstId === undefined ? undefined : firstId + index);
      solids.push(solid);
      if (solid.status() !== "NoError" || solid.isEmpty() || !(solid.volume() > 0)) {
        throw new Error(`${object.name} could not be verified as a closed solid.`);
      }
    }
    return solids;
  } catch (error) {
    solids.reverse().forEach(solid => solid.delete());
    throw error;
  }
}

class SolidMeshPrecisionError extends Error {
  constructor() { super("The exported geometry failed the solid check."); }
}

function solidTriangles({ triVerts, vertProperties, numProp }: ReturnType<Solid["getMesh"]>) {
  const positions = new Float32Array(triVerts.length * 3);
  const point = new Vector3();
  triVerts.forEach((index, i) => point.fromArray(vertProperties, index * numProp).toArray(positions, i * 3));
  return positions;
}

async function hasBoundaryContact(result: Solid, data: Topology) {
  const { report } = data;
  if (!report.nonManifoldEdges || report.boundaryEdges || report.windingConflicts ||
      report.degenerateFaces || report.duplicateFaces) return false;
  const parts = result.decompose();
  try {
    if (parts.length < 2) return false;
    for (const part of parts) {
      if (part.volume() <= 0 || await solidStatus(topology(solidTriangles(part.getMesh()))) !== "solid") return false;
    }
    return true;
  } finally { parts.forEach(part => part.delete()); }
}

function shellGenera(solid: ReturnType<typeof toSolid>) {
  const shells = solid.decompose();
  try { return shells.map(shell => shell.genus()).sort((a, b) => a - b); }
  finally { shells.forEach(shell => shell.delete()); }
}

async function matchesTreatedTopology(original: ReturnType<typeof toSolid>, data: Topology) {
  if (!closed(data)) return false;
  const rebuilt = toSolid(await kernel(), data);
  try {
    if (rebuilt.status() !== "NoError" || rebuilt.isEmpty()) return false;
    const volume = original.volume();
    if (Math.abs(volume - rebuilt.volume()) > Math.max(1e-7, volume * 1e-4)) return false;
    const source = shellGenera(original), candidate = shellGenera(rebuilt);
    return source.length === candidate.length && source.every((value, index) => value === candidate[index]);
  } finally { rebuilt.delete(); }
}

async function encodeSolid(result: ReturnType<typeof toSolid>, reference: ObjectNode,
  groupFaces?: { firstId: number; members: ObjectNode[]; owners: number[] }, allowBoundaryContact = false, cleanDetailed = false) {
  if (result.status() !== "NoError" || result.isEmpty() || !(result.volume() > 0)) {
    throw new Error("This operation produced no usable solid. Try a different overlap.");
  }
  if (result.numTri() > inspectionTriangleLimit) throw new Error("The Boolean result is too detailed to verify.");
  const worldBounds = result.boundingBox();
  const center = new Vector3(...worldBounds.min).add(new Vector3(...worldBounds.max)).multiplyScalar(0.5);
  const local = cleanDetailed ? result.translate(-center.x, -center.y, -center.z) : undefined;
  const resultMesh = (() => {
    try { return (local ?? result).getMesh(); } finally { local?.delete(); }
  })();
  const { triVerts, runIndex, runOriginalID } = resultMesh;
  let positions = solidTriangles(resultMesh);
  const bounds = new Box3().setFromArray(positions);
  const centerMm = bounds.getCenter(new Vector3()).add(cleanDetailed ? center : new Vector3()).toArray();
  const dimensionsMm = bounds.getSize(new Vector3()).toArray();
  let retained: number[] | undefined;
  let stabilizedCoordinates = false;
  if (cleanDetailed) {
    const accepted: number[] = [];
    const volume = topology(positions, accepted);
    if (volume.report.degenerateFaces || volume.report.duplicateFaces || volume.report.boundaryEdges || volume.report.nonManifoldEdges) {
      if (volume.report.boundaryEdges || volume.report.nonManifoldEdges || volume.report.windingConflicts) {
        const stabilized = stabilizeTreatedSurface(positions);
        if (!stabilized) throw new SolidMeshPrecisionError();
        ({ retained, positions } = stabilized);
        stabilizedCoordinates = true;
      } else {
        retained = accepted;
        positions = toTrianglePositions(volume.points, volume.faces);
      }
    }
  }
  if (dimensionsMm.some(value => value < 0.001)) throw new Error("The result is below the supported model size.");
  const path = "result";
  const neutral: ObjectNode = { ...reference, source: { kind: "mesh", assetPath: path, dimensionsMm },
    transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const bytes = exportStl([neutral], { [path]: { positions, dimensionsMm } });
  if (groupFaces) {
    const faceMembers = new Uint8Array(triVerts.length / 3);
    runOriginalID.forEach((id, run) => {
      const memberIndex = groupFaces.owners[id - groupFaces.firstId];
      const member = groupFaces.members[memberIndex];
      if (!member || member.role === "hole") return;
      faceMembers.fill(memberIndex + 1, runIndex[run] / 3, runIndex[run + 1] / 3);
    });
    tagGroupFaces(bytes, retained ? Uint8Array.from(retained, index => faceMembers[index]) : faceMembers);
  }
  const mesh = parseStl(bytes);
  const data = topology(mesh.positions);
  const verified = stabilizedCoordinates ? await matchesTreatedTopology(result, data) : await solidStatus(data) === "solid";
  if (!verified && !(allowBoundaryContact && !stabilizedCoordinates && await hasBoundaryContact(result, data))) throw new SolidMeshPrecisionError();
  return { bytes, mesh, centerMm, volumeMm3: result.volume(), boundaryContact: !verified };
}

type Solid = ReturnType<typeof toSolid>;

function bundleBody(api: Kernel, operands: Solid[]) {
  const bounds = operands.map(operand => operand.boundingBox());
  const mayTouch = bounds.some((left, index) => bounds.slice(index + 1).some(right =>
    left.max.every((max, axis) => max >= right.min[axis] && right.max[axis] >= left.min[axis])));
  // Resolve shared faces and overlapping volume in the evaluated body. The original bundle members are retained.
  return mayTouch ? api.Manifold.union(operands) : api.Manifold.compose(operands);
}

function bundleOperands(object: ObjectNode): ObjectNode[] {
  if (object.group?.operation !== "bundle") return [object];
  return object.group.members.flatMap(member => bundleOperands(memberOnPlate(object, member)));
}

export async function buildSolidGroup(objects: ObjectNode[], meshes: Record<string, MeshData>,
  operation: GroupOperation = "union", finish?: SolidFinish) {
  if (operation !== "union" && operation !== "intersection" && operation !== "bundle") throw new Error("Unknown group operation.");
  if (operation === "bundle" && !finish) throw new Error("A treated bundle needs an editable edge treatment.");
  if (operation === "intersection" && (objects.length !== 2 || objects.some(object => object.role === "hole"))) {
    throw new Error("Intersect uses two solids or solid groups.");
  }
  if (objects.length < (finish && operation !== "bundle" ? 1 : 2) || objects.length > maxGroupMembers) {
    throw new Error("Choose 2 to 32 objects, including at least one solid or group.");
  }
  if (objects.some(object => groupDepth(object) >= maxGroupDepth)) {
    throw new Error(`Groups can be nested up to ${maxGroupDepth} levels.`);
  }
  const inputs: ObjectNode[] = [];
  const owners: number[] = [];
  objects.forEach((object, index) => {
    const operands = operation === "bundle" || objects.length === 1 ? [object] : bundleOperands(object);
    for (const operand of operands) { inputs.push(operand); owners.push(index); }
  });
  if (operation !== "bundle" && inputs.every(object => object.role === "hole")) {
    throw new Error("Choose 2 to 32 objects, including at least one solid or group.");
  }
  if (inputs.length > maxObjects) throw new Error("This operation has too many bundle members.");
  const kernelInstance = await kernel();
  const firstId = kernelInstance.Manifold.reserveIDs(inputs.length);
  const operands = verifiedOperands(kernelInstance, inputs, meshes, firstId);
  const groupFaces = { firstId, members: objects, owners };
  const resources: { delete(): void }[] = [...operands];
  const track = <T extends { delete(): void }>(value: T) => { resources.push(value); return value; };
  const encode = async (result: Solid, allowBoundaryContact = false) => {
    if (!finish) {
      try {
        return await encodeSolid(result, objects[0], groupFaces);
      } catch (error) {
        if (!(error instanceof SolidMeshPrecisionError)) throw error;
        // Faces that almost line up leave slivers that collapse in the Float32 STL. Merge them, then check again.
        try {
          return await encodeSolid(result, objects[0], groupFaces, false, true);
        } catch (retryError) {
          if (!(retryError instanceof SolidMeshPrecisionError)) throw retryError;
          return encodeSolid(track(result.setTolerance(0.01)), objects[0], groupFaces, false, true);
        }
      }
    }
    const rim = finish.outsideMm > 0.01 && (finish.edges === "top" || finish.edges === "bottom");
    let treated = finishSolid(kernelInstance, result, finish, track);
    try {
      return await encodeSolid(treated, objects[0], groupFaces, allowBoundaryContact);
    } catch (error) {
      if (!(error instanceof SolidMeshPrecisionError)) throw error;
      if (rim && result.numTri() <= rimSweepInputLimit) {
        // A slightly wider tip avoids near-collinear triangles on some coincident rim cuts.
        treated = finishSolid(kernelInstance, result, finish, track, 1);
      }
      // Slivers created by intersecting two detailed sampled surfaces may collapse in
      // the Float32 STL. Give the kernel a small additional tolerance before rechecking.
      if (result.numTri() > rimSweepInputLimit || finish.steps > priorFinishSteps) {
        try {
          return await encodeSolid(treated, objects[0], groupFaces, allowBoundaryContact, true);
        } catch (retryError) {
          if (!(retryError instanceof SolidMeshPrecisionError)) throw retryError;
          try {
            return await encodeSolid(track(treated.setTolerance(0.01)), objects[0], groupFaces, allowBoundaryContact, true);
          } catch (precisionError) {
            if (!(precisionError instanceof SolidMeshPrecisionError) || !rim || result.numTri() <= rimSweepInputLimit) throw precisionError;
            for (const bandReduction of [1, 2, 3, 4]) {
              const resampled = finishSolid(kernelInstance, result, finish, track, bandReduction);
              try {
                return await encodeSolid(resampled, objects[0], groupFaces, allowBoundaryContact, true);
              } catch (resampleError) {
                if (!(resampleError instanceof SolidMeshPrecisionError)) throw resampleError;
              }
            }
            throw precisionError;
          }
        }
      }
      if (!rim) throw error;
      return encodeSolid(treated, objects[0], groupFaces, allowBoundaryContact);
    }
  };
  try {
    if (operation === "bundle") return await encode(track(bundleBody(kernelInstance, operands)), true);
    const additions = operands.filter((_, index) => inputs[index].role !== "hole");
    const cutters = operands.filter((_, index) => inputs[index].role === "hole");
    const body = additions.length === 1 ? additions[0] : track(operation === "intersection"
      ? kernelInstance.Manifold.intersection(additions) : kernelInstance.Manifold.union(additions));
    if (operation === "intersection" && (body.isEmpty() || !(body.volume() > 0))) {
      throw new Error("Intersect needs a shared volume. Move or resize the solids so they overlap.");
    }
    if (!cutters.length) return await encode(body);
    return await encode(track(kernelInstance.Manifold.difference([body, ...cutters])));
  } finally { [...new Set(resources)].reverse().forEach(solid => solid.delete()); }
}
