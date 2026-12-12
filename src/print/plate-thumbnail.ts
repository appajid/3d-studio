import { crc32, deflateSync } from "node:zlib";
import type { Vec3 } from "../create/design";

const size = 192;
const stride = size * 4 + 1;

function chunk(type: string, data: Uint8Array) {
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length);
  result.write(type, 4, "ascii");
  result.set(data, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}

function png(rows: Uint8Array) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function plateThumbnails(parts: Uint8Array[], bounds: Vec3) {
  const rows = Buffer.alloc(stride * size);
  const step = Math.max(1, Math.ceil(parts.reduce((count, part) => count + (part.length - 84) / 50, 0) / 20_000));
  const map = (position: number, dimension: number) =>
    Math.round(Math.min(1, Math.max(0, position / dimension)) * (size - 5)) + 2;
  function edge(ax: number, ay: number, bx: number, by: number) {
    const count = Math.max(1, Math.abs(bx - ax), Math.abs(by - ay));
    for (let pixel = 0; pixel <= count; pixel++) {
      const x = Math.round(ax + (bx - ax) * pixel / count);
      const y = Math.round(ay + (by - ay) * pixel / count);
      rows.set([34, 102, 76, 255], y * stride + x * 4 + 1);
    }
  }
  // Render a bounded top-down projection for the job cover.
  for (const part of parts) {
    const view = new DataView(part.buffer, part.byteOffset, part.byteLength);
    for (let triangle = 84; triangle < part.length; triangle += 50 * step) {
      const points = [12, 24, 36].map(corner => [
        map(view.getFloat32(triangle + corner, true), bounds[0]),
        size - 1 - map(view.getFloat32(triangle + corner + 4, true), bounds[1]),
      ]);
      const [a, b, c] = points;
      edge(a[0], a[1], b[0], b[1]);
      edge(b[0], b[1], c[0], c[1]);
      edge(c[0], c[1], a[0], a[1]);
    }
  }
  // The pick image is an empty mask because this cover has no object selection IDs.
  return { cover: png(rows), pick: png(Buffer.alloc(rows.length)) };
}
