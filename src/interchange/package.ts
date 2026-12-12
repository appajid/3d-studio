import { crc32 } from "node:zlib";
import type { Readable } from "node:stream";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import { maxThreeMfBytes, maxThreeMfModelBytes } from "./three-mf";

export async function openThreeMfPackage(bytes: Uint8Array) {
  return openZipPackage(bytes, { label: "3MF", limit: maxThreeMfBytes, maxEntries: 2048 });
}

export async function openZipPackage(bytes: Uint8Array, { label, limit: packageLimit, maxEntries }: {
  label: string; limit: number; maxEntries: number;
}) {
  if (bytes.length > packageLimit) throw new Error(`Choose a ${label} smaller than ${packageLimit / (1024 * 1024)} MiB.`);
  const zip = await new Promise<ZipFile>((resolve, reject) => {
    fromBuffer(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      { lazyEntries: true, autoClose: false, strictFileNames: true }, (error, file) => error ? reject(error) : resolve(file));
  });
  try {
    if (zip.entryCount > maxEntries) throw new Error(`The ${label} contains too many package entries.`);
    const entries = new Map<string, Entry>();
    const names = new Set<string>();
    const catalog = await new Promise<Entry[]>((resolve, reject) => {
      const collected: Entry[] = [];
      zip.on("entry", (entry: Entry) => { collected.push(entry); zip.readEntry(); });
      zip.once("end", () => resolve(collected));
      zip.once("error", reject);
      zip.readEntry();
    });
    for (const entry of catalog) {
      const path = entry.fileName;
      const segments = path.replace(/\/$/, "").split("/");
      const key = path.toLowerCase();
      if (path.length > 512 || /[\\:\u0000-\u001f]/.test(path) ||
          segments.some(segment => !segment || segment === "." || segment === "..") || names.has(key)) {
        throw new Error(`The ${label} contains an invalid or duplicate package path.`);
      }
      names.add(key);
      if (entry.isEncrypted()) throw new Error(`Encrypted ${label} packages are unsupported.`);
      if (!path.endsWith("/")) entries.set(path, entry);
    }
    let readBytes = 0;
    return {
      paths: [...entries.keys()],
      async read(path: string, limit = maxThreeMfModelBytes) {
        const entry = entries.get(path);
        if (!entry) throw new Error(`The ${label} is missing the package part ${path}.`);
        readBytes += entry.uncompressedSize;
        if (entry.uncompressedSize > limit || readBytes > packageLimit) {
          throw new Error(`The ${label} expands beyond the supported size.`);
        }
        const stream = await new Promise<Readable>((resolve, reject) => {
          zip.openReadStream(entry, (error, payload) => error ? reject(error) : resolve(payload));
        });
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk);
        const data = Buffer.concat(chunks);
        if (crc32(data) !== entry.crc32) throw new Error(`The ${label} package failed its integrity check.`);
        return data;
      },
      close: () => zip.close(),
    };
  } catch (error) {
    zip.close();
    throw error;
  }
}
