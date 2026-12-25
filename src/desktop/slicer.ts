import { isPrusaModel, prusaRoutes, prusaVersion } from "../print/prusa-routes";
import { defaultPrusaApps, normalizePrusaApp, prusaBinary, prusaSupported, readPrusaApp, runPrusaSlice } from "./prusa-offline";
import type { ResinVendor } from "../print/resin";
import type { SurfaceColors } from "../print/surface-paint";
import type { FilamentChannel } from "../print/filaments";
import { materialOverrides } from "../print/material-controls";
import { printObjectId } from "../print/object-tuning";
import { coreOverrides } from "../print/core-controls";
import { isLocalBambuModel } from "../printer/bambu-models";
import { filamentChannels } from "../print/filaments";
import type { FilamentLibrary } from "./filament-library";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";
import { createHash } from "node:crypto";
import { workerJob } from "./slice-worker-client";
import type { EngineStatus, SliceRequest, SliceResponse, SliceSummary } from "../print/api";
import { maxGcodeBytes, type Layer, type LayerPreview, type LayerView } from "../print/preview";
import { maxConnectedPackageBytes } from "../print/connected-package";
import { maxPrintObjects, maxPrintTriangles } from "../print/model";
import { isBambuOfflineModel, isCrossBrandPrinter, orcaVersion, printers, printPrinterFor, processOverrides, resolveSettings, validatePrintSettings } from "../print/setup";
import { customBed, customPresets } from "../print/custom-printer";
import { bambuOfflineVersion } from "../print/bambu-preview";
import { bambuRoutingArgs, defaultBambuApp, loadBambuPresets, normalizeBambuApp, verifyBambuApp } from "./bambu-offline";
import crossBrandReference from "../../scripts/cross-brand-profile-sha256.json";
import legacyReference from "../../scripts/orca-profile-sha256.json";
import { readBounded, writeAtomic } from "./files";
import { preparePresets } from "./orca-presets";
import { downloadAndInstallOrca, isOfficialWindowsOrca, orcaDownloadMegabytes, managedOrcaApp, managedOrcaBinary, verifyManagedOrcaApp } from "./orca-updates";
import { runOrcaProcess, SliceCancelled } from "./orca-process";

