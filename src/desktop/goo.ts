// The ELEGOO .goo V3.0 container. The field layout and run encoding follow the Open Resin Alliance ELEGOO plugin
// (MIT, licenses/df-plugin-elegoo.txt), Copyright (c) 2026 Open Resin Alliance.
import type { GooMotion } from "../print/resin";
import type { RunCollector } from "./resin-layers";

const magic = Buffer.from([7, 0, 0, 0, 0x44, 0x4c, 0x50, 0]);
const lineEnd = Buffer.from([13, 10]);
export const gooHeaderBytes = 195_477;
const layerHeaderBytes = 70;
export const gooBottomLayers = 5;
export const gooTransitionLayers = 5;
const invalid = () => new Error("The .goo print file is damaged. Slice again.");

export type GooJob = {
  printer: string; resin: string; version: string; created: string;
  resolution: readonly [number, number]; bounds: readonly number[]; mirror: readonly [boolean, boolean];
  layerMm: number; exposure: number; initialExposure: number; motion: GooMotion; resinMl: number;
};

/** The first layers get the long exposure, which then steps down evenly to the normal one. */
export function gooExposure(job: Pick<GooJob, "exposure" | "initialExposure">, index: number) {
  if (index < gooBottomLayers) return job.initialExposure;
  const step = index - gooBottomLayers + 1;
  if (step > gooTransitionLayers) return job.exposure;
  return job.initialExposure - (job.initialExposure - job.exposure) * step / (gooTransitionLayers + 1);
}
export function gooSeconds(job: Pick<GooJob, "exposure" | "initialExposure" | "motion">, layers: number) {
  const { restSec, slowMm, slowSpeed, fastMm, fastSpeed } = job.motion;
  const travel = 2 * 60 * (slowMm / slowSpeed + fastMm / fastSpeed);
  let seconds = 0;
  for (let index = 0; index < layers; index++) seconds += gooExposure(job, index) + restSec + travel;
  return Math.round(seconds);
}

/** Packs one layer. Rows arrive with a leading filter byte each. */
export function encodeGooLayer(rows: Buffer, [width, height]: readonly [number, number], solid: RunCollector) {
  let out = Buffer.allocUnsafe(4096);
  let length = 0;
  let sum = 0;
  const put = (value: number) => { out[length++] = value; sum += value; };
  function run(level: number, count: number) {
    if (length + 8 > out.length) out = Buffer.concat([out, Buffer.allocUnsafe(out.length)]);
    const kind = level === 0 ? 0 : level === 255 ? 3 : 1;
    const extra = count < 16 ? 0 : count < 0x1000 ? 1 : count < 0x10_0000 ? 2 : 3;
    put(kind << 6 | extra << 4 | (count & 15));
    if (kind === 1) put(level);
    for (let byte = extra - 1; byte >= 0; byte--) put(count >>> (4 + byte * 8) & 255);
  }
  out[length++] = 0x55;
  const blank = Buffer.alloc(width);
  let level = 0;
  let from = 0;
  function change(position: number, next: number) {
    if (position > from) {
      run(level, position - from);
      solid.add(from, position - from, level);
    }
    from = position;
    level = next;
  }
  for (let row = 0; row < height; row++) {
    const start = row * (width + 1) + 1;
    const position = row * width;
    if (blank.compare(rows, start, start + width) === 0) {
      if (level) change(position, 0);
      continue;
    }
    for (let x = 0; x < width; x++) {
      const value = rows[start + x];
      if (value !== level) change(position + x, value);
    }
  }
  change(width * height, 0);
  out[length++] = ~sum & 255;
  return Buffer.from(out.subarray(0, length));
}

export function decodeGooLayer(block: Uint8Array, pixels: number, each: (position: number, count: number, level: number) => void) {
  const end = block.length - 1;
  let sum = 0;
  for (let at = 1; at < end; at++) sum += block[at];
  if (block.length < 3 || block[0] !== 0x55 || block[end] !== (~sum & 255)) throw invalid();
  let position = 0;
  for (let at = 1; at < end;) {
    const head = block[at++];
    const kind = head >>> 6;
    const extra = head >>> 4 & 3;
    if (kind === 2 || at + extra + Number(kind === 1) > end) throw invalid();
    const level = kind === 1 ? block[at++] : kind ? 255 : 0;
    let high = 0;
    for (let byte = 0; byte < extra; byte++) high = high * 256 + block[at++];
    const count = high * 16 + (head & 15);
    if (!count || position + count > pixels) throw invalid();
    each(position, count, level);
    position += count;
  }
  if (position !== pixels) throw invalid();
}

