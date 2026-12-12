// Edge treatment algorithms adapted for Design Studio from DabbleCAD v2.0.0.
// DabbleCAD is Copyright 2026 DJMcNewgent and licensed under Apache-2.0.
// See licenses/dabblecad-2.0.0.txt and the packaged third-party notices.
import type loadManifold from "manifold-3d";
import type { CrossSection, Manifold, Mat4 } from "manifold-3d";
import { Matrix4 } from "three";
import { priorFinishSteps, type SolidFinish } from "../create/solid-finish";

type Kernel = Awaited<ReturnType<typeof loadManifold>>;
type Track = <T extends Manifold | CrossSection>(value: T) => T;

export const rimSweepInputLimit = 1200;
const maxSweepFacePairs = 12_000_000;
const sweepToleranceMm = 0.005;

function sweep(api: Kernel, solid: Manifold, tool: Manifold, track: Track, erode = false) {
  // The Minkowski sum of convex bodies is the hull of the vertex sums. This avoids
  // constructing intersections between individual faces of a dense convex operand.
  if (!erode && solid.numTri() > 6000 && solid.numVert() * tool.numVert() <= 300_000) {
    const hull = track(solid.hull());
    const volume = solid.volume();
    if (Math.abs(hull.volume() - volume) < Math.max(1e-7, volume * 1e-5)) {
      const translations = tool.getMesh();
      const copies: Manifold[] = [];
      for (let i = 0; i < translations.vertProperties.length; i += translations.numProp) {
        copies.push(track(hull.translate(translations.vertProperties[i], translations.vertProperties[i + 1], translations.vertProperties[i + 2])));
      }
      return track(api.Manifold.hull(copies));
    }
  }
  if (solid.numTri() * tool.numTri() > maxSweepFacePairs) {
    solid = track(solid.simplify(sweepToleranceMm));
    tool = track(tool.simplify(sweepToleranceMm));
    if (solid.numTri() * tool.numTri() > maxSweepFacePairs) {
      throw new Error("This treatment exceeds the geometry budget. Use fewer treatment steps or a simpler input.");
    }
  }
  return track(erode ? solid.minkowskiDifference(tool) : solid.minkowskiSum(tool));
}

export function finishSolid(api: Kernel, input: Manifold, finish: SolidFinish, track: Track, rimRetry = 0): Manifold {
  if (finish.insideMm <= 0.01 && finish.outsideMm <= 0.01) return input;
  if (input.isEmpty() || input.status() !== "NoError") throw new Error("Edge treatments need a closed solid.");
  const inverse = new Matrix4().fromArray(finish.frame).invert().toArray() as Mat4;
  let solid = track(input.transform(inverse));
  const bevel = finish.style === "bevel", steps = finish.steps;
  const scale = bevel ? 4 : steps * 4;
  if (finish.insideMm > 0.01) {
    // Use a coarser sampling of the same ball for costly closing sweeps. Keep a
    // 0.01 mm circular chord target and use the same tool for dilation and erosion.
    const chordSegments = 4 * Math.ceil(Math.PI / (4 * Math.acos(1 - 0.01 / finish.insideMm)));
    const ballSegments = solid.numTri() * scale * scale / 2 > 350_000
      ? Math.min(scale, Math.max(12, chordSegments)) : scale;
    const ball = track(api.Manifold.sphere(finish.insideMm, ballSegments));
    const expanded = track(sweep(api, solid, ball, track).simplify(sweepToleranceMm));
    solid = track(sweep(api, expanded, ball, track, true).simplify(sweepToleranceMm));
  }
  if (finish.outsideMm > 0.01) {
    const { min, max } = solid.boundingBox();
    const w = max[0] - min[0], d = max[1] - min[1], h = max[2] - min[2];
    const room = finish.edges === "all" ? Math.min(w, d, h) / 2 :
      finish.edges === "sides" ? Math.min(w, d) / 2 : Math.min(w / 2, d / 2, h);
    const radius = Math.min(finish.outsideMm, room - 0.05);
    if (radius > 0.01) {
      const edges = finish.edges;
      if (edges === "top") solid = finishRim(api, solid, radius, bevel, steps, track, rimRetry);
      else if (edges === "bottom") {
        const flipped = track(solid.mirror([0, 0, 1]));
        solid = track(finishRim(api, flipped, radius, bevel, steps, track, rimRetry).mirror([0, 0, 1]));
      } else if (edges === "sides") {
        solid = roundUpright(api, solid, radius, bevel, steps, track) ??
          shrinkAndRound(api, solid, radius, "sides", scale, track);
      } else solid = shrinkAndRound(api, solid, radius, edges, scale, track);
    }
  }
  return track(track(solid.transform(finish.frame)).setTolerance(0.001));
}

function shrinkAndRound(api: Kernel, solid: Manifold, radius: number,
  region: "all" | "sides" | "upper", segments: number, track: Track) {
  const { min, max } = solid.boundingBox();
  const [width, depth, height] = max.map((entry, i) => entry - min[i]);
  const zGrowth = region === "upper" ? radius : region === "sides" ? Math.min(height / 2, 0.02) : 2 * radius;
  const [x, y, z] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, region === "all" ? (min[2] + max[2]) / 2 : min[2]];
  const core = track(track(track(solid.translate(-x, -y, -z))
    .scale([(width - 2 * radius) / width, (depth - 2 * radius) / depth, (height - zGrowth) / height])).translate(x, y, z));
  let tool: Manifold;
  if (region === "sides") tool = track(api.Manifold.cylinder(zGrowth, radius, radius, segments));
  else {
    tool = track(api.Manifold.sphere(radius, segments));
    if (region === "upper") tool = track(tool.trimByPlane([0, 0, 1], 0));
  }
  return sweep(api, core, tool, track);
}

