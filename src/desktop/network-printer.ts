import { createHash, randomUUID } from "node:crypto";
import { maxGcodeBytes } from "../print/preview";
import { printPrinterFor, validatePrintSettings } from "../print/setup";
import { networkJobMatches, networkProfileSupported, type NetworkPairing, type NetworkStatus } from "../printer/network";
import type { SliceSummary } from "../print/api";
import type { Slicer } from "./slicer";
import { discoverCamera, octoFinished, readMoonraker, readOctoPrint, type Device } from "./network-adapters";
import { boundedBody, cameraAddress, object, printerAddress, PrinterHttp } from "./network-http";

type Connection = {
  http: PrinterHttp; pairing: Omit<NetworkPairing, "apiKey">; identity: string; camera?: URL;
  tracked?: NonNullable<NetworkStatus["tracked"]>;
};
type Source = Pick<Slicer, "requireExportable" | "reviewedBytes">;

function checkDevice(pairing: Pick<NetworkPairing, "protocol" | "settings">, device: Device) {
  const printer = printPrinterFor(pairing.settings)!;
  if (!device.bounds || !device.single || device.nozzleSize !== 0.4 ||
      device.bounds.some((limit, axis) => limit < printer.bounds[axis] || limit > printer.bounds[axis] + 2) ||
      (pairing.protocol === "moonraker" && pairing.settings.printer === "voron24" && !device.successfulMacros)) {
    throw new Error("The server’s build volume, nozzle configuration, or required start/end macros differ from the Print Studio profile.");
  }
}

function reported(connection: Connection, device: Device): NetworkStatus {
  return {
    protocol: connection.pairing.protocol, address: connection.http.base.href, device: device.device, version: device.version,
    printer: connection.pairing.settings.printer as NetworkStatus["printer"],
    customPrinter: connection.pairing.settings.printer === "custom" ? connection.pairing.settings.customPrinter : undefined,
    state: device.state, filename: device.filename, nozzle: device.nozzle, bed: device.bed, progress: device.progress,
    elapsed: device.elapsed, remaining: device.remaining, filamentMm: device.filamentMm,
    camera: Boolean(connection.camera), tracked: connection.tracked && { ...connection.tracked },
  };
}

export class NetworkPrinter {
  private connection?: Connection;
  private working = false;
  constructor(private readonly request: typeof fetch = fetch) {}

  async connect(pairing: NetworkPairing, confirm: (status: NetworkStatus) => Promise<boolean>) {
    if (this.working) throw new Error("Finish the current printer operation first.");
    if (!pairing || !["moonraker", "octoprint"].includes(pairing.protocol) || typeof pairing.address !== "string" ||
        pairing.address.length > 512 || typeof pairing.apiKey !== "string" || !/^[a-zA-Z0-9._~+/=-]{0,256}$/.test(pairing.apiKey) ||
        (pairing.snapshot !== undefined && (typeof pairing.snapshot !== "string" || pairing.snapshot.length > 1024))) {
      throw new Error("Enter a valid printer address and API key.");
    }
    validatePrintSettings(pairing.settings);
    if (!networkProfileSupported(pairing.protocol, pairing.settings)) throw new Error("Choose a compatible printer in Print Studio first.");
    const base = printerAddress(pairing.address);
    const manual = pairing.snapshot ? cameraAddress(pairing.snapshot, base) : undefined;
    if (pairing.snapshot && !manual) throw new Error("Enter a snapshot URL on the same printer server.");
    const http = new PrinterHttp(base, pairing.apiKey, this.request);
    this.working = true;
    try {
      const { apiKey, ...details } = pairing;
      const read = pairing.protocol === "moonraker" ? readMoonraker : readOctoPrint;
      const device = await read(http);
      checkDevice(pairing, device);
      const camera = manual ?? await discoverCamera(http, pairing.protocol === "moonraker");
      const connection = { http, pairing: details, identity: device.identity, camera };
      if (!await confirm(reported(connection, device))) return null;
      const fresh = await this.readConnection(connection);
      this.connection = connection;
      return reported(connection, fresh);
    } finally { this.working = false; }
  }

  close() { this.connection = undefined; }

  private async readConnection(connection: Connection) {
    const read = connection.pairing.protocol === "moonraker" ? readMoonraker : readOctoPrint;
    const device = await read(connection.http);
    if (device.identity !== connection.identity) throw new Error("The printer connection changed. Disconnect and verify its identity again.");
    return device;
  }

