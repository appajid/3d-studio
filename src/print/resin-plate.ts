import { strToU8, zipSync } from "fflate";
import { Box3, Triangle, Vector3 } from "three";
import type { Vec3 } from "../create/design";
import { printPlateFiles } from "./model";
import type { ResinDrain } from "./resin-hollowing";

const drainMember = "Metadata/Slic3r_PE_sla_drain_holes.txt";

function drainData(bytes: Uint8Array, drains: ResinDrain[], part: number) {
  const mesh = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bounds = new Box3();
  const triangle = new Triangle();
  const closest = new Vector3(), normal = new Vector3();
  const holes = drains.map(hole => ({
    hole, point: new Vector3(...hole.point), inward: new Vector3(...hole.inward).normalize(), onSurface: false,
  }));
  for (let at = 84; at < bytes.length; at += 50) {
    const vertices = [triangle.a, triangle.b, triangle.c];
    for (let index = 0; index < 3; index++) {
      const start = at + 12 + index * 12;
      const vertex = vertices[index].set(mesh.getFloat32(start, true), mesh.getFloat32(start + 4, true), mesh.getFloat32(start + 8, true));
      bounds.expandByPoint(vertex);
    }
    for (const item of holes) {
      if (item.onSurface) continue;
      triangle.closestPointToPoint(item.point, closest);
      if (closest.distanceToSquared(item.point) <= 0.0004 && triangle.getNormal(normal).dot(item.inward) <= -0.98) {
        item.onSurface = true;
      }
    }
  }
  const center = bounds.getCenter(new Vector3());
  return holes.map(({ hole, point, inward, onSurface }) => {
    if (!onSurface) throw new Error(`A drain hole on model ${part + 1} is off the surface. Place it again.`);
    // PrusaSlicer centers a single-volume object when importing this 3MF. The v1
    // metadata stores the point 1 mm outside the wall and adds 1 mm to its depth.
    const entry = point.sub(center).sub(inward);
    return [...entry.toArray(), ...inward.toArray(), hole.diameterMm / 2, hole.depthMm + 1]
      .map(number => Number(number.toFixed(6))).join(" ");
  }).join(" ");
}

export function encodeResinPlate(parts: Uint8Array[], bounds: Vec3, offset: [number, number], drains: ResinDrain[]) {
  const files: Record<string, string> = printPlateFiles(parts, bounds, { offset });
  const rows = parts.flatMap((bytes, index) => {
    const holes = drains.filter(hole => hole.part === index);
    return holes.length ? [`object_id=${index + 1}|${drainData(bytes, holes, index)}`] : [];
  });
  if (rows.length) files[drainMember] = `drain_holes_format_version=1\n${rows.join("\n")}`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])), { level: 1 });
}