const reference = { ...legacyReference, ...crossBrandReference };
const presetFolder = `orca-presets-${orcaVersion}`;
type Preset = keyof typeof reference;
const presetKeys = Object.keys(legacyReference) as Preset[];
const allPresets = Object.keys(reference) as Preset[];
type AppPreferences = { binary?: string; profiles?: string; bambuApp?: string; prusaApp?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const digest = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

function executableCandidates() {
  if (process.platform === "darwin") return ["/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer"];
  if (process.platform === "win32") {
    return [process.env.ProgramFiles, process.env.LOCALAPPDATA].filter((value): value is string => !!value && isAbsolute(value))
      .flatMap(path => [join(path, "OrcaSlicer", "orca-slicer.exe"), join(path, "Programs", "OrcaSlicer", "orca-slicer.exe")]);
  }
  return ["/usr/bin/orca-slicer", "/usr/local/bin/orca-slicer", "/opt/OrcaSlicer/bin/orca-slicer"];
}

export function normalizeExecutable(input: string) {
  if (!isAbsolute(input) || input.length > 4096 || input.includes("\0")) {
    throw new Error("Choose the installed OrcaSlicer application.");
  }
  let selected = normalize(input);
  if (process.platform === "darwin") {
    if (basename(selected) === "OrcaSlicer.app") selected = join(selected, "Contents", "MacOS", "OrcaSlicer");
    if (!selected.endsWith("/OrcaSlicer.app/Contents/MacOS/OrcaSlicer")) {
      throw new Error("Choose the OrcaSlicer.app application.");
    }
  } else if (process.platform === "win32") {
    if (!/^orca-?slicer\.exe$/i.test(basename(selected))) throw new Error("Choose the OrcaSlicer executable.");
  } else if (!/^orca(?:-?slicer|slicer(?:_[A-Za-z0-9._-]+)?\.appimage)$/i.test(basename(selected))) {
    throw new Error("Choose an OrcaSlicer executable or official AppImage.");
  }
  return selected;
}

export async function readPreset(root: string, key: Preset) {
  const bytes = await readBounded(join(root, `${key}.json`), 1_000_000);
  if (digest(bytes) !== reference[key]) {
    throw new Error("The local OrcaSlicer presets do not match the verified 2.5.3 snapshots.");
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}
async function readable(path: string, mode: number = constants.R_OK) {
  try { await access(path, mode); return true; } catch { return false; }
}

function summarizeFailure(log: string, code: number | null) {
  for (const line of log.split(/\r?\n/).reverse()) {
    const message = line.match(/(?:Plate \d+|Error)\s*:\s*(.{8,220})$/i)?.[1];
    if (message && !/[\/\\]/.test(message) && !/found error|record exit/.test(message)) {
      return `OrcaSlicer could not slice this plate. ${message}`;
    }
  }
  if (code === null) return "OrcaSlicer stopped unexpectedly during slicing.";
  return `OrcaSlicer could not slice this plate (exit ${code}). Review its surface and placement in Print Studio.`;
}

function verifyEffective(data: Record<string, unknown>, settings: SliceRequest["settings"], filamentNames: string[]) {
  const printer = printPrinterFor(settings)!;
  const effective = resolveSettings(settings);
  function first(key: string) {
    const value = data[key];
    return Array.isArray(value) ? value[0] : value;
  }
  const compare = (key: string, expected: number) => Math.abs(parseFloat(String(first(key))) - expected) < 0.00001;
  for (const [key, raw] of Object.entries(coreOverrides(settings.core))) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (key === "bridge_speed" || key === "bridge_flow" ? !compare(key, Number(value)) : first(key) !== value) {
      throw new Error(`The slicer did not apply ${key}. Review the advanced controls before exporting.`);
    }
  }
  const rectangle = ([width, depth]: typeof printer.bounds) => ["0x0", `${width}x0`, `${width}x${depth}`, `0x${depth}`];
  const stock = printers[settings.printer as keyof typeof printers];
  const machineBounds = "machineBounds" in stock ? stock.machineBounds : printer.bounds;
  const primaryToolMismatch = "machineBounds" in printer &&
    (JSON.stringify(data.nozzle_diameter) !== '["0.4","0.4"]' ||
      first("extruder_printable_area") !== rectangle(printer.bounds).join(",") ||
      Number(first("extruder_printable_height")) !== printer.bounds[2]);
  const offlineMaterialMismatch = "singleMaterialPrimary" in printer &&
    (JSON.stringify(data.filament_map) !== '["1"]' ||
      JSON.stringify(data.physical_extruder_map) !== ("machineBounds" in printer ? '["1","0"]' : '["0"]'));
  const vendor = isBambuOfflineModel(settings.printer);
  const routing = vendor ? filamentNames.map((_, index) => String(index)) : [];
  const vendorMismatch = vendor && (
    data.filament_map_mode !== "Nozzle Manual" ||
    JSON.stringify(data.filament_nozzle_map) !== JSON.stringify(routing) ||
    JSON.stringify(data.filament_map) !== JSON.stringify(routing.map(() => "1")) ||
    Number(first("extruder_nozzle_count")) !== 2 || Number(first("ams_nozzle_idx")) !== -1 ||
    JSON.stringify(data.extruder_nozzle_volume_type) !== '["Standard","Standard"]');
  const custom = settings.printer === "custom" ? settings.customPrinter : undefined;
  const area = custom ? customBed(custom).area : rectangle(machineBounds);
  const bedMatches = Array.isArray(data.printable_area) && data.printable_area.length === area.length &&
    area.every((point, i) => {
      const coordinates = point.split("x").map(Number);
      const actual = typeof (data.printable_area as unknown[])[i] === "string"
        ? String((data.printable_area as unknown[])[i]).split("x").map(Number) : [];
      return actual.length === 2 && coordinates.every((value, axis) => Math.abs(value - actual[axis]) < 0.001);
    });
  const customLimitsMismatch = custom && (!compare("machine_max_speed_x", custom.xySpeed) ||
    !compare("machine_max_speed_y", custom.xySpeed) || !compare("travel_speed", custom.xySpeed) ||
    !compare("machine_max_acceleration_x", custom.acceleration) ||
    !compare("machine_max_acceleration_y", custom.acceleration) ||
    !compare("default_acceleration", custom.acceleration));
  if (data.printer_settings_id !== printer.name || data.print_settings_id !== printer.process ||
      JSON.stringify(data.filament_settings_id) !== JSON.stringify(filamentNames) ||
      !compare("nozzle_diameter", 0.4) || !compare("layer_height", effective.layer_height) ||
      !compare("wall_loops", effective.wall_loops) || !compare("sparse_infill_density", effective.sparse_infill_density) ||
      !compare("outer_wall_speed", effective.outer_wall_speed) || !compare("inner_wall_speed", effective.inner_wall_speed) ||
      (effective.top_surface_speed !== undefined && !compare("top_surface_speed", effective.top_surface_speed)) ||
      (effective.support_threshold_angle !== undefined && !compare("support_threshold_angle", effective.support_threshold_angle)) ||
      !compare("sparse_infill_speed", effective.sparse_infill_speed) || !compare("printable_height", machineBounds[2]) ||
      !bedMatches || customLimitsMismatch ||
      primaryToolMismatch || offlineMaterialMismatch || vendorMismatch ||
      ("firmware" in printer && first("gcode_flavor") !== printer.firmware) ||
      first("enable_support") !== (effective.enable_support ? "1" : "0") ||
      first("enable_arc_fitting") !== (vendor ? "0" : "disabled") || (printer.bed && first("curr_bed_type") !== printer.bed)) {
    throw new Error("The slicer used settings or routing different from the selected profile. The output cannot be exported.");
  }
}

type Result = {
  summary: SliceSummary; root: string; path: string; hash: string; layers: Layer[];
  connected?: { path: string; hash: string };
};
export class Slicer {
  private selected: AppPreferences = {};
  private active?: { id: string; controller: AbortController; ended: Promise<void> };
  private result?: Result;
  private orcaUpdate?: { controller: AbortController; done: Promise<void> };
  private orcaUpdatePercent = 0;
  private orcaUpdateFailure?: { retryAt: number; message: string };
  private closing = false;

  constructor(private paths: { workspace: string; display: string; preferences: string; worker: string; managedOrca?: string; filamentLibrary?: FilamentLibrary }) {}

  private async preferences() {
    try {
      const settings = JSON.parse(new TextDecoder().decode(await readBounded(this.paths.preferences, 16_384)));
      if (!this.selected.binary && typeof settings.binary === "string") this.selected.binary = normalizeExecutable(settings.binary);
      if (!this.selected.profiles && typeof settings.profiles === "string" && isAbsolute(settings.profiles)) {
        this.selected.profiles = settings.profiles;
      }
      if (!this.selected.prusaApp && prusaSupported() && typeof settings.prusaApp === "string") {
        this.selected.prusaApp = normalizePrusaApp(settings.prusaApp);
      }
      if (!this.selected.bambuApp && process.platform === "darwin" && typeof settings.bambuApp === "string") {
        this.selected.bambuApp = normalizeBambuApp(settings.bambuApp);
      }
    } catch { /* The built-in discovery paths are still available. */ }
    return this.selected;
  }
  private async persist() {
    await mkdir(dirname(this.paths.preferences), { recursive: true });
    await writeAtomic(this.paths.preferences, new TextEncoder().encode(JSON.stringify(this.selected)));
  }

  async prusaAppPath() {
    const preferred = (await this.preferences()).prusaApp;
    if (preferred) return preferred;
    let directory = this.paths.display;
    for (let depth = 0; depth < 9; depth++) {
      const candidate = join(directory, "engines", `PrusaSlicer ${prusaVersion}`, process.platform === "win32" ? "" : "PrusaSlicer.app");
      if (await readable(prusaBinary(candidate), constants.X_OK)) return candidate;
      const parent = dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    // The Windows installer uses these places. The first one that exists is checked against the verified release.
    for (const candidate of defaultPrusaApps()) if (await readable(prusaBinary(candidate), constants.X_OK)) return candidate;
    return defaultPrusaApps()[0];
  }

  private async binary(signal = new AbortController().signal) {
    const preferred = (await this.preferences()).binary;
    const managed = this.paths.managedOrca;
    const managedBinary = managed && managedOrcaBinary(managed);
    const candidates = new Set([preferred, ...executableCandidates(), managedBinary]);
    let failure;
    for (const candidate of candidates) {
      signal.throwIfAborted();
      if (!candidate || !await readable(candidate, constants.X_OK)) continue;
      try {
        if (managed && candidate === managedBinary) await verifyManagedOrcaApp(managedOrcaApp(managed));
        await this.verifyBinary(candidate, signal, candidate === managedBinary ? 60_000 : 12_000);
        return candidate;
      } catch (error) { failure = error; }
    }
    signal.throwIfAborted();
    throw failure ?? new Error(`Install or select OrcaSlicer ${orcaVersion} to slice locally.`);
  }

  /** Gets whatever is missing: the slicer, its printer settings, or both. */
  private automaticOrcaUpdate(needs: "engine" | "profiles"): EngineStatus | undefined {
    const root = this.paths.managedOrca;
    const megabytes = orcaDownloadMegabytes();
    if (this.closing || !root || !megabytes) return;
    if (this.orcaUpdateFailure && Date.now() < this.orcaUpdateFailure.retryAt) {
      return { ready: false, needs, message: this.orcaUpdateFailure.message };
    }
    if (!this.orcaUpdate) {
      const controller = new AbortController();
      this.orcaUpdateFailure = undefined;
      this.orcaUpdatePercent = 0;
      const done = (async () => {
        if (needs === "engine") await downloadAndInstallOrca(root, controller.signal, (binary, signal) => this.verifyBinary(binary, signal, 90_000),
          (received, total) => { this.orcaUpdatePercent = Math.floor(received / total * 100); });
        if (!await this.profiles(allPresets).catch(() => undefined)) await preparePresets(join(root, presetFolder), controller.signal);
      })().catch(error => {
          if (!controller.signal.aborted) {
            const message = error instanceof Error && /^(?:Free disk space|OrcaSlicer needs)/.test(error.message) ? error.message
              : needs === "engine" ? "3D Studio could not set up OrcaSlicer by itself. Check your internet connection and try again, or choose a copy that you have."
              : "The printer settings could not be downloaded. Check your internet connection and try again, or choose a folder that you have.";
            this.orcaUpdateFailure = { retryAt: Date.now() + 20_000, message };
            console.warn("Automatic local slicer update failed.", (error as NodeJS.ErrnoException)?.code ?? "Update verification or transfer failed.");
          }
        }).finally(() => { this.orcaUpdate = undefined; });
      this.orcaUpdate = { controller, done };
    }
    return { ready: false, updating: true, message: needs === "engine"
      ? `Getting printing ready. This happens once and downloads about ${megabytes} MB from OrcaSlicer. ${this.orcaUpdatePercent < 100
        ? `${this.orcaUpdatePercent}% done.` : "Downloaded, now checking it."} You can keep designing.`
      : "Getting the printer settings. This happens once and takes a moment." };
  }

  private async profiles(keys = presetKeys) {
    const preferred = (await this.preferences()).profiles;
    const candidates = new Set<string>(preferred ? [preferred] : []);
    if (this.paths.managedOrca) candidates.add(join(this.paths.managedOrca, presetFolder));
    let directory = this.paths.display;
    for (let i = 0; i < 9; i++) {
      candidates.add(join(directory, presetFolder));
      const parent = dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    for (const candidate of candidates) {
      if (!await readable(candidate)) continue;
      try {
        await Promise.all(keys.map(key => readPreset(candidate, key)));
        return candidate;
      } catch { /* Check for a complete, verified preset folder beside this release. */ }
    }
    throw new Error(`One thing is missing: the printer settings folder named ${presetFolder}. Choose the copy that came with 3D Studio.`);
  }
  private async verifyBinary(binary: string, signal = new AbortController().signal, timeoutMs = 12_000) {
    const probe = await runOrcaProcess(binary, ["--help"], this.paths.workspace, signal, timeoutMs);
    const missing = /error while loading shared libraries: ([\w.+-]+)/.exec(probe.log)?.[1];
    if (missing) throw new Error(`OrcaSlicer needs a system file that this computer does not have: ${missing}. On Ubuntu or Debian, run: sudo apt install libwebkit2gtk-4.1-0 libgstreamer-plugins-base1.0-0 libopengl0 libglu1-mesa`);
    if (probe.code === 0 && process.platform === "win32" && await isOfficialWindowsOrca(binary, signal)) return;
    if (probe.code !== 0 || !probe.log.split("\n").some(line => line.trim() === `OrcaSlicer-${orcaVersion}:`)) {
      throw new Error(`This release requires OrcaSlicer ${orcaVersion}.`);
    }
  }

  async status(printer?: unknown): Promise<EngineStatus> {
    if (isPrusaModel(printer)) {
      try { await readPrusaApp(await this.prusaAppPath()); }
      catch (error) { return { ready: false, needs: "engine", message: (error as Error).message }; }
      return { ready: true, message: `PrusaSlicer ${prusaVersion} ready · offline` };
    }
    if (isBambuOfflineModel(printer)) {
      if (process.platform !== "darwin" || process.arch !== "arm64") {
        return { ready: false, message: "This printer can only be prepared on an Apple Silicon Mac for now. Choose another printer, or open this project on one." };
      }
      try {
        const binary = await verifyBambuApp((await this.preferences()).bambuApp ?? defaultBambuApp, this.paths.workspace);
        await loadBambuPresets(binary, printer);
      } catch (error) {
        return { ready: false, needs: "engine", message: (error as Error).message };
      }
      return { ready: true, message: "Bambu Studio 2.9.2 ready · offline" };
    }
    try { await this.binary(); }
    catch (error) {
      return (printer ? this.automaticOrcaUpdate("engine") : undefined) ?? { ready: false, needs: "engine", message: (error as Error).message };
    }
    try {
      if (printer !== "custom") await this.profiles(isCrossBrandPrinter(printer) ? (["machine", "process", "pla", "petg"].map(
        role => `${printer}-${role}` as Preset)) : undefined);
    } catch (error) {
      return (printer ? this.automaticOrcaUpdate("profiles") : undefined) ?? { ready: false, needs: "profiles", message: (error as Error).message };
    }
    return { ready: true, message: `OrcaSlicer ${orcaVersion} ready · offline` };
  }
  async choosePrusaApp(selected: string, vendor: "PrusaResearch" | ResinVendor = "PrusaResearch"): Promise<EngineStatus> {
    const app = normalizePrusaApp(selected);
    await readPrusaApp(app, undefined, vendor);
    await this.preferences();
    this.selected.prusaApp = app;
    await this.persist();
    return { ready: true, message: `PrusaSlicer ${prusaVersion} ready · offline` };
  }
  async chooseBinary(selected: string, printer?: unknown) {
    if (isPrusaModel(printer)) return this.choosePrusaApp(selected);
    if (isBambuOfflineModel(printer)) {
      const app = normalizeBambuApp(selected);
      const binary = await verifyBambuApp(app, this.paths.workspace);
      await loadBambuPresets(binary, printer);
      await this.preferences();
      this.selected.bambuApp = app;
      await this.persist();
      return this.status(printer);
    }
    const binary = normalizeExecutable(selected);
    const managed = this.paths.managedOrca;
    await this.verifyBinary(binary, undefined, managed && binary === managedOrcaBinary(managed) ? 60_000 : 12_000);
    await this.preferences();
    this.selected.binary = binary;
    await this.persist();
    return this.status(printer);
  }
  async chooseProfiles(root: string, printer?: unknown) {
    if (!isAbsolute(root)) throw new Error("Choose the verified OrcaSlicer presets folder.");
    const keys = isCrossBrandPrinter(printer)
      ? [...presetKeys, ...(["machine", "process", "pla", "petg"].map(role => `${printer}-${role}` as Preset))]
      : presetKeys;
    await Promise.all(keys.map(key => readPreset(root, key)));
    await this.preferences();
    this.selected.profiles = root;
    await this.persist();
    return this.status(printer);
  }
  cancel(id: string) {
    if (this.active?.id === id) this.active.controller.abort();
  }
  async start(request: SliceRequest): Promise<SliceResponse> {
    if (this.active) throw new Error("A slice is already in progress.");
    if (!request || typeof request.id !== "string" || !uuid.test(request.id)) throw new Error("Invalid slice request.");
    validatePrintSettings(request.settings);
    if (request.plateTitle !== undefined && (typeof request.plateTitle !== "string" || !request.plateTitle.trim() ||
        request.plateTitle.length > 256 || /[\x00-\x1f]/.test(request.plateTitle))) throw new Error("Choose a valid build plate.");

    if (!request.settings.printer) throw new Error("Choose the printer used for this job.");
    if ((request.packageForBambu !== undefined && typeof request.packageForBambu !== "boolean") ||
        (request.packageForBambu && !isLocalBambuModel(request.settings.printer))) {
      throw new Error("A connected package requires a supported Bambu model.");
    }
    if (!Array.isArray(request.parts) || !request.parts.length || request.parts.length > maxPrintObjects ||
        request.parts.some(part => !(part instanceof Uint8Array)) ||
        request.parts.reduce((bytes, part) => bytes + part.byteLength, 0) > maxPrintTriangles * 50 + maxPrintObjects * 84) {
      throw new Error("This print plate has too many objects or triangles.");
    }
    const prusa = isPrusaModel(request.settings.printer) ? request.settings.printer : undefined;
    if (prusa) {
      if (request.objectColors !== undefined || request.channelPalette !== undefined || request.materialChannel !== undefined ||
          (request.filamentProfileIds !== undefined && (!Array.isArray(request.filamentProfileIds) ||
            request.filamentProfileIds.some(id => id !== null)))) {
        throw new Error("Use the Prusa printer’s slot or tool assignments and built-in filament presets.");
      }
      if (request.prusaTools !== undefined && (!Array.isArray(request.prusaTools) || request.prusaTools.length !== request.parts.length ||
          [...request.prusaTools].some(tool => !Number.isInteger(tool) || tool < 0 || tool >= prusaRoutes[prusa].channels))) {
        throw new Error("Assign every model to a supported Prusa slot or tool.");
      }
    } else if (request.prusaTools !== undefined) {
      throw new Error("Prusa slot or tool assignments require a Prusa printer profile.");
    }
    const tuning = request.settings.objectTuning ?? {};
    const surfacePaint = request.settings.printer === "p1s" && request.settings.material === "pla"
      ? request.settings.surfacePaint ?? {} : {};
    if ((Object.keys(tuning).length || Object.keys(surfacePaint).length) && (!Array.isArray(request.objectIds) ||
        request.objectIds.length !== request.parts.length || new Set(request.objectIds).size !== request.parts.length ||
        request.objectIds.some(id => typeof id !== "string" || !printObjectId.test(id)))) {
      throw new Error("Match per-object slicing settings to the objects on this plate.");
    }
    const tuningForParts = Object.keys(tuning).length
      ? request.objectIds!.map(id => Object.hasOwn(tuning, id) ? tuning[id] : undefined) : [];
    const adaptive = request.settings.core?.adaptive === "slopes";
    if (adaptive && (request.parts.length !== 1 || tuningForParts.some(value => value?.band) || request.objectColors)) {
      throw new Error("Use adaptive layers with one object and without height-range modifiers.");
    }
    const spatial = adaptive || tuningForParts.some(Boolean);
    const vendor = isBambuOfflineModel(request.settings.printer);
    const aceOffline = request.settings.printer === "kobra3";
    if (vendor && (process.platform !== "darwin" || process.arch !== "arm64")) {
      throw new Error("This printer can only be prepared on an Apple Silicon Mac for now. Choose another printer, or open this project on one.");
    }
    const multicolor = request.objectColors !== undefined;
    if (multicolor && "singleMaterialPrimary" in printers[request.settings.printer]) {
      throw new Error("This printer profile supports one material on the primary nozzle.");
    }
    const channels = multicolor && Array.isArray(request.objectColors) ? [...new Set(request.objectColors)] : [];
    const paintForParts = Object.keys(surfacePaint).length ? request.objectIds!.map(id => surfacePaint[id]) : [];
    const allPaintSwatches = paintForParts.flatMap(colors => Object.values(colors ?? {}));
    const paintedSwatches = !multicolor && allPaintSwatches.every(swatch => swatch === (request.materialChannel ?? 0))
      ? [] : allPaintSwatches;
    if (paintedSwatches.length && (!multicolor || !request.packageForBambu || !Array.isArray(request.channelPalette) ||
        paintedSwatches.some(swatch => !request.channelPalette!.includes(swatch)))) {
      throw new Error("Match each painted surface to a PLA filament channel on this P1S plate.");
    }
    for (const swatch of paintedSwatches) {
      const channel = request.channelPalette!.indexOf(swatch) as FilamentChannel;
      if (!channels.includes(channel)) channels.push(channel);
    }
    if (multicolor && ((!request.packageForBambu && !vendor && !aceOffline) || request.settings.material !== "pla" ||
        !Array.isArray(request.objectColors) || request.objectColors.length !== request.parts.length ||
        channels.length < 2 || channels.length > (vendor ? 2 : 4) ||
        channels.some(channel => !Number.isInteger(channel) || channel < 0 || channel >= channels.length))) {
      throw new Error(vendor ? "Assign objects to one or two PLA filament groups." : aceOffline
        ? "Assign objects to two to four ACE Pro PLA filament channels."
        : "For a connected Bambu PLA job, assign two to four filament channels to the objects.");
    }
    const mixedTools = vendor && multicolor && request.settings.secondPrintTool === "petg";
    const p1s = request.settings.printer === "p1s";
    const purge = p1s && multicolor ? request.settings.purge : undefined;
    const count = multicolor ? channels.length : 1;
    const palette = multicolor ? request.channelPalette ?? channels.map((_, index) => index as FilamentChannel) : [];
    if (multicolor && (!Array.isArray(palette) || palette.length !== count ||
        new Set(palette).size !== count || palette.some(color => !Number.isInteger(color) || color < 0 || color > 3))) {
      throw new Error("Choose a different preview color for each filament channel.");
    }
    if (request.materialChannel !== undefined && (multicolor || !Number.isInteger(request.materialChannel) ||
        request.materialChannel < 0 || request.materialChannel > 3)) {
      throw new Error("Choose a valid single-filament tuning channel.");
    }
    const profileIds = request.filamentProfileIds ?? Array<string | null>(count).fill(null);
    if (!Array.isArray(profileIds) || profileIds.length !== count ||
        profileIds.some(key => key !== null && (request.settings.printer !== "p1s" ||
          !this.paths.filamentLibrary || typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key)))) {
      throw new Error("Choose valid P1S filament profiles.");
    }
    const controller = new AbortController(), signal = controller.signal;
    const id = request.id;
    let end!: () => void;
    const ended = new Promise<void>(resolve => { end = resolve; });
    this.active = { id, controller, ended };
    let root: string | undefined;
    try {
      if (prusa) {
        resolveSettings(request.settings);
        root = await mkdtemp(join(this.paths.workspace, "prusa-"));
        const route = prusaRoutes[prusa];
        const assignments = request.prusaTools ?? request.parts.map(() => 0);
        await workerJob(this.paths.worker, { op: "stage-prusa", bounds: route.bounds, parts: request.parts, assignments,
          path: join(root, "plate.3mf") }, signal);
        const { path, materialNames } = await runPrusaSlice(await this.prusaAppPath(),
          root, prusa, request.settings, signal);
        const { preview, hash } = await workerJob<{ preview: LayerPreview; hash: string }>(this.paths.worker,
          { op: "preview-prusa", model: prusa, setup: request.settings, names: materialNames, path }, signal);
        if (signal.aborted) throw new SliceCancelled("Slicing was cancelled.");
        const active = [...new Set(assignments)].sort();
        if (!preview.partial && JSON.stringify(preview.materials.map(item => item.tool)) !== JSON.stringify(active)) {
          throw new Error("The reviewed toolpath does not use the assigned Prusa slots or tools.");
        }
        const summary: SliceSummary = {
          id, ...(request.plateTitle ? { plateTitle: request.plateTitle } : {}), version: prusaVersion, printer: prusa,
          printerPreset: route.name, processPreset: route.process, material: request.settings.material,
          materialPreset: materialNames[active[0]], filamentNames: materialNames, connectedPackage: false, warnings: [],
          seconds: preview.seconds, grams: preview.grams, filamentMm: preview.filamentMm, layers: preview.layers.length,
          partial: preview.partial, findings: preview.findings, omittedFindings: preview.omittedFindings, materials: preview.materials,
        };
        await this.keepResult({ summary, root, path, hash, layers: preview.layers });
        root = undefined;
        return summary;
      }
      const selected = request.settings.printer;
      const printer = printPrinterFor(request.settings)!;
      const binary = isBambuOfflineModel(selected)
        ? await verifyBambuApp((await this.preferences()).bambuApp ?? defaultBambuApp, this.paths.workspace, signal)
        : await this.binary(signal);
      const presets = async () => {
        if (isBambuOfflineModel(selected)) {
          const stock = await loadBambuPresets(binary, selected);
          return { machine: stock.machine, process: stock.process, filament: stock[request.settings.material], secondary: mixedTools ? stock.petg : stock.matte };
        }
        if (selected === "custom") return { ...customPresets(request.settings.customPrinter!, request.settings.material), secondary: undefined };
        const keys = [`${selected}-machine`, `${selected}-process`, `${selected}-${request.settings.material}`] as Preset[];
        const root = await this.profiles(isCrossBrandPrinter(selected) ? [...keys] : undefined);
        const [machine, process, filament] = await Promise.all(keys.map(key => readPreset(root, key)));
        return { machine, process, filament, secondary: undefined };
      };
      const { machine, process, filament, secondary } = await presets();
      if (signal.aborted) throw new SliceCancelled("Slicing was cancelled.");
      root = await mkdtemp(join(this.paths.workspace, "job-"));
      const stage = root;
      await Promise.all(["data", "temp", "sliced"].map(name => mkdir(join(stage, name))));
      const imported = await Promise.all(profileIds.map(id => id === null ? null : this.paths.filamentLibrary!.read(id)));
      if (imported.some(profile => profile && profile.material !== request.settings.material)) {
        throw new Error("Each imported filament must match the selected material.");
      }
      const filamentNames = imported.map((profile, index) => profile?.name ??
        (secondary && index === 1 ? String(secondary.name) : printer.materials[request.settings.material]));
      const adjustments = imported.map((profile, index) => {
        const tuning = p1s ? request.settings.materialTuning?.[request.settings.material]?.[palette[index] ?? request.materialChannel ?? 0] : undefined;
        const temperature = tuning?.temperature;
        if (temperature !== undefined) {
          const limit = (key: string) => {
            const value = (filament as Record<string, unknown>)[key];
            return Number(Array.isArray(value) ? value[0] : value);
          };
          const lower = limit("nozzle_temperature_range_low");
          const upper = limit("nozzle_temperature_range_high");
          if ((Number.isFinite(lower) && temperature < lower) || (Number.isFinite(upper) && temperature > upper)) {
            throw new Error("Choose a nozzle temperature within the selected filament preset’s range.");
          }
        }
        return { ...profile?.tuning, ...materialOverrides(tuning, purge?.minimumPrime) };
      });
      const colors = palette.map(color => filamentChannels[color].color);
      const filamentFiles = imported.map((_, index) => `filament-${index}.json`);
      const stagePreset = (name: string, preset: unknown) =>
        writeFile(join(stage, name), JSON.stringify(preset), { flag: "wx" });
      await Promise.all([
        stagePreset("machine.json", machine),
        stagePreset("process.json", { ...process, ...processOverrides(request.settings),
          ...(purge && Object.keys(purge).length ? { enable_prime_tower: "1" } : {}),
          ...(purge?.towerWidth === undefined ? {} : { prime_tower_width: String(purge.towerWidth) }),
          ...(aceOffline && multicolor ? { wipe_tower_x: ["170"], wipe_tower_y: ["130"] } : {}), ...(vendor ? { enable_arc_fitting: "0" } : {}) }),
        ...imported.map((profile, index) => stagePreset(filamentFiles[index], {
          ...(secondary && index === 1 ? secondary : filament), ...adjustments[index],
          ...(profile ? { name: profile.name, filament_vendor: [profile.brand] } : {}),
          ...(multicolor ? { filament_colour: [colors[index]] } : {}),
        })),
      ]);
      const paint = paintedSwatches.length ? paintForParts.map(colors => colors &&
        Object.fromEntries(Object.entries(colors).map(([direction, swatch]) => [direction, palette.indexOf(swatch)])) as SurfaceColors | undefined) : undefined;
      const exclusions = machine.bed_exclude_area;
      const structuredPlate = request.packageForBambu || vendor || spatial || (aceOffline && multicolor);
      if (structuredPlate && (!Array.isArray(exclusions) || !exclusions.every(p => typeof p === "string"))) {
        throw new Error("The verified printer profile is missing its bed exclusions.");
      }
      await workerJob(this.paths.worker, { op: "stage", bounds: printer.bounds, parts: request.parts,
        machineBounds: "machineBounds" in printer ? printer.machineBounds : undefined,
        geometry: selected === "custom" ? customBed(request.settings.customPrinter!) : undefined,
        path: join(stage, "plate.3mf"), objectColors: request.objectColors, paint,
        exclusions: structuredPlate ? exclusions : undefined,
        spatial: spatial ? {
          settings: tuningForParts, layerHeight: resolveSettings(request.settings).layer_height,
          adaptiveFirstHeight: adaptive ? Number("initial_layer_print_height" in process ? process.initial_layer_print_height : 0.2) : undefined,
        } : undefined }, signal);
      const packageName = "connected.gcode.3mf";
      const connectedArgs = request.packageForBambu ? ["--export-3mf", packageName] : [];
      const run = await runOrcaProcess(binary, ["--debug","2","--datadir", "data", "--load-settings", "machine.json;process.json",
        "--load-filaments", filamentFiles.join(";"), "--arrange", "0", "--orient", "0", "--slice", vendor ? "1" : "0",
        "--outputdir", "sliced", "--export-settings", "effective.json",
        ...(vendor ? bambuRoutingArgs(count) : ["--export-statistics", ...connectedArgs,
          ...((purge && Object.keys(purge).length) || (aceOffline && multicolor) ? ["--filament-colour", colors.join(";")] : [])]), "plate.3mf"],
        stage, signal, 300_000, join(stage, "temp"), vendor ? "Bambu Studio" : undefined);
      if (run.code !== 0 && aceOffline && multicolor && /prime tower.{0,160}(?:collision|exclusion)/i.test(run.log)) {
        throw new Error("The ACE Pro prime tower needs more space. Move objects away from the tower near X 170, Y 130 and slice again.");
      }
      if (run.code !== 0) throw new Error(vendor
        ? `Bambu Studio could not slice this plate (exit ${run.code ?? "unknown"}). Review its surface and placement in Print Studio.`
        : summarizeFailure(run.log, run.code));
      const path = join(stage, "sliced", "plate_1.gcode");
      const [bytes, statsText, settingsText, second] = await Promise.all([
        readBounded(path, maxGcodeBytes), readBounded(join(stage, "sliced", vendor ? "result.json" : "plate_1.statistics.json"), 16_000_000),
        readBounded(join(stage, "effective.json"), 2_000_000), readable(join(stage, "sliced", "plate_2.gcode")),
      ]);
      if (second || bytes.length < 256) throw new Error("The slicer did not return a complete single-plate job.");
      const effective = JSON.parse(new TextDecoder().decode(settingsText));
      verifyEffective(effective, request.settings, filamentNames);
      if (mixedTools && JSON.stringify(effective.filament_type) !== '["PLA","PETG"]') {
        throw new Error("Bambu Studio changed the selected polymer for one or more PrintTools.");
      }
      if (purge && Object.keys(purge).length && effective.enable_prime_tower !== "1") {
        throw new Error("OrcaSlicer did not enable the requested prime tower.");
      }
      if (purge?.towerWidth !== undefined && Number(effective.prime_tower_width) !== purge.towerWidth) {
        throw new Error("OrcaSlicer changed the requested prime-tower width.");
      }
      adjustments.forEach((tuning, channel) => {
        for (const [key, [expected]] of Object.entries(tuning)) {
          const values: unknown[] = Array.isArray(effective[key]) ? effective[key] : [effective[key]];
          const stride = values.length / count;
          if (!Number.isInteger(stride) || stride < 1 ||
              values.slice(channel * stride, (channel + 1) * stride).some(value => Number(value) !== Number(expected))) {
            throw new Error(`OrcaSlicer changed ${key} for ${filamentNames[channel]}. Review the filament settings.`);
          }
        }
      });
      const parsed = await workerJob<LayerPreview>(this.paths.worker, { op: "preview", path,
        options: { firmware: "firmware" in printer ? printer.firmware : undefined, prusaMk4s: selected === "mk4s", neptune4Pro: selected === "neptune4pro", bambuNozzles: vendor ? Array.from({ length: count }, (_, index) => index) : undefined, bambuAms: multicolor && !vendor && !aceOffline, p2sAuxiliaryFan: selected === "p2s", a2lDetection: selected === "a2l", x1Inspection: selected === "x1c" || selected === "x1" || selected === "x1e", aSeries: multicolor && (selected === "a1" || selected === "a1mini" || selected === "a2l") }, stats: JSON.parse(new TextDecoder().decode(statsText)) }, signal);
      if ("singleMaterialPrimary" in printer &&
          (!parsed.partial && (parsed.materials.length !== 1 || parsed.materials[0].tool !== 0))) {
        throw new Error("The reviewed toolpath did not use the primary filament channel.");
      }
      if (multicolor && (parsed.partial || parsed.materials.length !== count ||
          parsed.materials.some((material, index) => material.tool !== index ||
            material.color?.toUpperCase() !== colors[index]))) {
        const issues = parsed.findings.filter(finding => finding.effect === "partial-toolpath")
          .slice(0, 8).map(finding => finding.command).join(", ");
        throw new Error(`${printer.label}: the reviewed toolpath must contain extrusion from every selected filament${issues ? ` (unreviewed commands: ${issues})` : ""}.`);
      }
      const gcodeHash = digest(bytes);
      let connected: Result["connected"];
      if (request.packageForBambu && isLocalBambuModel(selected)) {
        const packagePath = join(stage, "sliced", packageName);
        const verified = await workerJob<{ container: string; toolpath: string }>(this.paths.worker,
          { op: "check-connected-plate", path: packagePath, model: selected }, signal);
        if (verified.toolpath !== gcodeHash) {
          throw new Error("The Bambu Connect file differs from the reviewed toolpath. Generate an offline preview to export G-code.");
        }
        connected = { path: packagePath, hash: verified.container };
      }
      const warnings = /need(?:s)? support|support.+disabled|unsupported overhang/i.test(run.log)
        ? [`${vendor ? "Bambu Studio" : "OrcaSlicer"} flagged a possible support issue. Review the toolpaths before using the file.`] : [];
      if (selected === "custom") {
        const bed = customBed(request.settings.customPrinter!);
        for (const layer of parsed.layers) {
          for (let i = 0; i < layer.segments.length; i += 5) {
            layer.segments[i] += bed.offset[0];
            layer.segments[i + 1] += bed.offset[1];
            layer.segments[i + 2] += bed.offset[0];
            layer.segments[i + 3] += bed.offset[1];
          }
        }
      }
      const summary: SliceSummary = { id, ...(request.plateTitle ? { plateTitle: request.plateTitle } : {}), ...(selected === "custom" ? { customPrinter: request.settings.customPrinter } : {}), version: vendor ? bambuOfflineVersion : orcaVersion,
        ...(vendor ? { nozzleRoutes: Array.from({ length: count }, (_, index) => index) } : {}), seconds: parsed.seconds, grams: parsed.grams,
        filamentMm: parsed.filamentMm, layers: parsed.layers.length, printer: selected, printerPreset: printer.name,
        processPreset: printer.process, material: request.settings.material, materialPreset: filamentNames[0], warnings,
        filamentNames, connectedPackage: Boolean(connected), partial: parsed.partial, findings: parsed.findings, omittedFindings: parsed.omittedFindings, materials: parsed.materials };
      await this.keepResult({ root, path, summary, hash: gcodeHash, layers: parsed.layers, connected });
      root = undefined;
      return summary;
    } catch (error) {
      if (signal.aborted || error instanceof SliceCancelled) return { cancelled: true };
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new Error(prusa ? "PrusaSlicer did not return the expected local G-code file." : vendor ? "Bambu Studio did not return the expected local files. Check the 2.9.2 installation." :
          "An OrcaSlicer file is missing. Verify the 2.5.3 installation and local presets.");
      }
      throw error;
    } finally {
      if (root) await rm(root, { recursive: true, force: true }).catch(() => undefined);
      this.active = undefined;
      end();
    }
  }
  private async keepResult(result: Result) {
    const previous = this.result;
    this.result = result;
    if (previous) await rm(previous.root, { recursive: true, force: true }).catch(() => undefined);
  }
  async discard(id: string) {
    const previous = this.result;
    if (!previous || previous.summary.id !== id) return;
    this.result = undefined;
    await rm(previous.root, { recursive: true, force: true }).catch(() => undefined);
  }
  layer(id: string, index: number, through = false): LayerView {
    const result = this.result;
    const layer = result?.layers[index];
    if (!Number.isSafeInteger(index) || typeof through !== "boolean" || !result || id !== result.summary.id || !layer) {
      throw new Error("That preview layer is no longer available.");
    }
    const thickness = Math.max(0, layer.z - (result.layers[index - 1]?.z ?? 0));
    if (!through || index === 0) return { ...layer, thickness };
    const earlier = result.layers.slice(0, index);
    const count = earlier.reduce((sum, entry) => sum + entry.tools.length, 0);
    const step = Math.max(1, Math.ceil(count / 80_000));
    const visible = Math.ceil(count / step);
    const segments = new Float32Array(visible * 5);
    const tools = new Uint8Array(visible);
    let start = 0, output = 0;
    for (const entry of earlier) {
      for (let i = (step - start % step) % step; i < entry.tools.length; i += step) {
        segments.set(entry.segments.subarray(i * 5, i * 5 + 5), output * 5);
        tools[output++] = entry.tools[i];
      }
      start += entry.tools.length;
    }
    return { ...layer, thickness, context: { segments, tools, sampled: step > 1 } };
  }
  requireExportable(id: string) {
    const result = this.result;
    if (!result || result.summary.id !== id) throw new Error("Generate an updated preview before exporting.");
    if (result.summary.partial) throw new Error("This toolpath preview is incomplete. Export is unavailable.");
    return result;
  }
  async reviewedBytes(result: Result) {
    const bytes = await readBounded(result.path, maxGcodeBytes);
    if (digest(bytes) !== result.hash || this.result !== result) throw new Error("The slice changed. Generate a new preview first.");
    return bytes;
  }
  async reviewedBambuPackage(result: Result) {
    if (!result.connected) throw new Error("Generate a Bambu Connect preview first.");
    const bytes = await readBounded(result.connected.path, maxConnectedPackageBytes);
    if (digest(bytes) !== result.connected.hash || this.result !== result) {
      throw new Error("The reviewed Bambu Connect file changed. Generate a new preview first.");
    }
    return bytes;
  }
  async export(id: string, destination: string) {
    const result = this.requireExportable(id);
    const bytes = await this.reviewedBytes(result);
    await writeAtomic(destination, bytes, async () => {
      if (this.requireExportable(id) !== result) throw new Error("The slice changed. Generate a new preview first.");
    });
  }
  // macOS keeps the app running after its window closes, so a new window needs the slicer again.
  reopen() { this.closing = false; }
  async close() {
    this.closing = true;
    const update = this.orcaUpdate;
    const active = this.active;
    update?.controller.abort();
    active?.controller.abort();
    await Promise.all([update?.done, active?.ended]);
    const previous = this.result;
    this.result = undefined;
    if (previous) await rm(previous.root, { recursive: true, force: true }).catch(() => undefined);
  }
}