function roundUpright(api: Kernel, solid: Manifold, radius: number, bevel: boolean, steps: number, track: Track) {
  const { min, max } = solid.boundingBox(), height = max[2] - min[2];
  const footprint = track(solid.project());
  if (solid.volume() < 0.8 * footprint.area() * height) return;
  const outerContours = footprint.toPolygons().filter(contour =>
    contour.reduce((total, [x, y], i) => {
      const next = contour[(i + 1) % contour.length];
      return total + x * next[1] - y * next[0];
    }, 0) > 0);
  if (!outerContours.length) return;
  const outline = track(new api.CrossSection(outerContours, "Positive"));
  const distance = bevel ? radius * 1.7 : radius;
  const inset = track(outline.offset(-distance, "Round", 2, 4 * steps));
  const opened = track(inset.offset(distance, bevel ? "Square" : "Round", 2, 4 * steps));
  const removed = track(outline.subtract(opened));
  const tip = distance / 4;
  const thinMask = track(track(removed.offset(-tip, "Round", 2, 16)).offset(tip * 1.05, "Round", 2, 16));
  const thin = track(thinMask.intersect(removed));
  const mask = thin.isEmpty() ? opened : track(opened.add(thin));
  if (mask.isEmpty()) return;
  const prism = track(track(mask.extrude(height + 2)).translate(0, 0, min[2] - 1));
  return track(solid.intersect(prism));
}

function finishRim(api: Kernel, solid: Manifold, radius: number, bevel: boolean, steps: number, track: Track, retry: number) {
  return solid.numTri() > rimSweepInputLimit
    ? sliceRim(api, solid, radius, bevel, steps, track, retry)
    : roundRim(api, solid, radius, bevel, steps, track, retry ? 0.005 : 0.001);
}

// For dense bodies, use local section offsets instead of sweeping every triangle of a thin
// exterior slab past the tool. Sample the quarter circle by angle, including the rim itself.
function sliceRim(api: Kernel, solid: Manifold, radius: number, bevel: boolean, steps: number, track: Track, retry: number) {
  const { min, max } = solid.boundingBox();
  const minBandMm = Math.min(radius / 16, 0.001);
  const angularLimit = Math.floor(Math.PI / (2 * Math.acos(1 - minBandMm / radius)));
  const bands = bevel ? Math.max(12, Math.min(48, steps)) : Math.max(8, Math.min(48, steps, angularLimit));
  // Move the section planes off coincident source edges on a precision retry.
  const layers = Math.max(4, bands - retry);
  const arcSegments = Math.max(12, Math.min(96, steps * 4));
  const padding = radius + 1;
  const [x, y] = [min[0] - padding, min[1] - padding];
  const rectangle = track(track(api.CrossSection.square([
    max[0] - min[0] + 2 * padding, max[1] - min[1] + 2 * padding,
  ])).translate(x, y));
  const cuts: Manifold[] = [];
  const rise = (position: number) => bevel ? position : Math.sin(position * Math.PI / 2);
  for (let i = 0; i < layers; i++) {
    const lower = max[2] - radius * (1 - rise(i / layers));
    const upper = max[2] - radius * (1 - rise((i + 1) / layers));
    const fraction = i + 1 === layers ? 1 : (i + 0.5) / layers;
    const inset = radius * (bevel ? fraction : 1 - Math.cos(fraction * Math.PI / 2));
    const section = track(solid.slice(lower + (upper - lower) * (retry % 2 ? 0.45 : 0.5)));
    if (section.isEmpty()) continue;
    const insetSection = track(section.offset(-inset, bevel ? "Square" : "Round", 2, arcSegments));
    const mask = track(rectangle.subtract(insetSection));
    cuts.push(track(track(mask.extrude(upper - lower + (i + 1 === layers ? 0.005 : 0))).translate(0, 0, lower)));
  }
  if (!cuts.length) return solid;
  return track(track(solid.subtract(track(api.Manifold.union(cuts)))).simplify(sweepToleranceMm));
}

function roundRim(api: Kernel, solid: Manifold, radius: number, bevel: boolean, steps: number, track: Track, tipMm: number) {
  // DabbleCAD caps general rim sampling at twelve depth bands and 48 radial segments.
  const { min, max } = solid.boundingBox(), layers = bevel ? 1 : Math.min(priorFinishSteps, steps);
  const height = radius / layers, padding = radius + 1;
  const inset = (level: number) => {
    const remaining = Math.max(0, radius - level * height);
    return bevel ? remaining : radius - Math.sqrt(radius * radius - remaining * remaining);
  };
  const cutters: Manifold[] = [];
  for (let i = 0; i < layers; i++) {
    const blank = track(api.Manifold.cube([max[0] - min[0] + 2 * padding, max[1] - min[1] + 2 * padding, Math.min(0.02, height / 5)]));
    const slab = track(blank.translate(min[0] - padding, min[1] - padding, max[2] - (i + 1) * height));
    const outside = track(slab.subtract(solid));
    if (outside.isEmpty()) continue;
    const tool = track(api.Manifold.cylinder(height, Math.max(tipMm, inset(i + 1)), Math.max(tipMm, inset(i)),
      bevel ? 8 : Math.min(48, Math.max(12, 4 * steps))));
    cutters.push(sweep(api, outside, tool, track));
  }
  if (!cutters.length) return solid;
  const cuts = cutters.length === 1 ? cutters[0] : track(api.Manifold.union(cutters));
  return track(track(solid.subtract(cuts)).simplify(0.02));
}
