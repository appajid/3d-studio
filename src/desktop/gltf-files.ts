import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { readBounded } from "./files";

export async function readGltfSidecar(modelPath: string, uri: string, limit: number) {
  const name = decodeURIComponent(uri);
  if (!name || /[:\\?#\u0000-\u001f]/.test(name) || name.startsWith("/") || name.split("/").includes("..")) {
    throw new Error("Keep glTF geometry buffers next to the model or in its subfolders.");
  }
  const base = await realpath(dirname(modelPath));
  const target = await realpath(resolve(base, name)).catch(() => { throw new Error(`Missing glTF geometry buffer: ${name.slice(0, 100)}.`); });
  const child = relative(base, target);
  if (!child || isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) {
    throw new Error("The glTF geometry buffer is outside the model folder.");
  }
  return readBounded(target, limit);
}
