import { isTurntableWebM } from "../interchange/turntable-video";
import { NetworkPrinter } from "./network-printer";
import { networkNames, type NetworkPairing } from "../printer/network";
import { isPrusaModel, prusaVersion } from "../print/prusa-routes";
import { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, session, shell, type IpcMainInvokeEvent } from "electron";
import { randomUUID } from "node:crypto";
import { basename, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { maxModelBytes, type Project } from "../create/design";
import { archiveLimit } from "../library/zip";
import { Slicer } from "./slicer";
import { RecoveryStore } from "./recovery";
import { AiService } from "./ai-service";
import { aiProviders, type AiImage, type AiProviderId } from "../ai/providers";
import type { AiSetup } from "../ai/api";
import { ResinSlicer } from "./resin-slicer";
import { isResinFormat, resinProfile, type ResinRequest } from "../print/resin";
import { FilamentLibrary } from './filament-library';
import { filamentChannels } from '../print/filaments';
import { BambuLocal } from "./bambu-local";
import type { LocalPairing } from "../printer/local";
import type { LocalFeed } from "../printer/local";
import { maxPrinterProfileBytes, printerProfileExtension, validateCustomPrinter } from "../print/custom-printer";
import { isBambuOfflineModel, printers } from "../print/setup";
import { feederLabel } from "../printer/bambu-models";
import { handoffBambuJob } from "./bambu-handoff";
import { routeName, type HandoffRequest } from "../printer/bambu";
import type { SliceRequest } from "../print/api";
import { maxDabbleBytes } from "../interchange/dabble-limit";
import { archiveJob, hashFile, readBounded, writeAtomic } from "./files";
import type { ImportedMesh } from "../interchange/mesh-part";
import { exchangeLabels, meshFormats, type ExportFileFormat, type MeshFormat } from "../interchange/formats";
import { partBundleExtension, type PartBundle } from "../create/part-bundle";
import { maxDrawingPdfBytes } from "../interchange/drawing-sheet";
import { isRasterFormat, maxRasterBytes, rasterInfo, type RasterFormat } from "../interchange/raster";
import { maxStepBytes, stepSignature } from "../interchange/step";
import { maxPlyBytes, plyExportHeader } from "../interchange/ply";
import { glbMagic, maxGltfBytes } from "../interchange/gltf";
import { maxObjBytes, objHeader } from "../interchange/obj-export";
import { maxThreeMfBytes } from "../interchange/three-mf";

const page = "studio://app/index.html";
const maxSvgBytes = 512 * 1024;
const objFilter = { name: "Wavefront OBJ", extensions: ["obj"] };
const svgFilter = { name: "SVG artwork", extensions: ["svg"] };
const contentPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; worker-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const resources = new Set(["/index.html", "/renderer.js", "/renderer.css", "/geometry-worker.js"]);
protocol.registerSchemesAsPrivileged([{ scheme: "studio", privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true,
} }]);

let window: BrowserWindow | null = null;
let busy = false;
let dirty = false;
let confirmingClose = false;
let slicer: Slicer;
let resin: ResinSlicer;
let recovery: RecoveryStore;
let ai: AiService;
let lastCrash = 0;
const localPrinter = new BambuLocal();
const networkPrinter = new NetworkPrinter();
let printWorkspace: string | undefined;
let printCleanup: Promise<void> | undefined;
async function cleanupPrint() {
  ai?.close();
  await Promise.all([slicer?.close(), resin?.close(), recovery?.settled()]);
  if (printWorkspace) await rm(printWorkspace, { recursive: true, force: true }).catch(() => undefined);
}
type FileState = { path: string; hash: string; id: string; revision: number };
const files = new Map<string, FileState>();
function remember(state: FileState) {
  const token = randomUUID();
  files.set(token, state);
  if (files.size > 32) files.delete(files.keys().next().value!);
  return token;
}
const dist = () => join(app.getAppPath(), "dist");
const worker = () => join(dist(), "archive-worker.cjs");
const currentWindow = () => {
  if (!window || window.isDestroyed()) throw new Error("The studio window is unavailable.");
  return window;
};
function authorized(event: Pick<IpcMainInvokeEvent, "senderFrame" | "sender">) {
  return event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame &&
    event.senderFrame?.url === page;
}
const tidyName = (input: unknown) => typeof input === "string"
  ? input.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").trim().slice(0, 95) || "Untitled"
  : "Untitled";