class Fields {
  private at = 0;
  constructor(readonly bytes: Buffer) {}
  raw(value: Buffer) { this.at += value.copy(this.bytes, this.at); return this; }
  text(value: string, size: number) {
    this.bytes.write(value.replace(/[^\x20-\x7e]/g, "").slice(0, size - 1), this.at, "ascii");
    this.at += size;
    return this;
  }
  byte(value: number) { this.at = this.bytes.writeUInt8(value, this.at); return this; }
  short(...values: number[]) { for (const value of values) this.at = this.bytes.writeUInt16BE(value, this.at); return this; }
  int(value: number) { this.at = this.bytes.writeUInt32BE(value, this.at); return this; }
  float(...values: number[]) { for (const value of values) this.at = this.bytes.writeFloatBE(value, this.at); return this; }
  full() { if (this.at !== this.bytes.length) throw new Error("The .goo writer lost its place."); return this.bytes; }
}

export function gooHeader(job: GooJob, layers: number, pictures: { small: Buffer; large: Buffer }) {
  const { restSec, slowMm, slowSpeed, fastMm, fastSpeed } = job.motion;
  return new Fields(Buffer.alloc(gooHeaderBytes))
    .raw(Buffer.from("V3.0")).raw(magic).text("3D Studio", 32).text(job.version, 24).text(job.created, 24)
    .text(job.printer, 32).text("MSLA", 32).text(job.resin, 32).short(8, 1, 0)
    .raw(pictures.small).raw(lineEnd).raw(pictures.large).raw(lineEnd)
    .int(layers).short(...job.resolution).byte(Number(job.mirror[0])).byte(Number(job.mirror[1]))
    .float(...job.bounds, job.layerMm, job.exposure)
    // Rest times are used instead of one light-off delay: after curing, after lifting, before curing.
    .byte(1).float(0, 0, 0, restSec, 0, 0, restSec)
    .float(job.initialExposure).int(gooBottomLayers)
    // Lift slowly off the film, then faster. Return fast, then slowly to the film. First layers, then normal ones.
    .float(slowMm, slowSpeed, slowMm, slowSpeed, fastMm, fastSpeed, fastMm, fastSpeed)
    .float(fastMm, fastSpeed, fastMm, fastSpeed, slowMm, slowSpeed, slowMm, slowSpeed)
    .short(255, 255).byte(1).int(gooSeconds(job, layers)).float(job.resinMl * 1000, 0, 0).text("$", 8)
    .int(gooHeaderBytes).byte(1).short(gooTransitionLayers).full();
}

export function gooLayerHeader(job: GooJob, index: number, bytes: number) {
  const { restSec, slowMm, slowSpeed, fastMm, fastSpeed } = job.motion;
  return new Fields(Buffer.alloc(layerHeaderBytes))
    .short(0).float(0, (index + 1) * job.layerMm, gooExposure(job, index), 0, 0, 0, restSec)
    .float(slowMm, slowSpeed, fastMm, fastSpeed, fastMm, fastSpeed, slowMm, slowSpeed)
    .short(255).raw(lineEnd).int(bytes).full();
}
export const gooLayerEnd = lineEnd;
export const gooFooter = Buffer.concat([Buffer.alloc(3), magic]);

/** Reads a finished file back, layer by layer, so what is exported is what was checked. */
export function readGoo(bytes: Buffer, job: GooJob, layers: number) {
  if (bytes.length < gooHeaderBytes + gooFooter.length || bytes.toString("ascii", 0, 4) !== "V3.0" ||
      bytes.readUInt32BE(195_310) !== layers || bytes.readUInt16BE(195_314) !== job.resolution[0] ||
      bytes.readUInt16BE(195_316) !== job.resolution[1] || bytes.readUInt32BE(gooHeaderBytes - 7) !== gooHeaderBytes) throw invalid();
  const blocks: Buffer[] = [];
  let at = gooHeaderBytes;
  for (let index = 0; index < layers; index++) {
    if (at + layerHeaderBytes > bytes.length) throw invalid();
    const size = bytes.readUInt32BE(at + layerHeaderBytes - 4);
    const start = at + layerHeaderBytes;
    at = start + size + lineEnd.length;
    if (at > bytes.length || !bytes.subarray(at - 2, at).equals(lineEnd)) throw invalid();
    blocks.push(bytes.subarray(start, start + size));
  }
  if (!bytes.subarray(at).equals(gooFooter)) throw invalid();
  return blocks;
}
