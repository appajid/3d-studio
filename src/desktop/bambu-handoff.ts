import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { HandoffRequest, HandoffResult, FilamentRoute } from "../printer/bambu";
import { routeName, validateRoute } from "../printer/bambu";
import { writeAtomic } from "./files";
import type { Slicer } from "./slicer";

export function bambuImportUrl(path: string, name: string) {
  if (!isAbsolute(path) || !path.endsWith(".gcode.3mf")) throw new Error("A local sliced 3MF file is required.");
  const url = new URL("bambu-connect://import-file");
  url.search = `path=${encodeURIComponent(path)}&name=${encodeURIComponent(name)}&version=1.0.0`;
  return url.href;
}

const stagingName = /^job-([1-9]\d{12})-[0-9a-f-]{36}\.gcode\.3mf$/;
async function clearExpiredFiles(directory: string) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const match = stagingName.exec(entry.name);
    if (entry.isFile() && match && Number(match[1]) < cutoff) {
      await rm(join(directory, entry.name), { force: true }).catch(() => undefined);
    }
  }
}

export async function handoffBambuJob(slicer: Pick<Slicer, "requireExportable" | "reviewedBambuPackage">,
  request: HandoffRequest, options: {
    directory: string;
    confirm: (route: FilamentRoute, layers: number) => Promise<boolean>;
    open: (link: string) => Promise<void>;
  }): Promise<HandoffResult> {
  if (!request || typeof request.sliceId !== "string") throw new Error("Select a reviewed P1S job.");
  const slice = slicer.requireExportable(request.sliceId);
  if (slice.summary.printer !== "p1s" || slice.summary.materials.length !== 1 ||
      slice.summary.materials[0].tool !== 0) {
    throw new Error("Bambu Connect handoff currently requires a reviewed single-filament P1S job.");
  }
  if (!slice.summary.connectedPackage) throw new Error("Generate a Bambu Connect preview first.");
  const route = validateRoute(request.route, slice.summary.material);
  const confirmed = await options.confirm(route, slice.summary.layers);
  if (!confirmed) return { state: "cancelled" };

  await mkdir(options.directory, { recursive: true, mode: 0o700 });
  await clearExpiredFiles(options.directory);
  const path = join(options.directory, `job-${Date.now()}-${randomUUID()}.gcode.3mf`);
  try {
    const bytes = await slicer.reviewedBambuPackage(slice);
    await writeAtomic(path, bytes);
    if ((await stat(path)).size !== bytes.length || slicer.requireExportable(request.sliceId) !== slice) {
      throw new Error("The reviewed job changed. Generate a new preview before continuing.");
    }
    try {
      await options.open(bambuImportUrl(path, `3D Studio P1S - ${route.polymer.toUpperCase()} - ${routeName(route)}`));
    } catch {
      throw new Error("Bambu Connect could not open. Install Bambu Connect, or use Export G-code to save the file.");
    }
  } catch (error) {
    await rm(path, { force: true }).catch(() => undefined);
    throw error;
  }
  return { state: "handed-off", route };
}