const projectFilter = { name: "3D Studio project", extensions: ["3dstudio"] };
const stlFilter = { name: "STL model", extensions: ["stl"] };
const threeMfFilter = { name: "3MF model", extensions: ["3mf"] };
const modelFilters = { webm: { name: "WebM video", extensions: ["webm"] }, pdf: { name: "PDF drawing sheet", extensions: ["pdf"] }, stl: stlFilter, "3mf": threeMfFilter, svg: svgFilter, obj: objFilter,
  glb: { name: "Binary glTF", extensions: ["glb"] }, gltf: { name: "glTF", extensions: ["gltf"] },
  ply: { name: "PLY model", extensions: ["ply"] }, step: { name: "STEP model", extensions: ["step", "stp"] },
  png: { name: "PNG image", extensions: ["png"] }, jpg: { name: "JPEG image", extensions: ["jpg", "jpeg"] } };
function handle<T extends unknown[], R>(channel: string, action: (...args: T) => Promise<R>) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!authorized(event)) throw new Error("The request could not be verified.");
    if (busy) throw new Error("Finish the current file operation first.");
    busy = true;
    try { return await action(...args as T); } finally { busy = false; }
  });
}
function revised(project: Project, revision: number) {
  return { ...project, revision };
}
function direct<T extends unknown[], R>(channel: string, action: (...args: T) => Promise<R> | R) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!authorized(event)) throw new Error("The request could not be verified.");
    return action(...args as T);
  });
}
async function possibleHash(path: string) {
  try { await stat(path); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  return hashFile(path);
}

// Two copies of the app would overwrite each other's settings and recovery copy.
const firstInstance = app.requestSingleInstanceLock();
if (!firstInstance) app.quit();
app.on("second-instance", () => {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.focus();
});

if (firstInstance) app.whenReady().then(async () => {
  // Discovers an engine from the current install; each slice runs in a private directory.
  printWorkspace = await mkdtemp(join(app.getPath("temp"), "3d-studio-orca-"));
  // The externally staged profiles live on disk outside the bundled app.asar.
  const presetSearchRoot = app.isPackaged ? process.resourcesPath : app.getAppPath();
  const filamentLibrary = new FilamentLibrary(join(app.getPath('userData'), 'filament-library'));
  slicer = new Slicer({ filamentLibrary, display: presetSearchRoot, workspace: printWorkspace,
    worker: join(dist(), "slice-worker.cjs"), managedOrca: join(app.getPath("userData"), "slicer-engines"),
    preferences: join(app.getPath("userData"), "orca-paths.json") });
  resin = new ResinSlicer({ workspace: printWorkspace, worker: join(dist(), "slice-worker.cjs"),
    engine: () => slicer.prusaAppPath(), appVersion: app.getVersion() });
  recovery = new RecoveryStore(join(app.getPath("userData"), "recovery"), {
    encode: project => archiveJob(worker(), { kind: "save", project, appVersion: app.getVersion() }),
    decode: bytes => archiveJob(worker(), { kind: "open", bytes }),
  });
  ai = new AiService(join(app.getPath("userData"), "ai-services.json"), {
    // Linux without a password store would only disguise the key, so it is not written there.
    available: async () => await safeStorage.isAsyncEncryptionAvailable() &&
      (process.platform !== "linux" || !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend())),
    seal: text => safeStorage.encryptStringAsync(text),
    open: async data => (await safeStorage.decryptStringAsync(data)).result,
  }, (url, init) => net.fetch(url, init));
  protocol.handle("studio", async request => {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.host !== "app" || !resources.has(url.pathname)) {
      return new Response("Resource unavailable", { status: 404 });
    }
    const source = await net.fetch(pathToFileURL(join(dist(), url.pathname.slice(1))).href);
    const headers = new Headers(source.headers);
    headers.set("Content-Security-Policy", url.pathname === "/geometry-worker.js"
      ? contentPolicy.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
      : contentPolicy);
    headers.set("X-Content-Type-Options", "nosniff");
    if (url.pathname.endsWith(".js")) headers.set("Content-Type", "text/javascript");
    return new Response(source.body, { headers, status: source.status });
  });
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_web, _name, callback) => callback(false));

  handle("studio:import-model", async (format?: MeshFormat) => {
    if (format !== undefined && !meshFormats.includes(format)) throw new Error("Choose a supported 3D model format.");
    const choice = await dialog.showOpenDialog(currentWindow(), {
      title: format ? `Import ${exchangeLabels[format]}` : "Import a model",
      filters: [format ? modelFilters[format] : { name: "3D models", extensions: [...meshFormats, "stp"] }],
      properties: ["openFile"] });
    if (choice.canceled) return null;
    const path = choice.filePaths[0];
    const extension = extname(path).toLowerCase();
    if (format && !modelFilters[format].extensions.includes(extension.slice(1))) throw new Error(`Choose a .${format} file.`);
    if (extension === ".stl") {
      return { format: "stl", asset: { name: basename(path), path: `assets/${randomUUID()}.stl`,
        bytes: await readBounded(path, maxModelBytes) } };
    }
    if (extension === ".obj") {
      const bytes = await readBounded(path, maxObjBytes);
      const model = await archiveJob<ImportedMesh>(worker(), { kind: "import-obj", bytes, name: basename(path) });
      return { format: "obj", ...model };
    }
    if (extension === ".glb" || extension === ".gltf") {
      const format = extension === ".glb" ? "glb" : "gltf";
      const bytes = await readBounded(path, maxGltfBytes);
      const model = await archiveJob<ImportedMesh>(worker(), { kind: "import-gltf", bytes, path, format });
      return { format, ...model };
    }
    if (extension === ".ply") {
      const bytes = await readBounded(path, maxPlyBytes);
      const model = await archiveJob<ImportedMesh>(worker(), { kind: "import-ply", bytes, name: basename(path) });
      return { format: "ply", ...model };
    }
    if (extension === ".step" || extension === ".stp") {
      const bytes = await readBounded(path, maxStepBytes);
      const model = await archiveJob<ImportedMesh>(worker(), { kind: "import-step", bytes, name: basename(path) });
      return { format: "step", ...model };
    }
    if (extension !== ".3mf") throw new Error("Choose a supported 3D model format.");
    const bytes = await readBounded(path, maxThreeMfBytes);
    const model = await archiveJob<ImportedMesh>(worker(), { kind: "import-three-mf", bytes });
    return { format: "3mf", ...model };
  });
  handle("studio:import-raster", async (format: RasterFormat) => {
    if (!isRasterFormat(format)) throw new Error("Choose PNG or JPG.");
    const filter = modelFilters[format];
    const choice = await dialog.showOpenDialog(currentWindow(), { title: `Import ${exchangeLabels[format]}`,
      filters: [filter], properties: ["openFile"] });
    if (choice.canceled) return null;
    const path = choice.filePaths[0];
    if (!filter.extensions.includes(extname(path).toLowerCase().slice(1))) throw new Error(`Choose a ${filter.name}.`);
    const bytes = await readBounded(path, maxRasterBytes);
    rasterInfo(bytes, format);
    return { name: basename(path), bytes };
  });
  handle("studio:import-svg", async () => {
    const choice = await dialog.showOpenDialog(currentWindow(), { title: "Import SVG artwork",
      filters: [svgFilter], properties: ["openFile"] });
    if (choice.canceled) return null;
    const path = choice.filePaths[0];
    if (extname(path).toLowerCase() !== ".svg") throw new Error("Choose an SVG file.");
    const bytes = await readBounded(path, maxSvgBytes);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { name: basename(path), text };
  });
  const partBundleFilter = { name: "3D Studio Part Bundle", extensions: [partBundleExtension] };
  const partBundleSuffix = `.${partBundleExtension}`;
  handle("studio:import-part-bundle", async () => {
    const choice = await dialog.showOpenDialog(currentWindow(), { title: "Import Part Bundle",
      filters: [partBundleFilter], properties: ["openFile"] });
    if (choice.canceled) return null;
    const path = choice.filePaths[0];
    if (extname(path).toLowerCase() !== partBundleSuffix) throw new Error(`Choose a ${partBundleSuffix} file.`);
    const bytes = await readBounded(path, archiveLimit);
    const bundle = await archiveJob<PartBundle>(worker(), { kind: "open-part-bundle", bytes });
    return { name: basename(path), bundle };
  });
  handle("studio:export-part-bundle", async (bundle: PartBundle) => {
    if (!bundle || typeof bundle.title !== "string") throw new Error("The part bundle is incomplete.");
    const choice = await dialog.showSaveDialog(currentWindow(), { title: "Export Part Bundle",
      defaultPath: `${tidyName(bundle.title)}${partBundleSuffix}`, filters: [partBundleFilter] });
    if (choice.canceled || !choice.filePath) return null;
    const path = choice.filePath;
    if (extname(path).toLowerCase() !== partBundleSuffix) throw new Error(`Use a ${partBundleSuffix} extension.`);
    const bytes = await archiveJob<Uint8Array>(worker(), { kind: "save-part-bundle", bundle, appVersion: app.getVersion() });
    await writeAtomic(path, bytes);
    return basename(path);
  });
  handle("studio:regenerate-dabble-text", (recipe: unknown) =>
    archiveJob(worker(), { kind: "regenerate-dabble-text", recipe }));
  handle("studio:open-project", async (dabbleOnly?: boolean) => {
    const dabbleFilter = { name: "DabbleCAD Project", extensions: ["dabble"] };
    const filters = dabbleOnly === true ? [dabbleFilter] : [{ name: "Design Projects", extensions: ["3dstudio", "dabble"] },
      projectFilter, dabbleFilter];
    const choice = await dialog.showOpenDialog(currentWindow(), { title: dabbleOnly === true ? "Import DabbleCAD Project" : "Open a design project",
      filters, properties: ["openFile"] });
    if (choice.canceled) return null;
    const path = choice.filePaths[0];
    const extension = extname(path).toLowerCase();
    if (extension === ".dabble") {
      const bytes = await readBounded(path, maxDabbleBytes);
      const result = await archiveJob<{ project: Project; warnings: string[] }>(worker(), { kind: "import-dabble", bytes, name: basename(path) });
      return { ...result, name: basename(path) };
    }
    if (dabbleOnly === true || extension !== ".3dstudio") {
      throw new Error(dabbleOnly === true ? "Choose a .dabble file." : "Choose a .3dstudio project file or a .dabble export.");
    }
    const bytes = await readBounded(path, archiveLimit);
    const { project, hash } = await archiveJob<{ project: Project; hash: string }>(worker(), { kind: "open", bytes });
    const token = remember({ path, hash, id: project.id, revision: project.revision });
    return { project, name: basename(path), token };
  });
  handle("studio:save-project", async (project: Project, token?: string, copy = false) => {
    if (!project || typeof project.title !== "string") throw new Error("The project is incomplete.");
    const stored = typeof token === "string" ? files.get(token) : undefined;
    const existing = stored?.id === project.id ? stored : undefined;
    if (token && !existing && !copy) throw new Error("The active file has changed. Use Save a Copy.");
    if (existing && project.revision !== existing.revision) throw new Error("This project changed. Use Save a Copy.");
    let path = existing && !copy ? existing.path : undefined;
    if (!path) {
      const choice = await dialog.showSaveDialog(currentWindow(), { title: copy ? "Save a copy" : "Save project",
        defaultPath: `${tidyName(project.title)}.3dstudio`, filters: [projectFilter] });
      if (choice.canceled || !choice.filePath) return null;
      path = choice.filePath;
      if (extname(path).toLowerCase() !== ".3dstudio") throw new Error("Save the project with a .3dstudio extension.");
      if (copy && path === existing?.path) throw new Error("Choose a new file name for the copy.");
    }
    const destination = path;
    const originalHash = existing && !copy ? existing.hash : await possibleHash(destination);
    const revision = copy ? 1 : project.revision + 1;
    const { bytes, hash } = await archiveJob<{ bytes: Uint8Array; hash: string }>(worker(), {
      kind: "save", project: revised(project, revision), appVersion: app.getVersion(),
    });
    await writeAtomic(destination, bytes, async () => {
      if (await possibleHash(destination) !== originalHash) {
        throw new Error("This file changed outside 3D Studio. Use Save a Copy to keep both versions.");
      }
    });
    if (token) files.delete(token);
    const nextToken = remember({ path: destination, hash, id: project.id, revision });
    return { name: basename(destination), token: nextToken, revision };
  });
  handle("studio:export-model", async (format: ExportFileFormat, bytes: Uint8Array, name: string) => {
    if (!Object.hasOwn(modelFilters, format)) throw new Error("Choose a supported export format.");
    const label = exchangeLabels[format];
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < (format === "stl" || format === "3mf" ? 134 : 32)) throw new Error(`Invalid ${label} export.`);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    const valid = format === "webm" ? isTurntableWebM(bytes) : format === "pdf" ? bytes.byteLength <= maxDrawingPdfBytes &&
      new TextDecoder().decode(bytes.subarray(0, 9)).startsWith("%PDF-1.7") &&
      new TextDecoder().decode(bytes.subarray(-6)) === "%%EOF\n" :
      isRasterFormat(format) ? !!rasterInfo(bytes, format) : format === "svg" ? bytes.byteLength <= maxSvgBytes &&
      new TextDecoder().decode(bytes.subarray(0, 40)).startsWith('<svg xmlns="http://www.w3.org/2000/svg"') :
      format === "obj" ? bytes.byteLength <= maxObjBytes &&
      new TextDecoder().decode(bytes.subarray(0, objHeader.length)) === objHeader :
      format === "step" ? bytes.byteLength <= maxStepBytes &&
      new TextDecoder().decode(bytes.subarray(0, stepSignature.length)) === stepSignature :
      format === "ply" ? bytes.byteLength <= maxPlyBytes &&
      new TextDecoder().decode(bytes.subarray(0, plyExportHeader.length)) === plyExportHeader :
      format === "glb" ? bytes.byteLength <= maxGltfBytes && view.getUint32(0, true) === glbMagic &&
      view.getUint32(4, true) === 2 && view.getUint32(8, true) === bytes.byteLength :
      format === "gltf" ? bytes.byteLength <= maxGltfBytes &&
      new TextDecoder().decode(bytes.subarray(0, 64)).startsWith('{"asset":{"version":"2.0","generator":"3D Studio"}') :
      format === "stl" ? bytes.byteLength <= 50_000_084 &&
      84 + view.getUint32(80, true) * 50 === bytes.byteLength :
      bytes.byteLength <= maxThreeMfBytes && view.getUint32(0, true) === 0x04034b50;
    if (!valid) throw new Error(`The geometry engine did not produce a valid ${label} file.`);
    const choice = await dialog.showSaveDialog(currentWindow(), { title: `Export ${label}`,
      defaultPath: `${tidyName(name)}.${format}`, filters: [modelFilters[format]] });
    if (choice.canceled || !choice.filePath) return null;
    const path = choice.filePath;
    if (!modelFilters[format].extensions.includes(extname(path).toLowerCase().slice(1))) {
      throw new Error(`Use a .${format} extension for this export.`);
    }
    await writeAtomic(path, bytes);
    return basename(path);
  });
  direct("studio:print-engine", (printer: unknown) => slicer.status(printer));
  handle("studio:choose-print-engine", async (printer: unknown) => {
    const vendor = isBambuOfflineModel(printer);
    const prusa = isPrusaModel(printer);
    const name = prusa ? "PrusaSlicer" : vendor ? "Bambu Studio" : "OrcaSlicer";
    const result = await dialog.showOpenDialog(currentWindow(), {
      title: `Choose ${name} ${prusa ? prusaVersion : vendor ? "2.9.2" : "2.5.3"}`, properties: ["openFile"],
      ...(process.platform === "darwin" ? { filters: [{ name: `${name} application`, extensions: ["app"] }] } : {}),
    });
    return result.canceled || !result.filePaths[0] ? slicer.status(printer) : slicer.chooseBinary(result.filePaths[0], printer);
  });
  handle("studio:choose-print-profiles", async (printer: unknown) => {
    const result = await dialog.showOpenDialog(currentWindow(), { title: "Choose the 2.5.3 presets folder", properties: ["openDirectory"] });
    return result.canceled || !result.filePaths[0] ? slicer.status(printer) : slicer.chooseProfiles(result.filePaths[0], printer);
  });
  handle("studio:import-printer-profile", async () => {
    const choice = await dialog.showOpenDialog(currentWindow(), {
      title: "Import a 3D Studio printer profile", properties: ["openFile"],
      filters: [{ name: "3D Studio printer profile", extensions: ["json"] }],
    });
    if (choice.canceled || !choice.filePaths[0]) return null;
    const bytes = await readBounded(choice.filePaths[0], maxPrinterProfileBytes);
    let profile: unknown;
    try { profile = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
    catch { throw new Error("Choose a valid 3D Studio printer profile JSON file."); }
    validateCustomPrinter(profile);
    return profile;
  });
  handle("studio:export-printer-profile", async (profile: unknown) => {
    validateCustomPrinter(profile);
    const choice = await dialog.showSaveDialog(currentWindow(), {
      title: "Export printer profile", defaultPath: `${tidyName(profile.name)}${printerProfileExtension}`,
      filters: [{ name: "3D Studio printer profile", extensions: ["json"] }],
    });
    if (choice.canceled || !choice.filePath) return null;
    if (!choice.filePath.toLowerCase().endsWith(printerProfileExtension)) {
      throw new Error(`Save the printer profile with the ${printerProfileExtension} extension.`);
    }
    await writeAtomic(choice.filePath, new TextEncoder().encode(JSON.stringify(profile, null, 2) + "\n"));
    return basename(choice.filePath);
  });
  direct("studio:resin-engine", (format: unknown) => resin.status(format));
  handle("studio:choose-resin-engine", async (format: unknown) => {
    if (!isResinFormat(format)) throw new Error("Choose a supported resin printer.");
    const result = await dialog.showOpenDialog(currentWindow(), {
      title: `Choose PrusaSlicer ${prusaVersion}`, properties: ["openFile"],
      filters: [{ name: "PrusaSlicer application", extensions: [process.platform === "darwin" ? "app" : "exe"] }],
    });
    return result.canceled || !result.filePaths[0] ? resin.status(format) : slicer.choosePrusaApp(result.filePaths[0], resinProfile(format).vendor);
  });
  direct("studio:slice-resin", (request: ResinRequest) => resin.start(request));
  direct("studio:resin-layer", (id: string, index: number) => resin.layer(id, index));
  direct("studio:cancel-resin", (id: string) => resin.cancel(id));
  direct("studio:discard-resin", (id: string) => resin.discard(id));
  handle("studio:export-resin", async (id: string, name: string) => {
    const { printer, extension } = resinProfile(resin.requireReviewed(id).summary.format);
    const file = await dialog.showSaveDialog(currentWindow(), {
      title: `Export ${extension.toUpperCase()} file`, defaultPath: `${tidyName(name)}.${extension}`,
      filters: [{ name: `${printer} job`, extensions: [extension] }],
    });
    if (file.canceled || !file.filePath) return null;
    if (extname(file.filePath).toLowerCase() !== `.${extension}`) throw new Error(`Export with a .${extension} extension.`);
    await resin.export(id, file.filePath);
    return basename(file.filePath);
  });
  direct("studio:slice-plate", (request: SliceRequest) => slicer.start(request));
  direct("studio:discard-slice", (id: string) => slicer.discard(id));
  direct("studio:cancel-slice", (id: string) => slicer.cancel(id));
  direct("studio:preview-layer", (id: string, index: number, through?: boolean) => slicer.layer(id, index, through));
  direct("studio:list-filaments", () => filamentLibrary.list());
  handle("studio:import-filaments", async () => {
    const choice = await dialog.showOpenDialog(currentWindow(), {
      title: "Import OrcaSlicer filament profiles",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "OrcaSlicer filament presets", extensions: ["json", "orca_filaments", "zip"] }],
    });
    return choice.canceled ? { profiles: [], skipped: 0 } : filamentLibrary.import(choice.filePaths);
  });
  handle("studio:export-gcode", async (id: string, name: string) => {
    slicer.requireExportable(id);
    const file = await dialog.showSaveDialog(currentWindow(), {
      title: "Export G-code", defaultPath: `${tidyName(name)}.gcode`,
      filters: [{ name: "G-code", extensions: ["gcode"] }],
    });
    if (file.canceled || !file.filePath) return null;
    if (extname(file.filePath).toLowerCase() !== ".gcode") throw new Error("Export with a .gcode extension.");
    await slicer.export(id, file.filePath);
    return basename(file.filePath);
  });
  handle("studio:network-pair", (pairing: NetworkPairing) => networkPrinter.connect(pairing, async status => {
    const profile = status.customPrinter?.name ?? printers[status.printer].label;
    const decision = await dialog.showMessageBox(currentWindow(), {
      type: "question", title: "Verify printer connection", message: `Connect to ${status.device}?`,
      detail: `${networkNames[status.protocol]} · ${status.address}\n${profile} · 0.4 mm nozzle\n\nConfirm that this server controls the printer selected in Print Studio.`,
      buttons: ["Cancel", "Connect for this session"], defaultId: 0, cancelId: 0,
    });
    return decision.response === 1;
  }));
  handle("studio:network-disconnect", async () => networkPrinter.close());
  direct("studio:network-status", () => networkPrinter.read());
  direct("studio:network-frame", () => networkPrinter.frame());
  handle("studio:network-start", (id: string) => networkPrinter.start(slicer, id, async (status, job) => {
    const profile = status.customPrinter?.name ?? printers[status.printer].label;
    const decision = await dialog.showMessageBox(currentWindow(), {
      type: "question", title: "Confirm physical print", message: `Start this print on ${status.device}?`,
      detail: `${networkNames[status.protocol]} · ${status.address}\n${profile} · 0.4 mm nozzle\n`
        + `${job.plateTitle ?? "Reviewed plate"} · ${job.material.toUpperCase()} · ${job.layers} layers\n\n`
        + "Confirm the correct spool is loaded and the build plate is clear and installed.",
      buttons: ["Cancel", "Start print"], defaultId: 0, cancelId: 0,
    });
    return decision.response === 1;
  }));
  handle("studio:printer-pair", (pairing: LocalPairing) => localPrinter.pair(pairing, async (serial, fingerprint, model) => {
    const result = await dialog.showMessageBox(currentWindow(), {
      type: "question", title: "Pair local printer", message: `Pair with ${model ? printers[model].label : "the Bambu printer"} at ${pairing.host}?`,
      detail: `Check that the serial matches your printer.\n\nSerial · ${serial}\nSHA-256 · ${fingerprint}`,
      buttons: ["Cancel", "Trust for this session"], defaultId: 0, cancelId: 0,
    });
    return result.response === 1;
  }));
  handle("studio:printer-disconnect", async () => localPrinter.close());
  direct("studio:printer-status", async () => localPrinter.read());
  handle("studio:printer-camera", async (enabled: boolean) => {
    if (enabled === true) await localPrinter.startCamera();
    else localPrinter.stopCamera();
  });
  direct("studio:printer-frame", async () => localPrinter.cameraFrame());
  handle("studio:printer-start", (id: string, mapping: LocalFeed[]) => localPrinter.start(slicer, id, mapping, async status => {
    const job = slicer.requireExportable(id).summary;
    const material = job.material.toUpperCase();
    const routes = mapping.map((tray, index) => {
      const color = filamentChannels.find(channel => channel.color === job.materials[index].color)?.name;
      const description = job.filamentNames?.[index] ?? material;
      if (tray === "external") return `${description} → External spool · Confirm the loaded material`;
      const label = status.slots[tray - 1].material || "Confirm material at the printer";
      return `${color ? color + " · " : ""}${description} → ${feederLabel(status.model, status.feederUnit)} A${tray} · ${label}`;
    });
    const answer = await dialog.showMessageBox(currentWindow(), {
      type: "question", title: "Confirm physical print", message: `Start this ${printers[status.model].label} print?`,
      detail: `${job.plateTitle ? `${job.plateTitle}\n` : ""}${printers[status.model].label} · 0.4 mm nozzle · Textured PEI Plate\n${material} · ${job.layers} layers\n\n`
        + routes.join("\n") + (status.primaryRoute ? `\nConfirmed device tool · ${status.primaryRoute.nozzle}` : "") + "\n\n"
        + "Confirm the build plate is clear and correctly installed.",
      buttons: ["Cancel", "Start print"], defaultId: 0, cancelId: 0,
    });
    return answer.response === 1;
  }));
  handle("studio:bambu-handoff", (request: HandoffRequest) => handoffBambuJob(slicer, request, {
    directory: join(app.getPath("userData"), "bambu-handoff"),
    confirm: async (route, layers) => {
      const answer = await dialog.showMessageBox(currentWindow(), {
        type: "question", title: "Confirm Bambu print handoff", defaultId: 0, cancelId: 0,
        buttons: ["Cancel", "Open Bambu Connect"],
        message: `Review this job in Bambu Connect?`,
        detail: `Bambu Lab P1S · 0.4 mm nozzle · Textured PEI Plate
`
          + `${route.polymer.toUpperCase()} · ${routeName(route)} · ${layers} layers

`
          + "Select the same P1S and filament source in Bambu Connect. Verify the loaded spool and plate there before pressing Print.",
      });
      return answer.response === 1;
    },
    open: link => shell.openExternal(link),
  }));
  direct("studio:ai-settings", () => ai.settings());
  direct("studio:ai-connect", (setup: AiSetup) => ai.connect(setup));
  direct("studio:ai-choose", (provider: unknown, model: unknown) => ai.choose(provider, model));
  direct("studio:ai-forget", (provider: unknown) => ai.forget(provider));
  direct("studio:ai-key-page", async (provider: AiProviderId) => {
    const page = Object.hasOwn(aiProviders, provider) ? aiProviders[provider].keyPage : undefined;
    if (page) await shell.openExternal(page);
  });
  direct("studio:ai-ask", (request: { id: string; instructions: string; text: string; image?: AiImage }) => ai.ask(request));
  direct("studio:ai-cancel", (id: unknown) => ai.cancel(id));
  direct("studio:recovery-pending", () => recovery.pending());
  direct("studio:recovery-restore", () => recovery.restore());
  direct("studio:recovery-clear", () => recovery.clear());
  direct("studio:recovery-save", (project: Project, fileName?: string) => {
    if (!project || typeof project.title !== "string") throw new Error("The project is incomplete.");
    // Writes chosen settings (level, prices) to disk too, so a crash does not undo them.
    currentWindow().webContents.session.flushStorageData();
    return recovery.save(project, typeof fileName === "string" ? fileName : undefined);
  });
  direct("studio:reload", () => { recovery.reopen(); currentWindow().webContents.reload(); });
  ipcMain.on("studio:dirty", (event, pending: unknown) => {
    if (authorized(event) && typeof pending === "boolean") dirty = pending;
  });
  createWindow();
  app.on("activate", () => { if (!window) createWindow(); });
});
app.on("will-quit", event => {
  if (printCleanup) return;
  event.preventDefault();
  printCleanup = cleanupPrint().finally(() => app.quit());
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

function createWindow() {
  slicer.reopen();
  window = new BrowserWindow({
    title: "3D Studio", width: 1300, height: 850, minWidth: 740, minHeight: 560,
    backgroundColor: "#f3f3f3", show: false, autoHideMenuBar: true,
    webPreferences: { preload: join(dist(), "preload.cjs"), nodeIntegration: false,
      contextIsolation: true, sandbox: true, webSecurity: true, spellcheck: false },
  });
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason === "clean-exit" || !window || window.isDestroyed()) return;
    dirty = false;
    recovery.reopen();
    const repeated = Date.now() - lastCrash < 60_000;
    lastCrash = Date.now();
    if (!repeated) { window.webContents.reload(); return; }
    void dialog.showMessageBox(window, { type: "error", message: "3D Studio keeps stopping",
      detail: "Your last automatic copy is safe. Try opening the app again, or restart your computer.",
      buttons: ["Try again", "Close 3D Studio"], defaultId: 0, cancelId: 1 }).then(({ response }) => {
        if (response === 0) window?.webContents.reload(); else window?.close();
      });
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.once("ready-to-show", () => window?.show());
  window.on("close", event => {
    if (busy || confirmingClose) { event.preventDefault(); return; }
    if (!dirty) return;
    event.preventDefault();
    confirmingClose = true;
    void dialog.showMessageBox(currentWindow(), { type: "warning", message: "Close without saving?",
      detail: "Changes since the last save will be lost.", buttons: ["Keep editing", "Discard changes"],
      defaultId: 0, cancelId: 0 }).then(({ response }) => {
        confirmingClose = false;
        if (response === 1) { dirty = false; window?.close(); }
      }, () => { confirmingClose = false; });
  });
  window.on("closed", () => { localPrinter.close(); networkPrinter.close(); ai.close(); void recovery.closeSession(); window = null; files.clear(); dirty = false; void slicer.close(); void resin.close(); });
  void window.loadURL(page);
}
