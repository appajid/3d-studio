import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";
import { printers, type BambuOfflineModel } from "../print/setup";
import profileHashes from "../../scripts/bambu-profile-sha256.json";
import { readBounded } from "./files";
import { runOrcaProcess } from "./orca-process";

export const defaultBambuApp = "/Applications/BambuStudio.app";

export function normalizeBambuApp(input: string) {
  if (process.platform !== "darwin") throw new Error("P3C and H3C offline slicing is qualified on macOS only.");
  if (typeof input !== "string" || !isAbsolute(input) || input.length > 4096 || input.includes("\0") ||
      basename(normalize(input)) !== "BambuStudio.app") {
    throw new Error("Choose the official BambuStudio.app application.");
  }
  return normalize(input);
}

export async function verifyBambuApp(app: string, workspace: string, signal?: AbortSignal) {
  const binary = join(normalizeBambuApp(app), "Contents", "MacOS", "BambuStudio");
  try { await access(binary, constants.X_OK); }
  catch { throw new Error("Install or select the official Bambu Studio 2.9.2 (02.09.02.62)."); }
  const probe = await runOrcaProcess(binary, ["--help"], workspace, signal ?? new AbortController().signal, 30_000, workspace, "Bambu Studio");
  if (probe.code !== 0 || !/^BambuStudio-02\.09\.02\.62:\s*$/m.test(probe.log)) {
    throw new Error("Choose Bambu Studio build 02.09.02.62 for the P3C and H3C.");
  }
  return binary;
}

type Preset = Record<string, unknown>;
const identities = new Set(["name", "type", "from", "setting_id", "filament_id", "instantiation"]);

export async function loadBambuPresets(binary: string, model: BambuOfflineModel) {
  const root = join(dirname(dirname(binary)), "Resources", "profiles", "BBL");
  const parsed = new Map<string, Preset>();
  async function resolve(role: string, name: string): Promise<Preset> {
    const key = `${role}/${name}.json` as keyof typeof profileHashes;
    if (parsed.has(key)) return parsed.get(key)!;
    if (!Object.hasOwn(profileHashes, key)) throw new Error("A Bambu Studio preset dependency is unrecognized.");
    const bytes = await readBounded(join(root, key), 1_000_000);
    if (createHash("sha256").update(bytes).digest("hex") !== profileHashes[key]) {
      throw new Error("Bambu Studio presets differ from the verified 2.9.2 release.");
    }
    const { inherits, include, ...own } = JSON.parse(new TextDecoder().decode(bytes));
    const merged = typeof inherits === "string" && inherits ? { ...await resolve(role, inherits) } : {};
    for (const fragment of include ?? []) {
      for (const [key, value] of Object.entries(await resolve(role, fragment))) {
        if (!identities.has(key)) merged[key] = value;
      }
    }
    const combined = { ...merged, ...own, name, type: role, from: "system" };
    parsed.set(key, combined);
    return combined;
  }
  const printer = printers[model];
  const [machine, process, pla, petg, matte] = await Promise.all([
    resolve("machine", printer.name), resolve("process", printer.process),
    resolve("filament", printer.materials.pla), resolve("filament", printer.materials.petg),
    resolve("filament", printer.secondaryPla),
  ]);
  return { machine, process, pla, petg, matte };
}

export function bambuRoutingArgs(count: number) {
  return ["--filament-map-mode", "Nozzle Manual", "--filament-map", count === 2 ? "1,1" : "1",
    "--filament-nozzle-map", count === 2 ? "0,1" : "0", "--filament-volume-map", count === 2 ? "0,0" : "0",
    "--ams-nozzle-idx", "-1", "--extruder-nozzle-count", "2", "--extruder-nozzle-volume-type", "Standard,Standard"];
}
