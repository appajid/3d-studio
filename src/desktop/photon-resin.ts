import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resinProfile, type ResinExposure, type ResinFormat } from "../print/resin";
import { readBounded } from "./files";
import { maxResinImageBytes, maxResinJobBytes, rasterPath, resinDigest, type ResinArchive } from "./resin-archive";
import { decodeGooLayer } from "./goo";
import { grayPng } from "./gray-png";
import { LooseSpotFinder, RunCollector } from "./resin-layers";

const invalid = () => new Error("PrusaSlicer did not produce a valid Photon Mono job.");
const approximately = (a: number, b: number) => Math.abs(a - b) < 0.0001;

// Version 1 of the Photon Mono format from the pinned writer. A run is 4-bit intensity and a 4-bit length,
// with an extra length byte for the black and white runs.
function decodeRuns(bytes: Uint8Array, pixels: number, each: (position: number, count: number, level: number) => void) {
  let position = 0;
  for (let offset = 0; offset < bytes.length; offset++) {
    const value = bytes[offset];
    const level = value >>> 4;
    let count = value & 15;
    if (level === 0 || level === 15) {
      if (++offset >= bytes.length) throw invalid();
      count = (count << 8) | bytes[offset];
    }
    if (!count || position + count > pixels) throw invalid();
    each(position, count, level * 17);
    position += count;
  }
  if (position !== pixels) throw invalid();
}

export async function readPhotonArchive({ path, root, format, exposure: requested }: {
  path: string; root: string; format: ResinFormat; exposure: ResinExposure;
}): Promise<ResinArchive> {
  const { resolution: [width, height], bounds, layerMm } = resinProfile(format);
  const { layer: exposure, initial: initialExposure } = requested;
  const bytes = await readBounded(path, maxResinJobBytes);
  const raw = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at: number) => raw.readUInt32LE(at);
  const f32 = (at: number) => raw.readFloatLE(at);
  const tag = (at: number, value: string) => raw.subarray(at, at + 12).equals(Buffer.from(value.padEnd(12, "\0")));
  if (raw.length < 144 || !tag(0, "ANYCUBIC") || u32(12) !== 1 || u32(16) !== 4) throw invalid();
  const header = u32(20), preview = u32(28), table = u32(36);
  let raster = u32(44);
  if (header !== 48 || preview !== header + 96 || table !== preview + 28 + 224 * 168 * 2 ||
      raster < table + 20 || raster >= raw.length || !tag(header, "HEADER") ||
      !tag(preview, "PREVIEW") || !tag(table, "LAYERDEF") || u32(header + 12) !== 80 ||
      u32(preview + 12) !== table - preview - 16 || u32(table + 12) !== raster - table - 16) throw invalid();
  const layers = u32(table + 16);
  const resinMl = f32(header + 52);
  const seconds = u32(header + 84);
  if (!layers || layers > Math.round(bounds[2] / layerMm) || table + 20 + layers * 32 !== raster ||
      u32(header + 60) !== width || u32(header + 64) !== height ||
      !approximately(f32(header + 20), layerMm) || !approximately(f32(header + 24), exposure) ||
      !approximately(f32(header + 32), initialExposure) || !Number.isFinite(resinMl) || resinMl <= 0 || !seconds) throw invalid();

  await mkdir(join(root, "layers"));
  const layerHashes: string[] = [];
  const spots = new LooseSpotFinder([width, height], bounds);
  for (let index = 0; index < layers; index++) {
    const entry = table + 20 + index * 32;
    const size = u32(entry + 4);
    if (u32(entry) !== raster || !size || size > maxResinImageBytes || raster + size > raw.length ||
        !approximately(f32(entry + 20), layerMm)) throw invalid();
    const block = raw.subarray(raster, raster + size);
    const solid = new RunCollector(width);
    decodeRuns(block, width * height, (position, count, level) => solid.add(position, count, level));
    spots.add(solid.finish());
    await writeFile(rasterPath(root, index), block, { flag: "wx" });
    layerHashes.push(resinDigest(block));
    raster += size;
  }
  if (raster !== raw.length) throw invalid();
  return { summary: { format, layers, layerMm, exposure, initialExposure, seconds, resinMl, looseSpots: spots.result() },
    hash: resinDigest(raw), layerHashes };
}

const widestPreview = 4096;

/** Draws a stored layer. Screens wider than the preview are reduced, keeping the brightest pixel so thin parts stay visible. */
export function layerPicture(block: Uint8Array, format: ResinFormat) {
  const { resolution: [width, height], writer } = resinProfile(format);
  const shrink = Math.ceil(width / widestPreview);
  const across = Math.ceil(width / shrink), down = Math.ceil(height / shrink);
  const rows = Buffer.alloc((across + 1) * down);
  (writer === "goo" ? decodeGooLayer : decodeRuns)(block, width * height, (position, count, level) => {
    if (!level) return;
    const end = position + count;
    for (let at = position; at < end;) {
      const row = Math.floor(at / width);
      const stop = Math.min(end, (row + 1) * width);
      const line = Math.floor(row / shrink) * (across + 1) + 1;
      const last = line + Math.floor((stop - 1 - row * width) / shrink);
      for (let cell = line + Math.floor((at - row * width) / shrink); cell <= last; cell++) if (rows[cell] < level) rows[cell] = level;
      at = stop;
    }
  });
  return grayPng(rows, across, down);
}
