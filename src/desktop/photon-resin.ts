import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { resinProfiles } from "../print/resin";
import { readBounded } from "./files";
import { maxResinImageBytes, maxResinJobBytes, rasterPath, resinDigest, type ResinArchive } from "./resin-archive";

const profile = resinProfiles.pwmo;
const [width, height] = profile.resolution;
const invalid = () => new Error("PrusaSlicer did not produce a valid original Photon Mono .pwmo job.");
const approximately = (a: number, b: number) => Math.abs(a - b) < 0.0001;

// Version 1 PWMO from the pinned writer. A run is 4-bit intensity and a 4-bit length,
// with an extra length byte for the black and white runs.
function decodeRuns(bytes: Uint8Array, image?: Uint8Array) {
  let position = 0;
  for (let offset = 0; offset < bytes.length; offset++) {
    const value = bytes[offset];
    const level = value >>> 4;
    let count = value & 15;
    if (level === 0 || level === 15) {
      if (++offset >= bytes.length) throw invalid();
      count = (count << 8) | bytes[offset];
    }
    if (!count || position + count > width * height) throw invalid();
    image?.fill(level * 17, position, position + count);
    position += count;
  }
  if (position !== width * height) throw invalid();
}

export async function readPhotonArchive(path: string, root: string): Promise<ResinArchive> {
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
  const { layerMm, exposure, initialExposure } = profile;
  const resinMl = f32(header + 52);
  const seconds = u32(header + 84);
  if (!layers || layers > Math.round(profile.bounds[2] / layerMm) || table + 20 + layers * 32 !== raster ||
      u32(header + 60) !== width || u32(header + 64) !== height ||
      !approximately(f32(header + 20), layerMm) || !approximately(f32(header + 24), exposure) ||
      !approximately(f32(header + 32), initialExposure) || !Number.isFinite(resinMl) || resinMl <= 0 || !seconds) throw invalid();

  await mkdir(join(root, "layers"));
  const layerHashes: string[] = [];
  for (let index = 0; index < layers; index++) {
    const entry = table + 20 + index * 32;
    const size = u32(entry + 4);
    if (u32(entry) !== raster || !size || size > maxResinImageBytes || raster + size > raw.length ||
        !approximately(f32(entry + 20), layerMm)) throw invalid();
    const block = raw.subarray(raster, raster + size);
    decodeRuns(block);
    await writeFile(rasterPath(root, index), block, { flag: "wx" });
    layerHashes.push(resinDigest(block));
    raster += size;
  }
  if (raster !== raw.length) throw invalid();
  return { summary: { format: "pwmo", layers, layerMm, exposure, initialExposure, seconds, resinMl },
    hash: resinDigest(raw), layerHashes };
}

export function photonMaskPng(block: Uint8Array) {
  const pixels = Buffer.allocUnsafe(width * height);
  decodeRuns(block, pixels);
  const rows = Buffer.alloc((width + 1) * height);
  for (let row = 0; row < height; row++) {
    pixels.copy(rows, row * (width + 1) + 1, row * width, (row + 1) * width);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;

  function chunk(type: string, data: Buffer) {
    const bytes = Buffer.allocUnsafe(data.length + 12);
    bytes.writeUInt32BE(data.length, 0);
    bytes.write(type, 4, 4, "ascii");
    data.copy(bytes, 8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4, bytes.length - 4)), bytes.length - 4);
    return bytes;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}
