import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { EngineStatus } from "../print/api";
import { maxPrintObjects, maxPrintTriangles } from "../print/model";
import { factoryExposure, isResinExposure, isResinFormat, resinProfile, type ResinRequest, type ResinSummary } from "../print/resin";
import { validateResinHollowing } from "../print/resin-hollowing";
import { prusaVersion } from "../print/prusa-routes";
import { readBounded, writeAtomic } from "./files";
import { runOrcaProcess, SliceCancelled } from "./orca-process";
import { prusaSupported, readPrusaApp } from "./prusa-offline";
import { maxResinImageBytes, maxResinJobBytes, rasterPath, resinDigest, type ResinArchive } from "./resin-archive";
import { workerJob } from "./slice-worker-client";

type ResinResponse = ResinSummary | { cancelled: true };
type ResinJob = ResinArchive & { id: string; root: string; path: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (root: string) => rm(root, { recursive: true, force: true }).catch(() => undefined);

export class ResinSlicer {
  private active?: { id: string; controller: AbortController; ended: Promise<ResinResponse> };
  private result?: ResinJob;
  private layerPreview?: AbortController;

  constructor(private paths: { workspace: string; worker: string; engine: () => Promise<string>; appVersion: string }) {}

  async status(format: unknown): Promise<EngineStatus> {
    if (!isResinFormat(format)) throw new Error("Choose a supported resin printer.");
    try {
      await readPrusaApp(await this.paths.engine(), undefined, resinProfile(format).vendor);
      return { ready: true, message: `PrusaSlicer ${prusaVersion} ready · offline` };
    } catch (error) {
      return { ready: false, message: (error as Error).message,
        ...(prusaSupported() ? { needs: "engine" } : {}) };
    }
  }

  async start(request: ResinRequest): Promise<ResinResponse> {
    if (this.active) throw new Error("Finish the current resin slice first.");
    if (!request || typeof request.id !== "string" || !uuid.test(request.id) || typeof request.supports !== "boolean" || !isResinFormat(request.format) ||
        (request.exposure !== undefined && !isResinExposure(request.exposure)) || !Array.isArray(request.parts) || !request.parts.length || request.parts.length > maxPrintObjects ||
        request.parts.some(part => !(part instanceof Uint8Array)) ||
        request.parts.reduce((bytes, part) => bytes + part.byteLength, 0) > maxPrintTriangles * 50 + maxPrintObjects * 84) {
      throw new Error("Choose a supported resin plate and resin setup.");
    }
    const hollowing = validateResinHollowing(request.hollowing, request.parts.length);
    const controller = new AbortController();
    const ended = this.run({ ...request, hollowing }, controller.signal);
    this.active = { id: request.id, controller, ended };
    try { return await ended; } finally { this.active = undefined; }
  }

  private async run({ id, parts, supports, format, hollowing, exposure = factoryExposure(format) }: ResinRequest, signal: AbortSignal): Promise<ResinResponse> {
    let root: string | undefined;
    try {
      if (this.result) await this.discard(this.result.id);
      const profile = resinProfile(format);
      const { vendor, goo, bounds, resolution } = profile;
      const { binary, catalog } = await readPrusaApp(await this.paths.engine(), signal, vendor);
      root = await mkdtemp(join(this.paths.workspace, "resin-"));
      const plate = join(root, "plate.3mf");
      const path = join(root, `plate.${profile.extension}`);
      const sliced = goo ? join(root, "plate.sl1") : path;
      const data = join(root, "data");
      await workerJob(this.paths.worker, { op: "stage-resin", bounds: profile.bounds, parts, path: plate,
        offset: profile.offset, drains: hollowing?.drains ?? [] }, signal);
      await mkdir(join(data, "vendor"), { recursive: true });
      await Promise.all([
        writeFile(join(data, "vendor", `${vendor}.ini`), catalog, { flag: "wx" }),
        writeFile(join(data, "PrusaSlicer.ini"), `version = ${prusaVersion}\n[vendor:${vendor}]\nmodel:${profile.model} = default\n[materials]\n${profile.material} = 1\n`, { flag: "wx" }),
      ]);
      const process = await runOrcaProcess(binary, [
        "--datadir", data, "--printer-profile", profile.preset ?? profile.printer, "--print-profile", profile.process,
        "--material-profile", profile.material, "--dont-arrange",
        ...(supports ? ["--supports-enable", "--pad-enable"] : ["--no-supports-enable", "--no-pad-enable"]),
        ...(hollowing ? ["--hollowing-enable", "--hollowing-min-thickness", String(hollowing.wallMm)] : []),
        "--exposure-time", String(exposure.layer), "--initial-exposure-time", String(exposure.initial),
        ...(goo ? ["--sla-archive-format", "SL1", "--bed-shape", `0x0,${bounds[0]}x0,${bounds[0]}x${bounds[1]},0x${bounds[1]}`,
          "--display-width", String(bounds[0]), "--display-height", String(bounds[1]), "--max-print-height", String(bounds[2]),
          "--display-pixels-x", String(resolution[0]), "--display-pixels-y", String(resolution[1]),
          goo.mirror[0] ? "--display-mirror-x" : "--no-display-mirror-x", goo.mirror[1] ? "--display-mirror-y" : "--no-display-mirror-y"] : []),
        "--export-sla", "--output", sliced, plate,
      ], root, signal, goo ? 900_000 : 300_000, root, "PrusaSlicer");
      if (process.code !== 0 || !(await stat(sliced).catch(() => undefined))?.isFile()) {
        throw new Error(`PrusaSlicer produced no .${profile.extension} job. Check the models and leave room for supports on the build plate.`);
      }
      const archive = await workerJob<ResinArchive>(this.paths.worker, { op: "preview-resin", path: sliced, root, supports, format, exposure,
        wallMm: hollowing?.wallMm, appVersion: this.paths.appVersion, ...(goo ? { target: path } : {}) }, signal);
      if (goo) await rm(sliced, { force: true });
      if (signal.aborted) return { cancelled: true };
      this.result = { ...archive, id, root, path };
      root = undefined;
      return { ...archive.summary, id };
    } catch (error) {
      if (signal.aborted || error instanceof SliceCancelled) return { cancelled: true };
      throw error;
    } finally { if (root) await clean(root); }
  }

  requireReviewed(id: string) {
    if (!this.result || this.result.id !== id) throw new Error("Generate a current resin preview first.");
    return this.result;
  }

  async layer(id: string, index: number) {
    const result = this.requireReviewed(id);
    if (!Number.isInteger(index) || index < 0 || index >= result.summary.layers) throw new Error("Choose a valid resin layer.");
    const controller = resinProfile(result.summary.format).writer !== "sl1" ? new AbortController() : undefined;
    if (controller) {
      this.layerPreview?.abort();
      this.layerPreview = controller;
    }
    try {
      const bytes = await readBounded(rasterPath(result.root, index), maxResinImageBytes);
      if (this.requireReviewed(id) !== result || resinDigest(bytes) !== result.layerHashes[index]) {
        throw new Error("The resin layer changed. Slice again to refresh the preview.");
      }
      if (!controller) return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
      const png = await workerJob<string>(this.paths.worker, { op: "render-resin-layer", bytes, format: result.summary.format }, controller.signal);
      if (this.requireReviewed(id) !== result) throw new Error("The resin preview changed.");
      return png;
    } finally {
      if (controller && this.layerPreview === controller) this.layerPreview = undefined;
    }
  }

  async export(id: string, target: string) {
    const result = this.requireReviewed(id);
    const bytes = await readBounded(result.path, maxResinJobBytes);
    if (resinDigest(bytes) !== result.hash) throw new Error("The resin job changed. Slice again before exporting.");
    await writeAtomic(target, bytes, async () => {
      if (this.requireReviewed(id) !== result) throw new Error("The resin preview changed. Slice again before exporting.");
    });
  }

  cancel(id: string) {
    if (this.active?.id === id) this.active.controller.abort();
  }
  async discard(id: string) {
    if (this.result?.id !== id) return;
    const { root } = this.result;
    this.result = undefined;
    this.layerPreview?.abort();
    await clean(root);
  }
  async close() {
    const active = this.active;
    active?.controller.abort();
    await active?.ended.catch(() => undefined);
    if (this.result) await this.discard(this.result.id);
  }
}
