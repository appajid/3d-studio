import { maxTranslationMm } from "../create/design";

export type RasterFormat = "png" | "jpg";
export type RasterFrame = { x: number; y: number; pixelsPerMm: number };
export const maxRasterBytes = 12 * 1024 * 1024;
const maxImagePixels = 24_000_000;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const frameKey = "3D Studio frame";
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const jpegSof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export function isRasterFormat(format: string): format is RasterFormat {
  return format === "png" || format === "jpg";
}

function decodeFrame(text: string, prefix: string): RasterFrame | undefined {
  if (!text.startsWith(prefix) || text.length > 150) return;
  const values = text.slice(prefix.length).split(",").map(Number);
  if (values.length !== 3 || !values.every(Number.isFinite)) return;
  const [x, y, pixelsPerMm] = values;
  if (Math.abs(x) > 1e6 || Math.abs(y) > 1e6 || pixelsPerMm <= 0 || pixelsPerMm > 200) return;
  return { x, y, pixelsPerMm };
}

export function rasterInfo(bytes: Uint8Array, format: RasterFormat) {
  if (bytes.length < 24 || bytes.length > maxRasterBytes) throw new Error("Choose a PNG or JPEG image up to 12 MiB.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0, height = 0, frame: RasterFrame | undefined;
  if (format === "png") {
    if (!pngSignature.every((byte, i) => bytes[i] === byte) || bytes.length < 33 ||
      view.getUint32(8) !== 13 || decoder.decode(bytes.subarray(12, 16)) !== "IHDR") throw new Error("Invalid PNG header.");
    width = view.getUint32(16);
    height = view.getUint32(20);
    for (let start = 33; start + 12 <= bytes.length;) {
      const length = view.getUint32(start);
      if (start + length + 12 > bytes.length) throw new Error("Truncated PNG image.");
      const type = decoder.decode(bytes.subarray(start + 4, start + 8));
      if (type === "tEXt" && length <= 150) {
        frame ??= decodeFrame(decoder.decode(bytes.subarray(start + 8, start + 8 + length)), frameKey + "\0");
      }
      if (type === "IEND") break;
      start += length + 12;
    }
  } else {
    if (view.getUint16(0) !== 0xffd8) throw new Error("Invalid JPEG header.");
    for (let offset = 2; offset < bytes.length;) {
      if (bytes[offset++] !== 0xff) throw new Error("Invalid JPEG marker.");
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9) break;
      if (offset + 2 > bytes.length) throw new Error("Truncated JPEG header.");
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) throw new Error("Truncated JPEG segment.");
      if (jpegSof.has(marker) && length >= 8) {
        height = view.getUint16(offset + 3);
        width = view.getUint16(offset + 5);
      }
      if (marker === 0xfe && length <= 152) {
        frame ??= decodeFrame(decoder.decode(bytes.subarray(offset + 2, offset + length)), frameKey + " ");
      }
      offset += length;
    }
  }
  if (!width || !height || width > 8192 || height > 8192 || width * height > maxImagePixels) {
    throw new Error("Choose an image within 8192 pixels per side and 24 megapixels.");
  }
  if (frame && (Math.abs(frame.x) > maxTranslationMm || Math.abs(frame.y) > maxTranslationMm ||
    Math.abs(frame.x + width / frame.pixelsPerMm) > maxTranslationMm ||
    Math.abs(frame.y - height / frame.pixelsPerMm) > maxTranslationMm)) frame = undefined;
  return { width, height, frame };
}

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

export function attachRasterFrame(bytes: Uint8Array, format: RasterFormat, frame: RasterFrame) {
  rasterInfo(bytes, format);
  const coordinates = [frame.x, frame.y, frame.pixelsPerMm].join(",");
  const text = encoder.encode(frameKey + (format === "png" ? "\0" : " ") + coordinates);
  const chunk = new Uint8Array(text.length + (format === "png" ? 12 : 4));
  const view = new DataView(chunk.buffer);
  let insert: number;
  if (format === "png") {
    view.setUint32(0, text.length);
    chunk.set(encoder.encode("tEXt"), 4);
    chunk.set(text, 8);
    view.setUint32(8 + text.length, crc32(chunk.subarray(4, 8 + text.length)));
    insert = 33;
  } else {
    view.setUint16(0, 0xfffe);
    view.setUint16(2, text.length + 2);
    chunk.set(text, 4);
    // Leave a JFIF APP0 segment immediately after SOI when present.
    insert = bytes[2] === 0xff && bytes[3] === 0xe0 ? 4 + new DataView(bytes.buffer, bytes.byteOffset).getUint16(4) : 2;
  }
  const result = new Uint8Array(bytes.length + chunk.length);
  result.set(bytes.subarray(0, insert));
  result.set(chunk, insert);
  result.set(bytes.subarray(insert), insert + chunk.length);
  return result;
}
