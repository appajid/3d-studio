import { crc32, deflateSync, inflateSync } from "node:zlib";

export const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Reads the pixels of an 8-bit gray PNG that validateMask has accepted. */
export function grayPixels(png: Buffer, [width, height]: readonly [number, number]) {
  const data: Buffer[] = [];
  for (let at = 33; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString("ascii", at + 4, at + 8) === "IDAT") data.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const size = (width + 1) * height;
  // One output block of the right size is several times faster than growing it.
  const rows = inflateSync(Buffer.concat(data), { chunkSize: size, maxOutputLength: size });
  if (rows.length !== size) throw new Error("A resin layer has the wrong size.");
  for (let row = 0; row < height; row++) {
    const start = row * (width + 1) + 1;
    const filter = rows[start - 1];
    if (!filter) continue;
    if (filter > 4) throw new Error("A resin layer cannot be read.");
    for (let x = 0; x < width; x++) {
      const left = x ? rows[start + x - 1] : 0;
      const up = row ? rows[start + x - width - 1] : 0;
      const corner = x && row ? rows[start + x - width - 2] : 0;
      let guess = filter === 1 ? left : filter === 2 ? up : (left + up) >> 1;
      if (filter === 4) {
        const estimate = left + up - corner;
        const a = Math.abs(estimate - left), b = Math.abs(estimate - up), c = Math.abs(estimate - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      rows[start + x] += guess;
    }
  }
  // Each row still begins with its filter byte.
  return rows;
}

/** Writes rows that each begin with a zero filter byte. */
export function grayPng(rows: Buffer, width: number, height: number) {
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
  return Buffer.concat([pngSignature, chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}
