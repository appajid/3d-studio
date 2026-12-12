import { BufferGeometry, Float32BufferAttribute } from "three";
import { gridBinWidthMm, gridFootHeightMm, gridLipHeightMm, gridPitchMm, partDimensions, type Part } from "../create/parts";
import type { Point2 } from "../create/sketch";
import { profileGeometry } from "./extrusion";

const binCornerMm = 3.75;
const lipClearanceMm = 0.15;
const magnetPocketRadiusMm = 3.2;
const magnetPocketDepthMm = 2.2;
const magnetCenterOffsetMm = 13;
// Heights and insets are measured from the bottom and top footprint of the foot.
const footLevels = [
  { z: 0, inset: 2.95 },
  { z: 0.8, inset: 2.15 },
  { z: 2.6, inset: 2.15 },
  { z: gridFootHeightMm, inset: 0 },
];

function roundedRectangle(width: number, depth: number, radius: number, [x, y]: Point2): Point2[] {
  const dx = width / 2 - radius;
  const dy = depth / 2 - radius;
  const corners: Point2[] = [[dx, dy], [-dx, dy], [-dx, -dy], [dx, -dy]];
  const segments = 6;
  return corners.flatMap(([cx, cy], corner) => Array.from({ length: segments + 1 }, (_, step): Point2 => {
    const angle = (corner + step / segments) * Math.PI / 2;
    return [x + cx + radius * Math.cos(angle), y + cy + radius * Math.sin(angle)];
  }));
}

function footOutline(inset: number, clearance: number, center: Point2) {
  const width = gridBinWidthMm + 2 * (clearance - inset);
  return roundedRectangle(width, width, binCornerMm - inset + clearance, center);
}

function appendWall(positions: number[], from: Point2[], to: Point2[], z0: number, z1: number) {
  from.forEach((point, i) => {
    const j = (i + 1) % from.length;
    positions.push(...point, z0, ...from[j], z0, ...to[j], z1, ...point, z0, ...to[j], z1, ...to[i], z1);
  });
}

function appendCap(positions: number[], outline: Point2[], holes: Point2[][], z: number, top: boolean) {
  const cap = profileGeometry(outline, holes, 2, [0, 0], true);
  const vertices = cap.getAttribute("position");
  const face = top ? 1 : -1;
  for (let i = 0; i < vertices.count; i += 3) {
    if (vertices.getZ(i) !== face || vertices.getZ(i + 1) !== face || vertices.getZ(i + 2) !== face) continue;
    positions.push(vertices.getX(i), vertices.getY(i), z,
      vertices.getX(i + 1), vertices.getY(i + 1), z, vertices.getX(i + 2), vertices.getY(i + 2), z);
  }
  cap.dispose();
}

function appendFootBottom(positions: number[], outline: Point2[], [x, y]: Point2, magnets: boolean) {
  const holes: Point2[][] = [];
  if (magnets) {
    for (const dx of [-magnetCenterOffsetMm, magnetCenterOffsetMm]) {
      for (const dy of [-magnetCenterOffsetMm, magnetCenterOffsetMm]) {
        const pocket = Array.from({ length: 32 }, (_, i): Point2 => {
          const angle = i * Math.PI / 16;
          return [x + dx + magnetPocketRadiusMm * Math.cos(angle), y + dy + magnetPocketRadiusMm * Math.sin(angle)];
        });
        appendWall(positions, pocket, pocket, magnetPocketDepthMm, 0);
        appendCap(positions, pocket, [], magnetPocketDepthMm, false);
        holes.push(pocket);
      }
    }
  }
  appendCap(positions, outline, holes, 0, false);
}

function centeredGeometry(positions: number[], height: number) {
  for (let i = 2; i < positions.length; i += 3) positions[i] -= height / 2;
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function cellCenters(columns: number, rows: number): Point2[] {
  const centers: Point2[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      centers.push([(column - (columns - 1) / 2) * gridPitchMm, (row - (rows - 1) / 2) * gridPitchMm]);
    }
  }
  return centers;
}

export function gridBinGeometry(p: Part["values"]) {
  const [width, depth, height] = partDimensions({ kind: "gridBin", values: p });
  const outer = roundedRectangle(width, depth, binCornerMm, [0, 0]);
  const insetOutline = (inset: number) =>
    roundedRectangle(width - 2 * inset, depth - 2 * inset, Math.max(0.4, binCornerMm - inset), [0, 0]);
  const inside = insetOutline(p.wall);
  const floorZ = gridFootHeightMm + p.floor;
  const positions: number[] = [];
  const centers = cellCenters(p.columns ?? 1, p.rows ?? 1);
  const multiCell = centers.length > 1;
  const joins: Point2[][] = [];
  for (const center of centers) {
    // Leave a shoulder around every foot on the underside of a multi-cell bin.
    // The single-cell outline meets the body directly and retains its original profile.
    const rings = footLevels.map(({ inset, z }) =>
      footOutline(multiCell && z === gridFootHeightMm ? 0.15 : inset, 0, center));
    for (let i = 1; i < rings.length; i++) {
      appendWall(positions, rings[i - 1], rings[i], footLevels[i - 1].z, footLevels[i].z);
    }
    appendFootBottom(positions, rings[0], center, p.magnetRecesses === 1);
    joins.push(rings[rings.length - 1]);
  }
  if (multiCell) appendCap(positions, outer, joins, gridFootHeightMm, false);
  appendWall(positions, outer, outer, gridFootHeightMm, height);
  let opening = inside;
  let insideTop = height;
  if (p.stackingLip) {
    const seatZ = height - gridLipHeightMm;
    const entryInset = gridFootHeightMm - gridLipHeightMm;
    const levels = [...footLevels.slice(0, -1), { z: gridLipHeightMm, inset: entryInset }];
    const lipRings = levels.map(({ inset }) => insetOutline(inset - lipClearanceMm));
    opening = lipRings[lipRings.length - 1];
    for (let i = 1; i < levels.length; i++) {
      appendWall(positions, lipRings[i], lipRings[i - 1], seatZ + levels[i].z, seatZ + levels[i - 1].z);
    }
    const seatInset = levels[0].inset - lipClearanceMm;
    insideTop = seatZ - Math.min((seatZ - floorZ) / 2, Math.max(1, Math.abs(p.wall - seatInset)));
    appendWall(positions, lipRings[0], inside, seatZ, insideTop);
  }
  appendWall(positions, inside, inside, insideTop, floorZ);
  appendCap(positions, outer, [opening], height, true);
  appendCap(positions, inside, [], floorZ, true);
  return centeredGeometry(positions, height);
}

export function gridBaseGeometry(p: Part["values"]) {
  const outer = roundedRectangle(p.columns * gridPitchMm, p.rows * gridPitchMm, binCornerMm, [0, 0]);
  const positions: number[] = [];
  const bottom: Point2[][] = [], top: Point2[][] = [];
  for (const center of cellCenters(p.columns, p.rows)) {
    const rings = footLevels.map(({ inset }) => footOutline(inset, p.clearance, center));
    bottom.push(rings[0]);
    top.push(rings[rings.length - 1]);
    for (let i = 1; i < rings.length; i++) {
      appendWall(positions, rings[i], rings[i - 1], footLevels[i].z, footLevels[i - 1].z);
    }
  }
  appendWall(positions, outer, outer, 0, gridFootHeightMm);
  appendCap(positions, outer, bottom, 0, false);
  appendCap(positions, outer, top, gridFootHeightMm, true);
  return centeredGeometry(positions, gridFootHeightMm);
}
