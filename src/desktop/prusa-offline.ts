import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";
import { prusaFilaments, prusaRoutes, prusaVersion, type PrusaModel } from "../print/prusa-routes";
import type { ResinVendor } from "../print/resin";
import { resolveSettings, type PrintSettings } from "../print/setup";
import { readBounded } from "./files";
import { runOrcaProcess } from "./orca-process";

/** Prusa publishes one Mac file for Intel and Apple chips, and a Windows one. There is no official Linux download to verify. */
export const prusaSupported = () => process.platform === "darwin" || (process.platform === "win32" && process.arch === "x64");
export function defaultPrusaApps() {
  if (process.platform !== "win32") return ["/Applications/PrusaSlicer.app"];
  const programs = [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs")]
    .filter((path): path is string => !!path && isAbsolute(path));
  return [...programs.flatMap(path => [join(path, "Prusa3D", "PrusaSlicer"), join(path, "PrusaSlicer")]), "C:\\Program Files\\Prusa3D\\PrusaSlicer"];
}
/** On Mac an app is a PrusaSlicer.app bundle. On Windows it is the folder that holds PrusaSlicer. */
export const prusaBinary = (app: string) => process.platform === "win32" ? join(app, "prusa-slicer-console.exe") : join(app, "Contents", "MacOS", "PrusaSlicer");
const catalogDigests = {
  PrusaResearch: "a6155d92471d3b0ae11bed051bb04a4c1157fd6b05fef22416eafd12bce9c839",
  PrusaResearchSLA: "3499116c858cda68a3f55b0c75fd776b9b23dcb9208195033b6d063ba18a8c9a",
  AnycubicSLA: "b2cdfa3f2f648898e81fc5182bc3b03d3c3cb7336b7f3cf3799b7ca5d115b50d",
};
// Windows starts a small program that loads the real one from PrusaSlicer.dll, so both are checked.
const binaryDigests: Record<string, string> = process.platform === "win32" ? {
  "prusa-slicer-console.exe": "086bcf2ba47625738cf2ec120975eb8d78a16fb432c4ed05a95c1b7ed130dbff",
  "PrusaSlicer.dll": "6070610345f2c4c56fdfc462c64218b68a9d2dac9973674cc2a7642e3bc73c7c",
} : { PrusaSlicer: "3cd83fba86b4e4f1293412e907f4deede8bbe01600de0dde0a165bb57327495d" };

export function normalizePrusaApp(path: string) {
  if (!prusaSupported()) {
    throw new Error("Resin printers and this Prusa printer can only be prepared on a Mac or Windows PC for now. Your design and its files work on any computer.");
  }
  if (typeof path === "string" && process.platform === "win32" && /^prusa-slicer(?:-console)?\.exe$/i.test(basename(path))) path = dirname(path);
  if (typeof path !== "string" || !isAbsolute(path) || path.length > 4096 || path.includes("\0") ||
      (process.platform === "darwin" && basename(normalize(path)) !== "PrusaSlicer.app")) {
    throw new Error("Choose the official PrusaSlicer 2.9.7 application.");
  }
  return normalize(path);
}

export async function readPrusaApp(path: string, signal?: AbortSignal, vendor: "PrusaResearch" | ResinVendor = "PrusaResearch") {
  const app = normalizePrusaApp(path);
  const binary = prusaBinary(app);
  const windows = process.platform === "win32";
  const catalogPath = join(app, ...(windows ? ["resources"] : ["Contents", "Resources"]), "profiles", `${vendor}.ini`);
  let genuine = true;
  try {
    for (const [name, expected] of Object.entries(binaryDigests)) {
      const digest = createHash("sha256");
      let bytes = 0;
      for await (const chunk of createReadStream(join(dirname(binary), name), { signal })) {
        bytes += chunk.length;
        if (bytes > 250_000_000) throw new Error("Unexpected PrusaSlicer executable.");
        digest.update(chunk);
      }
      genuine &&= digest.digest("hex") === expected;
    }
  } catch {
    throw new Error("Install or select the official PrusaSlicer 2.9.7 application.");
  }
  let catalog: Uint8Array = await readBounded(catalogPath, 5_000_000).catch(() => {
    throw new Error("The selected PrusaSlicer app is missing its factory profiles.");
  });
  // The Windows copy differs only in its line endings.
  if (windows) catalog = Buffer.from(Buffer.from(catalog).toString("latin1").replaceAll("\r\n", "\n"), "latin1");
  if (!genuine || createHash("sha256").update(catalog).digest("hex") !== catalogDigests[vendor]) {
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
