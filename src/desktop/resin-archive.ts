import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { openZipPackage } from "../interchange/package";
import { resinProfile, type ResinExposure, type ResinFormat, type ResinSummary } from "../print/resin";
import { readBounded, writeAtomic } from "./files";
import { encodeGooLayer, gooFooter, gooHeader, gooLayerEnd, gooLayerHeader, gooSeconds, readGoo, type GooJob } from "./goo";
import { FrontView } from "./goo-picture";
import { grayPixels, pngSignature } from "./gray-png";
import { LooseSpotFinder, RunCollector } from "./resin-layers";

export const maxResinJobBytes = 192 * 1024 * 1024;
export const maxResinImageBytes = 5 * 1024 * 1024;
const version = "PrusaSlicer-2.9.7";
// PrusaSlicer stores a .goo printer's large layers as pictures, which take far more room than the finished file.
const maxLargeJobBytes = 1024 * 1024 * 1024;
const maxLargeImageBytes = 64 * 1024 * 1024;
const invalid = () => new Error("PrusaSlicer did not produce a valid resin job.");

export const resinDigest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export const rasterPath = (root: string, index: number) => join(root, "layers", `${index}.mask`);

function properties(bytes: Buffer) {
  const result = new Map<string, string>();
  for (const line of new TextDecoder("utf-8", { fatal: true }).decode(bytes).split(/\r?\n/)) {
    const match = /^([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    if (result.has(match[1])) throw invalid();
    result.set(match[1], match[2]);
  }
  return result;
}

function validateMask(bytes: Buffer, [width, height]: [number, number]) {
  if (bytes.length < 57 || !bytes.subarray(0, 8).equals(pngSignature) ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR" ||
      bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height ||
      bytes[24] !== 8 || bytes[25] !== 0 || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] !== 0) throw invalid();
  let end = 33;
  let payload = false;
  while (end + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(end);
    const chunk = bytes.toString("ascii", end + 4, end + 8);
    end += 12 + length;
    if (end > bytes.length) throw invalid();
    if (chunk === "IDAT" && length) payload = true;
    if (chunk === "IEND") {
      if (!payload || length !== 0 || end !== bytes.length) throw invalid();
      return;
    }
  }
  throw invalid();
}

export type ResinArchive = {
  summary: Omit<ResinSummary, "id">;
  hash: string;
  layerHashes: string[];
};

export type ResinCheck = { path: string; root: string; supports: boolean; format: ResinFormat; wallMm?: number; exposure: ResinExposure; appVersion: string };

/** Checks PrusaSlicer's own archive. For .goo printers it also writes the finished file to the target path. */
export async function readPrusaResinArchive({ path, root, supports, format, wallMm, exposure, appVersion, target }: ResinCheck & { target?: string }): Promise<ResinArchive> {
  const profile = resinProfile(format);
  const { goo } = profile;
  if (Boolean(goo) !== Boolean(target)) throw invalid();
  const maxLayers = Math.round(profile.bounds[2] / profile.layerMm);
  const jobLimit = goo ? maxLargeJobBytes : maxResinJobBytes;
  const imageLimit = goo ? maxLargeImageBytes : maxResinImageBytes;
  const bytes = await readBounded(path, jobLimit);
  const archive = await openZipPackage(bytes, { label: `${profile.extension.toUpperCase()} archive`, limit: jobLimit, maxEntries: maxLayers + 3 });
  try {
    const meta = properties(await archive.read("config.ini", 16_384));
    const settings = properties(await archive.read("prusaslicer.ini", 131_072));
    await archive.read("config.json", 131_072);
    const layers = archive.paths.length - 3;
    const layerMm = Number(meta.get("layerHeight"));
    const resinMl = Number(meta.get("usedMaterial"));
    const slicerSeconds = Number(meta.get("printTime"));
    if (meta.get("action") !== "print" || meta.get("jobDir") !== "plate" ||
        meta.get("prusaSlicerVersion") !== version || meta.get("printerModel") !== profile.model ||
        meta.get("printerProfile") !== (profile.preset ?? profile.printer) || meta.get("printProfile") !== profile.process ||
        meta.get("materialName") !== profile.material || settings.get("printer_technology") !== "SLA" ||
        settings.get("supports_enable") !== (supports ? "1" : "0") ||
        settings.get("hollowing_enable") !== (wallMm === undefined ? "0" : "1") ||
        (wallMm !== undefined && Number(settings.get("hollowing_min_thickness")) !== wallMm) ||
        settings.get("pad_enable") !== (supports ? "1" : "0") ||
        layerMm !== profile.layerMm || Number(settings.get("initial_layer_height")) !== profile.layerMm ||
        Number(meta.get("expTime")) !== exposure.layer || Number(meta.get("expTimeFirst")) !== exposure.initial ||
        (goo && (settings.get("display_orientation") !== "landscape" ||
          settings.get("display_mirror_x") !== String(Number(goo.mirror[0])) || settings.get("display_mirror_y") !== String(Number(goo.mirror[1])) ||
          Number(settings.get("display_width")) !== profile.bounds[0] || Number(settings.get("display_height")) !== profile.bounds[1])) ||
        !Number.isFinite(slicerSeconds) || slicerSeconds <= 0 || !Number.isFinite(resinMl) || resinMl <= 0 ||
        layers < 1 || layers > maxLayers) throw invalid();

    const maskFolder = join(root, "layers");
    await mkdir(maskFolder);
    const { resolution, bounds } = profile;
    const spots = new LooseSpotFinder(resolution, bounds);
    const view = goo && new FrontView(resolution, goo.mirror, bounds, layers);
    const blocks: Buffer[] = [];
    const layerHashes: string[] = [];
    for (let index = 0; index < layers; index++) {
      const png = await archive.read(`plate${String(index).padStart(5, "0")}.png`, imageLimit);
      validateMask(png, resolution);
      const rows = grayPixels(png, resolution);
      const solid = new RunCollector(resolution[0]);
      const block = encodeGooLayer(rows, resolution, solid);
      const runs = solid.finish();
      spots.add(runs);
      if (view) {
        view.add(index, runs);
        blocks.push(block);
      } else {
        await writeFile(rasterPath(root, index), png, { flag: "wx" });
        layerHashes.push(resinDigest(png));
      }
    }
    const summary = { format, layers, layerMm, exposure: exposure.layer, initialExposure: exposure.initial, resinMl, looseSpots: spots.result() };
    if (!goo || !view || !target) return { summary: { ...summary, seconds: slicerSeconds }, hash: resinDigest(bytes), layerHashes };

    const job: GooJob = { printer: profile.printer, resin: profile.resin, version: appVersion,
      created: new Date().toISOString().slice(0, 19).replace("T", " "), resolution, bounds, mirror: goo.mirror,
      layerMm, exposure: exposure.layer, initialExposure: exposure.initial, motion: goo.motion, resinMl };
    const file = Buffer.concat([gooHeader(job, layers, view.pictures(layers * layerMm)),
      ...blocks.flatMap((block, index) => [gooLayerHeader(job, index, block.length), block, gooLayerEnd]), gooFooter]);
    if (file.length > maxResinJobBytes) throw new Error("This resin job is too large to export. Print fewer models at once.");
    for (const [index, block] of readGoo(file, job, layers).entries()) {
      await writeFile(rasterPath(root, index), block, { flag: "wx" });
      layerHashes.push(resinDigest(block));
    }
    await writeAtomic(target, file);
    return { summary: { ...summary, seconds: gooSeconds(job, layers) }, hash: resinDigest(file), layerHashes };
  } finally {
    archive.close();
  }
}
