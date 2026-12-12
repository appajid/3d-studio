import { encodeResinPlate } from "../print/resin-plate";
import type { ResinDrain } from "../print/resin-hollowing";
import type { ResinFormat } from "../print/resin";
import { photonMaskPng, readPhotonArchive } from "./photon-resin";
import { readPrusaResinArchive } from "./resin-archive";
import { encodePrusaPlate } from "../print/prusa-plate";
import { parsePrusaOutput } from "../print/prusa-preview";
import type { PrusaModel } from "../print/prusa-routes";
import type { PrintSettings } from "../print/setup";
import type { LocalBambuModel } from "../printer/bambu-models";
import type { FilamentChannel } from "../print/filaments";
import { parentPort, workerData } from "node:worker_threads";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { encodePrintPlate, type PrintPlateGeometry } from "../print/model";
import { parseBambuStatistics } from "../print/bambu-preview";
import { indexGcode, maxGcodeBytes, parseStatistics, type PreviewOptions } from "../print/preview";
import { encodeConnectedPrintPlate, identifyBambuPackage, maxConnectedPackageBytes, unpackConnectedPlate } from "../print/connected-package";
import { readBounded, writeAtomic } from "./files";
import type { Vec3 } from "../create/design";
type Input =
  | { op: "stage"; parts: Uint8Array[]; bounds: Vec3; geometry?: PrintPlateGeometry; machineBounds?: Vec3; path: string; exclusions?: string[]; objectColors?: FilamentChannel[]; spatial?: Parameters<typeof encodeConnectedPrintPlate>[5]; paint?: Parameters<typeof encodeConnectedPrintPlate>[6] }
  | { op: "stage-prusa"; parts: Uint8Array[]; bounds: Vec3; assignments: number[]; path: string }
  | { op: "stage-resin"; parts: Uint8Array[]; bounds: Vec3; offset: [number, number]; drains: ResinDrain[]; path: string }
  | { op: "preview-resin"; path: string; root: string; supports: boolean; format: ResinFormat; wallMm?: number }
  | { op: "render-photon-mask"; bytes: Uint8Array }
  | { op: "preview-prusa"; model: PrusaModel; setup: PrintSettings; names: string[]; path: string }
  | { op: "check-connected-plate"; path: string; model: LocalBambuModel }
  | { op: "preview"; path: string; stats: unknown; options?: PreviewOptions };
async function run() {
const request = workerData as Input;
try {
  if (request.op === "stage") {
    const plate = request.exclusions
      ? encodeConnectedPrintPlate(request.parts, request.bounds, request.exclusions, request.objectColors, request.machineBounds, request.spatial, request.paint)
      : encodePrintPlate(request.parts, request.bounds, request.geometry);
    await writeFile(request.path, plate, { flag: "wx" });
    parentPort!.postMessage({ value: true });
  } else if (request.op === "stage-prusa") {
    const plate = encodePrusaPlate(request.parts, request.bounds, request.assignments);
    await writeFile(request.path, plate, { flag: "wx" });
    parentPort!.postMessage({ value: true });
  } else if (request.op === "stage-resin") {
    await writeFile(request.path, encodeResinPlate(request.parts, request.bounds, request.offset, request.drains), { flag: "wx" });
    parentPort!.postMessage({ value: true });
  } else if (request.op === "preview-resin") {
    parentPort!.postMessage({ value: request.format === "pwmo" ? await readPhotonArchive(request.path, request.root)
      : await readPrusaResinArchive(request.path, request.root, request.supports, request.format, request.wallMm) });
  } else if (request.op === "render-photon-mask") {
    parentPort!.postMessage({ value: photonMaskPng(request.bytes).toString("base64") });
  } else if (request.op === "preview-prusa") {
    const bytes = await readBounded(request.path, maxGcodeBytes);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    function* lines() {
      let start = 0;
      while (start < text.length) {
        const newline = text.indexOf("\n", start);
        if (newline === -1) { yield text.slice(start); return; }
        yield text.slice(start, newline);
        start = newline + 1;
      }
    }
    const preview = await indexGcode(lines(), parsePrusaOutput(text, request.model, request.setup, request.names), { prusa: request.model });
    parentPort!.postMessage({ value: { preview, hash: createHash("sha256").update(bytes).digest("hex") } },
      preview.layers.flatMap(layer => [layer.segments.buffer as ArrayBuffer, layer.tools.buffer as ArrayBuffer]));
  } else if (request.op === "check-connected-plate") {
    const bytes = await readBounded(request.path, maxConnectedPackageBytes);
    const hash = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
    const finalized = identifyBambuPackage(bytes, request.model);
    if (finalized !== bytes) await writeAtomic(request.path, finalized);
    parentPort!.postMessage({ value: { container: hash(finalized), toolpath: hash(unpackConnectedPlate(finalized)) } });
  } else {
    const header = request.options?.bambuNozzles
      ? parseBambuStatistics(request.stats, new TextDecoder().decode(await readBounded(request.path, maxGcodeBytes)),
        request.options.bambuNozzles.length)
      : parseStatistics(request.stats);
    const lines = createInterface({ input: createReadStream(request.path), crlfDelay: Infinity });
    const result = await indexGcode(lines, header, request.options);
    parentPort!.postMessage({ value: result }, result.layers.flatMap(layer => [layer.segments.buffer as ArrayBuffer, layer.tools.buffer as ArrayBuffer]));
  }
} catch (error) {
  parentPort!.postMessage({ error: error instanceof Error ? error.message : "The slicing worker failed." });
}
}
void run();
