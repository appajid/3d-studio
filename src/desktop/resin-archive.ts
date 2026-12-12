import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { openZipPackage } from "../interchange/package";
import { resinProfiles, type ResinFormat, type ResinSummary } from "../print/resin";
import { readBounded } from "./files";

export const maxResinJobBytes = 192 * 1024 * 1024;
export const maxResinImageBytes = 5 * 1024 * 1024;
const version = "PrusaSlicer-2.9.7";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const invalid = () => new Error("PrusaSlicer did not produce a valid Prusa resin job.");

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

export async function readPrusaResinArchive(path: string, root: string, supports: boolean, format: Exclude<ResinFormat, "pwmo">, wallMm?: number): Promise<ResinArchive> {
  const profile = resinProfiles[format];
  const maxLayers = Math.round(profile.bounds[2] / profile.layerMm);
  const bytes = await readBounded(path, maxResinJobBytes);
  const archive = await openZipPackage(bytes, { label: `${format.toUpperCase()} archive`, limit: maxResinJobBytes, maxEntries: maxLayers + 3 });
  try {
    const meta = properties(await archive.read("config.ini", 16_384));
    const settings = properties(await archive.read("prusaslicer.ini", 131_072));
    await archive.read("config.json", 131_072);
    const layers = archive.paths.length - 3;
    const layerMm = Number(meta.get("layerHeight"));
    const exposure = Number(meta.get("expTime"));
    const initialExposure = Number(meta.get("expTimeFirst"));
    const seconds = Number(meta.get("printTime"));
    const resinMl = Number(meta.get("usedMaterial"));
    if (meta.get("action") !== "print" || meta.get("jobDir") !== "plate" ||
        meta.get("prusaSlicerVersion") !== version || meta.get("printerModel") !== profile.model ||
        meta.get("printerProfile") !== profile.printer || meta.get("printProfile") !== profile.process ||
        meta.get("materialName") !== profile.material || settings.get("printer_technology") !== "SLA" ||
        settings.get("supports_enable") !== (supports ? "1" : "0") ||
        settings.get("hollowing_enable") !== (wallMm === undefined ? "0" : "1") ||
        (wallMm !== undefined && Number(settings.get("hollowing_min_thickness")) !== wallMm) ||
        settings.get("pad_enable") !== (supports ? "1" : "0") ||
        layerMm !== profile.layerMm || Number(settings.get("initial_layer_height")) !== profile.layerMm ||
        exposure !== profile.exposure || initialExposure !== profile.initialExposure ||
        !Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(resinMl) || resinMl <= 0 ||
        layers < 1 || layers > maxLayers) throw invalid();

    const maskFolder = join(root, "layers");
    await mkdir(maskFolder);
    const layerHashes: string[] = [];
    for (let index = 0; index < layers; index++) {
      const png = await archive.read(`plate${String(index).padStart(5, "0")}.png`, maxResinImageBytes);
      validateMask(png, profile.resolution);
      await writeFile(rasterPath(root, index), png, { flag: "wx" });
      layerHashes.push(resinDigest(png));
    }
    return { summary: { format, layers, layerMm, exposure, initialExposure, seconds, resinMl }, hash: resinDigest(bytes), layerHashes };
  } finally {
    archive.close();
  }
}