  async read() {
    const connection = this.connection;
    if (!connection) return null;
    const device = await this.readConnection(connection);
    if (connection !== this.connection) return null;
    const job = connection.tracked;
    if (job && ["waiting", "printing", "paused", "unconfirmed"].includes(job.state)) {
      if (device.filename === job.filename) {
        if (device.state === "printing" || device.state === "paused" || device.state === "complete" || device.state === "failed") {
          job.state = device.state;
        }
      }
      if (connection.pairing.protocol === "octoprint" && device.state === "idle") {
        const success = await octoFinished(connection.http, job.filename).catch(() => undefined);
        if (success !== undefined) job.state = success ? "complete" : "failed";
      }
      if ((job.state === "printing" || job.state === "paused") &&
          (device.state === "idle" || (device.filename && device.filename !== job.filename))) job.state = "unconfirmed";
    }
    return connection === this.connection ? reported(connection, device) : null;
  }

  async frame() {
    const connection = this.connection;
    if (!connection?.camera) throw new Error("Configure a same-server camera snapshot URL first.");
    const response = await connection.http.fetch(connection.camera, {}, 4000);
    const type = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    const bytes = await boundedBody(response, 3 * 1024 * 1024);
    const jpeg = type === "image/jpeg" && bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
    const png = type === "image/png" && bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    if (connection !== this.connection || (!jpeg && !png)) throw new Error("The camera did not return a supported snapshot.");
    return `data:${type};base64,${bytes.toString("base64")}`;
  }

  async start(source: Source, id: string, confirm: (status: NetworkStatus, job: SliceSummary) => Promise<boolean>) {
    if (this.working) throw new Error("Finish the current printer operation first.");
    const connection = this.connection;
    if (!connection) throw new Error("Connect a printer first.");
    if (connection.tracked && !["complete", "failed"].includes(connection.tracked.state)) {
      throw new Error("Check the outcome of the previous start at the printer before sending another job.");
    }
    const review = source.requireExportable(id);
    const idle = async () => {
      const device = await this.readConnection(connection);
      if (connection !== this.connection || !["idle", "complete", "failed"].includes(device.state) ||
          (connection.pairing.protocol === "octoprint" && device.state !== "idle")) {
        throw new Error("Wait for the verified printer to be idle.");
      }
      checkDevice(connection.pairing, device);
      if (!networkJobMatches(review.summary, reported(connection, device)) || source.requireExportable(id) !== review) {
        throw new Error("Generate a fresh preview for the connected printer before starting.");
      }
      return device;
    };
    this.working = true;
    try {
      const before = await idle();
      if (!await confirm(reported(connection, before), review.summary)) return false;
      const bytes = await source.reviewedBytes(review);
      const checksum = createHash("sha256").update(bytes).digest("hex");
      const filename = `studio-${randomUUID()}.gcode`;
      await idle();
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }), filename);
      form.append("print", "false");
      const moon = connection.pairing.protocol === "moonraker";
      if (moon) {
        form.append("root", "gcodes");
        form.append("checksum", checksum);
      } else form.append("select", "false");
      const upload = object(await connection.http.json(moon ? "server/files/upload" : "api/files/local", { method: "POST", body: form }, 120_000));
      const item = moon ? object(upload.item) : object(object(upload.files).local);
      if ((moon ? item.root !== "gcodes" : item.origin !== "local") || (item.path ?? item.name) !== filename ||
          (moon ? upload.print_started === true || upload.print_queued === true : upload.effectivePrint === true || upload.effectiveSelect === true)) {
        throw new Error("The server did not confirm the staged G-code. Check the printer before retrying.");
      }
      const path = moon ? `server/files/gcodes/${filename}` : `downloads/files/local/${filename}`;
      const echoed = await boundedBody(await connection.http.fetch(path, {}, 120_000), maxGcodeBytes);
      if (createHash("sha256").update(echoed).digest("hex") !== checksum) throw new Error("The uploaded G-code differs from the reviewed preview.");
      await idle();
      connection.tracked = { filename, state: "waiting" };
      try {
        if (moon) {
          const result = object(await connection.http.json(`printer/print/start?filename=${filename}`, { method: "POST" }));
          if (result.result !== "ok") throw new Error("Missing start acknowledgement.");
        } else {
          const response = await connection.http.fetch(`api/files/local/${filename}`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: "select", print: true }),
          });
          if (response.status !== 204) throw new Error("Missing start acknowledgement.");
        }
      } catch {
        connection.tracked.state = "unconfirmed";
        throw new Error("The start outcome is unknown. Check the printer before retrying.");
      }
      return true;
    } finally { this.working = false; }
  }
}
