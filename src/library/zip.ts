import { crc32, inflateRawSync } from "node:zlib";

export const archiveLimit = 192 * 1024 * 1024;
const payloadLimit = 40 * 1024 * 1024;
const maxEntries = 512;
const safePath = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
const utf8 = new TextDecoder("utf-8", { fatal: true });

export function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.byteLength - 22;
  const invalid = () => new Error("This project contains an invalid or unsupported ZIP archive.");
  if (end < 0 || bytes.byteLength > archiveLimit || view.getUint32(end, true) !== 0x06054b50 ||
      view.getUint32(end + 4, true) !== 0 || view.getUint16(end + 20, true) !== 0) throw invalid();

  const count = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  if (!count || count > maxEntries || view.getUint16(end + 8, true) !== count ||
      start + view.getUint32(end + 12, true) !== end) throw invalid();

  const map = new Map<string, Uint8Array>();
  const usedNames = new Set<string>();
  const usedPositions: [number, number][] = [];
  let cursor = start;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw invalid();
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const packed = view.getUint32(cursor + 20, true);
    const size = view.getUint32(cursor + 24, true);
    const length = view.getUint16(cursor + 28, true);
    const nameEnd = cursor + 46 + length;
    const offset = view.getUint32(cursor + 42, true);
    const externalType = view.getUint32(cursor + 38, true) >>> 28;
    if (nameEnd > end || offset + 30 > start || size > payloadLimit ||
        (flags & ~0x0800) !== 0 || (method !== 0 && method !== 8) ||
        view.getUint16(cursor + 34, true) !== 0 || (externalType !== 0 && externalType !== 8)) throw invalid();
    const path = utf8.decode(bytes.subarray(cursor + 46, nameEnd));
    if (!safePath.test(path) || path.length > 256 || usedNames.has(path.toLowerCase())) throw invalid();
    usedNames.add(path.toLowerCase());

    if (view.getUint32(offset, true) !== 0x04034b50 || view.getUint16(offset + 6, true) !== flags ||
        view.getUint16(offset + 8, true) !== method || view.getUint32(offset + 14, true) !== crc ||
        view.getUint32(offset + 18, true) !== packed || view.getUint32(offset + 22, true) !== size ||
        view.getUint16(offset + 26, true) !== length) throw invalid();
    const dataOffset = offset + 30 + length + view.getUint16(offset + 28, true);
    if (dataOffset + packed > start ||
        utf8.decode(bytes.subarray(offset + 30, offset + 30 + length)) !== path) throw invalid();
    usedPositions.push([offset, dataOffset + packed]);

    total += size;
    if (total > archiveLimit) throw new Error("This project exceeds the supported archive size.");
    const payload = bytes.subarray(dataOffset, dataOffset + packed);
    const data = method === 0 ? payload : inflateRawSync(payload, { maxOutputLength: Math.max(1, size) });
    if (data.length !== size || crc32(data) !== crc) throw invalid();
    map.set(path, data);
    cursor = nameEnd + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  if (cursor !== end) throw invalid();
  const sorted = usedPositions.sort(([left], [right]) => left - right);
  if (sorted.some(([entry], index) => entry !== (index ? sorted[index - 1][1] : 0)) ||
      sorted.at(-1)?.[1] !== start) throw invalid();
  return map;
}
