import { strToU8, zipSync } from "fflate";
import type { Vec3 } from "../create/design";
import { printPlateFiles } from "./model";

export function encodePrusaPlate(parts: Uint8Array[], bounds: Vec3, assignments: number[]) {
  const files = printPlateFiles(parts, bounds, undefined, undefined, true);
  const configuration = parts.map((bytes, index) => {
    const triangles = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
    return `<object id="${index + 1}" instances_count="1"><metadata type="object" key="extruder" value="${assignments[index] + 1}"/>` +
      `<volume firstid="0" lastid="${triangles - 1}"><metadata type="volume" key="volume_type" value="ModelPart"/></volume></object>`;
  }).join("");
  return zipSync(Object.fromEntries(Object.entries({
    ...files, "Metadata/Slic3r_PE_model.config": `<config>${configuration}</config>`,
  }).map(([name, value]) => [name, strToU8(value)])), { level: 1 });
}
