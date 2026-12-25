import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, normalize } from "node:path";
import { prusaFilaments, prusaRoutes, prusaVersion, type PrusaModel } from "../print/prusa-routes";
import type { ResinVendor } from "../print/resin";
import { resolveSettings, type PrintSettings } from "../print/setup";
import { readBounded } from "./files";
import { runOrcaProcess } from "./orca-process";

export const defaultPrusaApp = "/Applications/PrusaSlicer.app";
const catalogDigests = {
  PrusaResearch: "a6155d92471d3b0ae11bed051bb04a4c1157fd6b05fef22416eafd12bce9c839",
  PrusaResearchSLA: "3499116c858cda68a3f55b0c75fd776b9b23dcb9208195033b6d063ba18a8c9a",
  AnycubicSLA: "b2cdfa3f2f648898e81fc5182bc3b03d3c3cb7336b7f3cf3799b7ca5d115b50d",
};
const binaryDigest = "3cd83fba86b4e4f1293412e907f4deede8bbe01600de0dde0a165bb57327495d";

export function normalizePrusaApp(path: string) {
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    throw new Error("Resin printers and this Prusa printer can only be prepared on an Apple Silicon Mac for now. Your design and its files work on any computer.");
  }
  if (typeof path !== "string" || !isAbsolute(path) || path.length > 4096 || path.includes("\0") ||
      basename(normalize(path)) !== "PrusaSlicer.app") {
    throw new Error("Choose the official PrusaSlicer 2.9.7 application.");
  }
  return normalize(path);
}

export async function readPrusaApp(path: string, signal?: AbortSignal, vendor: "PrusaResearch" | ResinVendor = "PrusaResearch") {
  const app = normalizePrusaApp(path);
  const binary = join(app, "Contents", "MacOS", "PrusaSlicer");
  const catalogPath = join(app, "Contents", "Resources", "profiles", `${vendor}.ini`);
  const digest = createHash("sha256");
  const content = createReadStream(binary, { signal });
  let bytes = 0;
  try {
    for await (const chunk of content) {
      bytes += chunk.length;
      if (bytes > 250_000_000) throw new Error("Unexpected PrusaSlicer executable.");
      digest.update(chunk);
    }
  } catch {
    throw new Error("Install or select the official PrusaSlicer 2.9.7 application.");
  }
  const catalog = await readBounded(catalogPath, 5_000_000).catch(() => {
    throw new Error("The selected PrusaSlicer app is missing its factory profiles.");
  });
  if (digest.digest("hex") !== binaryDigest || createHash("sha256").update(catalog).digest("hex") !== catalogDigests[vendor]) {
    throw new Error("The PrusaSlicer executable or factory profiles differ from the verified 2.9.7 release.");
  }
  return { binary, catalog };
}

export async function runPrusaSlice(app: string, root: string, model: PrusaModel, setup: PrintSettings, signal: AbortSignal) {
  const { binary, catalog } = await readPrusaApp(app, signal);
  const route = prusaRoutes[model];
  const data = join(root, "data");
  const materialNames = prusaFilaments(model, setup.material, setup.secondPrintTool);
  await mkdir(join(data, "vendor"), { recursive: true });
  await Promise.all([
    writeFile(join(data, "vendor", "PrusaResearch.ini"), catalog, { flag: "wx" }),
    writeFile(join(data, "PrusaSlicer.ini"), `version = ${prusaVersion}\n[vendor:PrusaResearch]\nmodel:${route.model} = 0.4\n[filaments]\n` +
      [...new Set(materialNames)].map(name => `${name} = 1\n`).join(""), { flag: "wx" }),
  ]);
  const settings = resolveSettings(setup);
  const path = join(root, "plate.gcode");
  const job = await runOrcaProcess(binary, [
    "--datadir", data, "--printer-profile", route.name, "--print-profile", route.process,
    ...materialNames.flatMap(name => ["--material-profile", name]),
    "--dont-arrange", "--no-ensure-on-bed", "--config-compatibility", "disable",
    "--no-binary-gcode", "--arc-fitting", "disabled",
    "--layer-height", String(settings.layer_height), "--perimeters", String(settings.wall_loops),
    "--fill-density", `${settings.sparse_infill_density}%`, "--external-perimeter-speed", String(settings.outer_wall_speed),
    "--perimeter-speed", String(settings.inner_wall_speed), "--infill-speed", String(settings.sparse_infill_speed),
    ...(settings.top_surface_speed === undefined ? [] : ["--top-solid-infill-speed", String(settings.top_surface_speed)]),
    ...(settings.support_threshold_angle === undefined ? [] : ["--support-material-threshold", String(settings.support_threshold_angle)]),
    settings.enable_support ? "--support-material" : "--no-support-material",
    "--export-gcode", "--output", path, join(root, "plate.3mf"),
  ], root, signal, 300_000, root, "PrusaSlicer");
  if (job.code !== 0) {
    const diagnostic = /(?:outside|empty print|cannot be printed)/i.test(job.log)
      ? "Check that the models and wipe tower fit on the plate." : "Review model placement and the selected materials.";
    throw new Error(`PrusaSlicer could not slice this plate (exit ${job.code ?? "unknown"}). ${diagnostic}`);
  }
  return { path, materialNames };
}
