import { randomUUID, createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, rename, stat, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { archiveLimit } from "../library/zip";
import type { GltfFormat } from "../interchange/gltf";
import type { PartBundle } from "../create/part-bundle";
import type { Project } from "../create/design";

export async function readBounded(path: string, limit: number): Promise<Uint8Array> {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new Error("This file exceeds the supported size or cannot be read.");
    const bytes = Buffer.allocUnsafe(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new Error("The file changed while it was being read.");
      offset += bytesRead;
    }
    const end = await file.stat();
    if (end.size !== info.size || end.mtimeMs !== info.mtimeMs) throw new Error("The file changed while it was being read.");
    return bytes;
  } finally {
    await file.close();
  }
}
export async function writeAtomic(target: string, bytes: Uint8Array, verify?: () => Promise<void>) {
  const stage = join(dirname(target), `.${basename(target).slice(0, 48)}.${randomUUID()}.tmp`);
  const file = await open(stage, "wx", 0o600);
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    await verify?.();
    await rename(stage, target);
  } finally {
    await unlink(stage).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") console.warn("Unable to clear a staged file.");
    });
  }
}
export async function hashFile(path: string): Promise<string> {
  const info = await stat(path);
  if (!info.isFile() || info.size > archiveLimit) throw new Error("The project file is unavailable or too large.");
  const digest = createHash("sha256");
  let consumed = 0;
  for await (const bytes of createReadStream(path)) {
    consumed += bytes.length;
    if (consumed > archiveLimit) throw new Error("The project file is too large.");
    digest.update(bytes);
  }
  const end = await stat(path);
  if (end.size !== info.size || end.mtimeMs !== info.mtimeMs || end.ino !== info.ino) {
    throw new Error("The project file changed during verification.");
  }
  return digest.digest("hex");
}
export type ArchiveOperation =
  { kind: "open" | "import-three-mf"; bytes: Uint8Array } | { kind: "import-obj" | "import-ply" | "import-step" | "import-dabble"; bytes: Uint8Array; name: string } |
  { kind: "import-gltf"; bytes: Uint8Array; path: string; format: GltfFormat } |
  { kind: "open-part-bundle"; bytes: Uint8Array } |
  { kind: "save-part-bundle"; bundle: PartBundle; appVersion: string } |
  { kind: "save"; project: Project; appVersion: string } |
  { kind: "regenerate-dabble-text"; recipe: unknown };

export function archiveJob<T>(workerPath: string, data: ArchiveOperation): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, { workerData: data });
    const conversion = data.kind === "import-step" ? "STEP" : data.kind === "import-dabble" || data.kind === "regenerate-dabble-text" ? "DabbleCAD" : undefined;
    const deadline = conversion ? setTimeout(() => {
      reject(new Error(`${conversion} conversion exceeded 90 seconds. Try a smaller CAD file.`));
      void worker.terminate();
    }, 90_000) : undefined;
    worker.once("message", ({ value, error }) => {
      clearTimeout(deadline);
      if (error) reject(new Error(error));
      else resolve(value);
    });
    worker.once("error", reject);
    worker.once("exit", () => {
      clearTimeout(deadline);
      reject(new Error("The project worker exited without a result."));
    });
  });
}
