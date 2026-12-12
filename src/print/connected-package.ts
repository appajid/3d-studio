import type { SurfaceColors } from "./surface-paint";
import type { ObjectTuning } from "./object-tuning";
import { meshHeight, slopeLayerProfile } from "./layer-profile";
import { localBambuModels, type LocalBambuModel } from "../printer/bambu-models";
import type { FilamentChannel } from "./filaments";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { maxGcodeBytes } from "./preview";

import type { Vec3 } from "../create/design";
import { printPlateFiles } from "./model";
import { plateThumbnails } from "./plate-thumbnail";
import { orcaVersion } from "./setup";

export const maxConnectedPackageBytes = 120 * 1024 * 1024;

// OrcaSlicer can reuse plate artwork embedded in an input 3MF. This avoids requiring
// an OpenGL thumbnail window. OrcaSlicer still creates the final sliced archive.
type SpatialTuning = { settings: (ObjectTuning | undefined)[]; layerHeight: number; adaptiveFirstHeight?: number };
export function encodeConnectedPrintPlate(parts: Uint8Array[], bounds: Vec3, exclusions: string[], objectColors?: FilamentChannel[], machineBounds = bounds, spatial?: SpatialTuning, paint?: (SurfaceColors | undefined)[]) {
  const files = printPlateFiles(parts, bounds, undefined, paint);
  const thumbnails = plateThumbnails(parts, bounds);
  const images = {
    thumbnail_file: "Metadata/plate_1.png",
    thumbnail_no_light_file: "Metadata/plate_no_light_1.png",
    top_file: "Metadata/top_1.png",
    pick_file: "Metadata/pick_1.png",
  };
  const meta = (key: string, value: string | number) => `<metadata key="${key}" value="${value}"/>`;
  const instances = parts.map((_, index) => {
    const id = index + 1;
    return `<model_instance>${meta("object_id", id)}${meta("instance_id", 0)}${meta("identify_id", id)}</model_instance>`;
  }).join("");
  const objects = parts.map((_, index) => {
    const tool = objectColors?.[index];
    const tuning = spatial?.settings[index];
    const fields = [tool !== undefined ? meta("extruder", tool + 1) : "",
      tuning?.walls !== undefined ? meta("wall_loops", tuning.walls) : "",
      tuning?.infill !== undefined ? meta("sparse_infill_density", `${tuning.infill}%`) : ""].join("");
    return fields ? `<object id="${index + 1}">${fields}</object>` : "";
  }).join("");
  const ranges = spatial?.settings.map((tuning, index) => {
    const band = tuning?.band;
    if (!band) return "";
    if (band.to > meshHeight(parts[index]) + 0.005) throw new Error(`Object ${index + 1}: the modifier extends above the object.`);
    return `<object id="${index + 1}"><range min_z="${band.from}" max_z="${band.to}"><option opt_key="layer_height">${spatial.layerHeight}</option><option opt_key="sparse_infill_density">${band.infill}%</option></range></object>`;
  }).join("");
  const adaptive = spatial?.adaptiveFirstHeight === undefined ? undefined :
    `object_id=1|${slopeLayerProfile(parts[0], spatial.layerHeight, spatial.adaptiveFirstHeight)}\n`;
  const plate = `<config>${objects}<plate>${meta("plater_id", 1)}${Object.entries(images)
    .map(([key, value]) => meta(key, value)).join("")}${instances}</plate></config>`;
  const contentTypes = files["[Content_Types].xml"].replace("</Types>",
    '<Default Extension="png" ContentType="image/png"/><Default Extension="config" ContentType="application/xml"/></Types>');
  const model = files["3D/3dmodel.model"]
    .replace("<model ", '<model xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" ')
    .replace("<resources>", '<metadata name="Application">3D Studio</metadata>' +
      `<metadata name="OrcaSlicer">${orcaVersion}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>`);
  // Match the validated machine preset so Orca does not translate the plate as a bed migration.
  const [width, depth, height] = machineBounds;
  const bed = JSON.stringify({ printable_area: ["0x0", `${width}x0`, `${width}x${depth}`, `0x${depth}`],
    printable_height: String(height), bed_exclude_area: exclusions });
  return zipSync({
    "[Content_Types].xml": strToU8(contentTypes), "_rels/.rels": strToU8(files["_rels/.rels"]),
    "3D/3dmodel.model": strToU8(model), "Metadata/model_settings.config": strToU8(plate),
    "Metadata/project_settings.config": strToU8(bed),
    ...(ranges ? { "Metadata/layer_config_ranges.xml": strToU8(`<objects>${ranges}</objects>`) } : {}),
    ...(adaptive ? { "Metadata/layer_heights_profile.txt": strToU8(adaptive) } : {}),
    [images.thumbnail_file]: thumbnails.cover, [images.thumbnail_no_light_file]: thumbnails.cover,
    [images.top_file]: thumbnails.cover, [images.pick_file]: thumbnails.pick,
  }, { level: 1 });
}

export function unpackConnectedPlate(bytes: Uint8Array) {
  const files = unzipSync(bytes, { filter: entry => {
    if (!entry.name.toLowerCase().endsWith(".gcode")) return false;
    if (entry.name !== "Metadata/plate_1.gcode" || entry.originalSize > maxGcodeBytes) {
      throw new Error("OrcaSlicer returned an unsupported connected-print plate.");
    }
    return true;
  } });
  const gcode = files["Metadata/plate_1.gcode"];
  if (!gcode?.length) throw new Error("OrcaSlicer did not include the sliced plate in the Bambu Connect file.");
  return gcode;
}

// Some Orca distributions omit the upstream machine-model JSON that fills this field.
export function identifyBambuPackage(bytes: Uint8Array, selected: LocalBambuModel) {
  const infoPath = "Metadata/slice_info.config";
  const info = unzipSync(bytes, { filter: entry => entry.name === infoPath && entry.originalSize < 2_000_000 })[infoPath];
  if (!info) throw new Error("The Bambu Connect file has no supported slice information.");
  const xml = strFromU8(info);
  const identity = /<metadata key="printer_model_id" value="([^"]*)"\s*\/>/g;
  const matches = [...xml.matchAll(identity)];
  const model = matches[0]?.[1];
  const expected = localBambuModels[selected].modelId;
  if (matches.length !== 1 || (model !== "" && model !== expected)) {
    throw new Error("The Bambu Connect file targets an unexpected printer.");
  }
  if (model === expected) return bytes;
  let expanded = 0;
  const files = unzipSync(bytes, { filter: entry => {
    expanded += entry.originalSize;
    if (expanded > 240 * 1024 * 1024) throw new Error("The Bambu Connect package is too large.");
    return true;
  } });
  files[infoPath] = strToU8(xml.replace(identity, `<metadata key="printer_model_id" value="${expected}"/>`));
  return zipSync(files, { level: 1 });
}
