import { createWriteStream } from "node:fs";
import { mkdir, open, type FileHandle } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { createInflateRaw } from "node:zlib";

const endSignature = 0x06054b50, entrySignature = 0x02014b50, localSignature = 0x04034b50;
async function readAt(file: FileHandle, position: number, length: number) {
  const bytes = Buffer.alloc(length);
  const { bytesRead } = await file.read(bytes, 0, length, position);
  if (bytesRead !== length) throw new Error("The downloaded archive is incomplete.");
  return bytes;
}

/** Unpacks an ordinary zip file. Node has no built-in reader, and not every computer has an unzip program. */
export async function unzip(archive: string, target: string, signal: AbortSignal, limitBytes: number) {
  const root = resolve(target), file = await open(archive, "r");
  // Every file in the archive reads through this one handle.
  (file as unknown as NodeJS.EventEmitter).setMaxListeners(0);
  try {
    const { size } = await file.stat();
    const tail = await readAt(file, Math.max(0, size - 65_557), Math.min(size, 65_557));
    let end = tail.length - 22;
    while (end >= 0 && tail.readUInt32LE(end) !== endSignature) end--;
    if (end < 0) throw new Error("The downloaded archive could not be read.");
    const count = tail.readUInt16LE(end + 10), directorySize = tail.readUInt32LE(end + 12), directoryStart = tail.readUInt32LE(end + 16);
    if (count === 0xffff || directoryStart === 0xffffffff || directorySize > 64_000_000) throw new Error("The downloaded archive is too large to read.");
    const directory = await readAt(file, directoryStart, directorySize);
    let at = 0, total = 0;
    for (let index = 0; index < count; index++) {
      signal.throwIfAborted();
      if (directory.readUInt32LE(at) !== entrySignature) throw new Error("The downloaded archive could not be read.");
      const flags = directory.readUInt16LE(at + 8), method = directory.readUInt16LE(at + 10), packed = directory.readUInt32LE(at + 20), length = directory.readUInt32LE(at + 24);
      const nameLength = directory.readUInt16LE(at + 28), skip = directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32), start = directory.readUInt32LE(at + 42);
      const name = directory.subarray(at + 46, at + 46 + nameLength).toString("utf8").replaceAll("\\", "/");
      at += 46 + nameLength + skip;
      const path = resolve(join(root, name));
      if (!path.startsWith(root + sep) || name.includes("\0") || /^[a-z]:/i.test(name)) throw new Error("The downloaded archive has an unsafe file name.");
      if (name.endsWith("/")) { await mkdir(path, { recursive: true }); continue; }
      total += length;
      if ((flags & 1) || ![0, 8].includes(method) || total > limitBytes) throw new Error("The downloaded archive could not be read.");
      const header = await readAt(file, start, 30);
      if (header.readUInt32LE(0) !== localSignature) throw new Error("The downloaded archive could not be read.");
      const data = start + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
      await mkdir(dirname(path), { recursive: true });
      if (!packed) { await (await open(path, "wx")).close(); continue; }
      const source = file.createReadStream({ start: data, end: data + packed - 1, autoClose: false });
      const output = createWriteStream(path, { flags: "wx" });
      if (method === 8) await pipeline(source, createInflateRaw(), output, { signal }); else await pipeline(source, output, { signal });
      if (output.bytesWritten !== length) throw new Error("The downloaded archive is incomplete.");
    }
  } finally { await file.close(); }
}
