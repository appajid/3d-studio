import { BufferGeometry, Float32BufferAttribute, Vector2, Vector3 } from "three";
import { bracketSketch, gearAngle, gearOutline, partDimensions, type Part } from "../create/parts";
import { cutoutPoints, type Point2 } from "../create/sketch";
import { extrusionGeometry, profileGeometry } from "./extrusion";
import { revolveGeometry } from "./revolve";
import { gridBaseGeometry, gridBinGeometry } from "./grid-storage";
import { hingeLeafGeometry, hingePinGeometry } from "./hinge";
import { snapClipGeometry, wallHookGeometry } from "./hook-clip";
import type { Vec3 } from "../create/design";

const segments = 96;
const circle = (radius: number, angle: number): Point2 => [radius * Math.cos(angle), radius * Math.sin(angle)];
const circularRing = (radius: number, z: number): Vec3[] => Array.from({ length: segments }, (_, index) =>
  [...circle(radius, index * 2 * Math.PI / segments), z]);
function rectangularRing(width: number, length: number, z: number): Vec3[] {
  const x = width / 2, y = length / 2;
  return [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
}

// Rings follow the cross section of the wall. Outward winding follows the ring order.
function ringGeometry(rings: Vec3[][], height: number, cap: boolean) {
  const count = rings[0].length;
  const positions = rings.flatMap(ring => ring.flatMap(([x, y, z]) => [x, y, z - height / 2]));
  const indices: number[] = [];
  const steps = cap ? rings.length - 1 : rings.length;
  for (let i = 0; i < steps; i++) {
    const from = i * count, to = ((i + 1) % rings.length) * count;
    for (let j = 0; j < count; j++) {
      const next = (j + 1) % count;
      indices.push(from + j, from + next, to + next, from + j, to + next, to + j);
    }
  }
  if (cap) {
    const end = (rings.length - 1) * count;
    const bottom = positions.length / 3, top = bottom + 1;
    positions.push(0, 0, rings[0][0][2] - height / 2, 0, 0, rings.at(-1)![0][2] - height / 2);
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      indices.push(bottom, next, i, top, end + i, end + next);
    }
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  geometry.dispose();
  return flat;
}

function hexRing(flats: number, z: number): Vec3[] {
  return Array.from({ length: segments }, (_, index) => {
    const angle = index * 2 * Math.PI / segments;
    const relative = (index % (segments / 6)) * 2 * Math.PI / segments;
    return [...circle(flats / (2 * Math.cos(Math.min(relative, Math.PI / 3 - relative))), angle), z];
  });
}

function threadRings(p: Part["values"], kind: "rod" | "bolt" | "nut") {
  const sections = Math.ceil(p.length / p.pitch * 48);
  const radius = p.diameter / 2;
  return Array.from({ length: sections + 1 }, (_, layer) => {
    const z = layer * p.length / sections;
    const endLead = Math.min(1, (p.length - z) / (p.pitch / 2));
    return Array.from({ length: segments }, (_, index): Vec3 => {
      const turns = z / p.pitch - index / segments;
      const distance = Math.abs(turns - Math.round(turns));
      const crest = 1 - Math.max(0, Math.min(1, (distance - 0.07) / 0.29));
      let r = radius - p.depth * (1 - crest);
      if (kind === "bolt") r = radius - p.depth * (1 - crest * endLead);
      if (kind === "nut") {
        const lead = Math.min(endLead, z / (p.pitch / 2));
        r = radius + p.clearance - p.depth * (1 - crest) * lead;
      }
      return [...circle(r, index * 2 * Math.PI / segments), z + (kind === "bolt" ? p.headHeight : 0)];
    });
  });
}

export function partGeometry({ kind, values: p }: Part) {
  if (kind === "hingeLeafA" || kind === "hingeLeafB") return hingeLeafGeometry(p, kind === "hingeLeafA" ? 0 : 1);
  if (kind === "hingePin") return hingePinGeometry(p);
  if (kind === "gridBin") return gridBinGeometry(p);
  if (kind === "gridBase") return gridBaseGeometry(p);
  if (kind === "wallHook") return wallHookGeometry(p);
  if (kind === "snapClip") return snapClipGeometry(p);
  if (kind === "bracket") return extrusionGeometry(bracketSketch({ kind, values: p }));
  if (kind === "enclosure" || kind === "bin") {
    const ring = (z: number, inset = 0) => rectangularRing(p.width - 2 * inset, p.length - 2 * inset, z);
    return ringGeometry([ring(0), ring(p.height), ring(p.height, p.wall), ring(p.floor, p.wall)], p.height, true);
  }
  if (kind === "lid") {
    const inset = p.wall + p.clearance;
    const ring = (z: number, margin = 0) => rectangularRing(p.width - 2 * margin, p.length - 2 * margin, z);
    return ringGeometry([ring(0), ring(p.cap), ring(p.cap, inset), ring(p.cap + p.lip, inset)], p.cap + p.lip, true);
  }
  if (kind === "pulley") {
    const r = p.diameter / 2, bore = p.bore / 2, h = p.depth;
    return ringGeometry([circularRing(r, 0), circularRing(r, 0.17*h), circularRing(r - p.groove, 0.45*h),
      circularRing(r - p.groove, 0.55*h), circularRing(r, 0.83*h), circularRing(r, h),
      circularRing(bore, h), circularRing(bore, 0)], h, false);
  }
  if (kind === "standoff") {
    const radius = p.diameter / 2, bore = p.bore / 2, height = p.depth;
    return ringGeometry([circularRing(radius, 0), circularRing(radius, height),
      circularRing(bore, height), circularRing(bore, 0)], height, false);
  }
  if (kind === "knob") {
    const outerCount = p.flutes * 16;
    const rim = Array.from({ length: outerCount }, (_, index): Point2 => {
      const turn = index / outerCount;
      return circle(p.diameter * (0.46 + 0.04 * Math.cos(2 * Math.PI * p.flutes * turn)), 2 * Math.PI * turn);
    });
    const scaleX = p.diameter / (2 * Math.max(...rim.map(([x]) => Math.abs(x))));
    const scaleY = p.diameter / (2 * Math.max(...rim.map(([, y]) => Math.abs(y))));
    const shaft = Array.from({ length: 48 }, (_, i) => circle(p.bore / 2, i * Math.PI / 24 + 0.037));
    return profileGeometry(rim.map(([x, y]) => [x * scaleX, y * scaleY]), [shaft], p.depth, [0, 0]);
  }
  if (kind === "countersink" || kind === "counterbore") {
    const head = p.diameter / 2, shaft = p.bore / 2;
    const shoulder: Point2[] = kind === "counterbore" ? [[head, p.depth - p.recess]] : [];
    return revolveGeometry({ sweep: 360, profile: [[0, 0], [shaft, 0], [shaft, p.depth - p.recess],
      ...shoulder, [head, p.depth], [0, p.depth]] });
  }
  if (kind === "honeycomb") {
    const [width, height] = partDimensions({ kind, values: p });
    const pitch = p.cell + p.web, radius = p.cell / Math.sqrt(3);
    const holes = Array.from({ length: p.rows }, (_, row) => Array.from({ length: p.columns }, (_, column) => {
      const x = (column + row % 2 / 2) * pitch + p.rim + p.cell / 2 - width / 2;
      const y = row * pitch * Math.sqrt(3) / 2 + radius + p.rim - height / 2;
      return Array.from({ length: 6 }, (_, index): Point2 => {
        const [px, py] = circle(radius, index * Math.PI / 3 + Math.PI / 6);
        return [x + px, y + py];
      });
    })).flat();
    const pivot = new Vector2();
    const rotate = (loop: Point2[]) => loop.map(([x, y]) => new Vector2(x, y).rotateAround(pivot, 0.174).toArray());
    const border = rectangularRing(width, height, 0).map(([x, y]): Point2 => [x, y]);
    return profileGeometry(rotate(border), holes.map(rotate), p.depth, [0, 0], true).rotateZ(-0.174);
  }
  if (kind === "cableClip") {
    const inner = p.bore / 2, outer = inner + p.wall;
    const start = Math.PI / 2 + p.opening * Math.PI / 360;
    const sweep = 2 * Math.PI - p.opening * Math.PI / 180;
    const arc = (radius: number) => Array.from({ length: 97 }, (_, i) => circle(radius, start + i * sweep / 96));
    const clip = profileGeometry([...arc(outer), ...arc(inner).reverse()], [], p.depth, [0, 0]);
    clip.computeBoundingBox();
    const y = clip.boundingBox!.getCenter(new Vector3()).y;
    return clip.translate(0, -y, 0);
  }
  if (kind === "rod") return ringGeometry(threadRings(p, kind), p.length, true);
  if (kind === "bolt") {
    return ringGeometry([hexRing(p.flats, 0), hexRing(p.flats, p.headHeight), ...threadRings(p, kind)],
      p.headHeight + p.length, true);
  }
  if (kind === "nut") {
    return ringGeometry([hexRing(p.flats, 0), hexRing(p.flats, p.length), ...threadRings(p, kind).reverse()], p.length, false);
  }
  if (kind === "gear") {
    const points = gearOutline(p);
    const x = points.map(point => point[0]), y = points.map(point => point[1]);
    const center: Point2 = [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2];
    return profileGeometry(points, [cutoutPoints({ kind: "circle", center: [0, 0], diameter: p.bore })], p.depth, center);
  }
  const pitch = Math.PI * p.module;
  const length = pitch * p.teeth;
  const root = p.backing, top = root + 2.25 * p.module;
  const pitchHalf = pitch / 4 - p.clearance;
  const flank = Math.tan(gearAngle);
  const halfBase = pitchHalf + 1.25 * p.module * flank, halfTip = pitchHalf - p.module * flank;
  const teeth = Array.from({ length: p.teeth }, (_, i): Point2[] => {
    const middle = (p.teeth - i - 0.5) * pitch;
    return [[middle + halfBase, root], [middle + halfTip, top],
      [middle - halfTip, top], [middle - halfBase, root]];
  }).flat();
  return profileGeometry([[0, 0], [length, 0], [length, root], ...teeth, [0, root]], [], p.depth, [length / 2, top / 2]);
}
