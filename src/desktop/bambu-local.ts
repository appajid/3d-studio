import { createHash, randomUUID, X509Certificate } from "node:crypto";
import { isIPv4 } from "node:net";
import { Readable } from "node:stream";
import { connect as tlsConnect, type ConnectionOptions } from "node:tls";
import type { MqttClient } from "mqtt";
import { trays, type Tray } from "../printer/bambu";
import type { LocalFeed, LocalPairing, LocalProgress, LocalStatus } from "../printer/local";
import { unpackConnectedPlate } from "../print/connected-package";
import { a2lLiteMaskOffset, a2lLiteUnit, bambuModelFromSerial, extendedBambuModel, localBambuModels, type LocalBambuModel } from "../printer/bambu-models";
import { printers } from "../print/setup";
import { openRtspCamera, type RtspCamera } from "./bambu-rtsp";
import type { Slicer } from "./slicer";
import { BambuPrimaryRoute, identifyLanPrinter, modernAmsMask } from "./bambu-modern";

type Fields = Record<string, unknown>;
const object = (value: unknown): Fields =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
function number(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return null;
  const integer = Number(value);
  return Number.isSafeInteger(integer) && integer >= 0 ? integer : null;
}
const label = (value: unknown) => typeof value === "string" ? value.slice(0, 100) : "";
function localAddress(host: string) {
  if (!isIPv4(host)) return false;
  const [a, b] = host.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
export class BambuTelemetry {
  readonly primaryRoute?: BambuPrimaryRoute;
  constructor(private model: LocalBambuModel = "p1s", private firmware?: { firmware?: string; feederFirmware?: string }) {
    const extended = extendedBambuModel(model);
    if (extended) this.primaryRoute = new BambuPrimaryRoute(extended.tool);
  }
  private state = "";
  private job = "";
  private layer: number | null = null;
  private occupied: number | null = null;
  private now: number | null = null;
  private additionalUnits = false;
  private a2lUnit: number | null = null;
  private get unit() { return this.model === "a2l" ? this.a2lUnit : 0; }
  private get maskOffset() { return this.unit === a2lLiteUnit ? a2lLiteMaskOffset : 0; }
  private slotDetails = new Map<number, Fields>();
  lastReport = 0;

  update(print: Fields) {
    this.lastReport = Date.now();
    this.primaryRoute?.update(print);
    if (typeof print.gcode_state === "string") this.state = label(print.gcode_state);
    if (typeof print.subtask_name === "string") this.job = label(print.subtask_name);
    if ("layer_num" in print) this.layer = number(print.layer_num);
    const ams = object(print.ams);
    if ("tray_now" in ams) this.now = number(ams.tray_now);
    const units = Array.isArray(ams.ams) ? ams.ams : undefined;
    if (units) {
      if (this.model === "a2l") {
        const reported = units.length === 1 ? number(units[0]?.id) : null;
        const unit = reported === 0 || reported === a2lLiteUnit ? reported : null;
        if (this.a2lUnit !== unit) {
          this.slotDetails.clear();
          this.occupied = null;
        }
        this.a2lUnit = unit;
        this.additionalUnits = units.length > 0 && unit === null;
      } else {
        this.additionalUnits = units.some(unit => number(unit?.id) !== 0);
      }
    }
    if ("tray_exist_bits" in ams) {
      const bits = String(ams.tray_exist_bits);
      const modern = this.primaryRoute && modernAmsMask(ams.tray_exist_bits);
      if (modern?.otherUnits) this.additionalUnits = true;
      const mask = this.primaryRoute ? modern?.slots ?? null :
        /^[\da-f]+$/i.test(bits) && bits.length < 9 ? parseInt(bits, 16) : null;
      // Discard old manual labels when a spool is removed or inserted.
      for (const tray of trays) {
        const bit = 1 << (this.maskOffset + tray - 1);
        if (mask === null || !(mask & bit) || (this.occupied !== null && !(this.occupied & bit))) {
          this.slotDetails.delete(tray - 1);
        }
      }
      this.occupied = mask;
    }
    for (const unit of units ?? []) {
      if (this.unit === null || number(unit?.id) !== this.unit || !Array.isArray(unit?.tray)) continue;
      for (const tray of unit.tray) {
        const index = number(tray?.id);
        if (index === null || index > 3) continue;
        this.slotDetails.set(index, { ...this.slotDetails.get(index), ...object(tray) });
      }
    }
  }

  snapshot(): LocalStatus {
    const active = this.now === 254 ? "external" : this.now === 255 ? "unloaded" :
      this.now !== null && this.now <= 3 ? (this.now + 1) as Tray : null;
    const unrelatedSlots = (this.occupied ?? 0) & ~(15 << this.maskOffset);
    return { model: this.model, feederUnit: this.unit, ...(this.primaryRoute ? { primaryRoute: {
      ready: this.primaryRoute.ready, nozzle: this.primaryRoute.nozzle, ...this.firmware,
    } } : {}), extraFeeders: this.additionalUnits || unrelatedSlots !== 0, state: this.state, job: this.job, layer: this.layer, active: this.primaryRoute ? this.primaryRoute.active : active,
      slots: trays.map(tray => {
        const info = this.slotDetails.get(tray - 1);
        const occupied = this.occupied === null || this.unit === null ? null :
          Boolean(this.occupied & (1 << (this.maskOffset + tray - 1)));
        const color = label(info?.tray_color);
        return { tray, occupied, material: occupied === false ? "" : label(info?.tray_type),
          color: occupied !== false && /^[\da-f]{8}$/i.test(color) ? `#${color.slice(0, 6)}` : "" };
      }) };
  }
}

async function inspectCertificate(host: string, port: number): Promise<X509Certificate> {
  return new Promise((resolve, reject) => {
    const socket = tlsConnect({ host, port, rejectUnauthorized: false, minVersion: "TLSv1.2" }, () => {
      const cert = socket.getPeerX509Certificate();
      socket.destroy();
      if (cert) resolve(cert);
      else reject(new Error("The printer presented no TLS certificate."));
    });
    socket.setTimeout(4500, () => socket.destroy(new Error("The printer connection timed out.")));
    socket.on("error", reject);
  });
}
const cameraLimit = 4 * 1024 * 1024;

export function bambuStorage(model: LocalBambuModel, filename: string) {
  switch (localBambuModels[model].storage) {
    case "model": return { path: `/model/${filename}`, url: `ftp:///model/${filename}` };
    case "ftp-root": return { path: `/${filename}`, url: `ftp://${filename}` };
    case "root": return { path: `/${filename}`, url: `file:///sdcard/${filename}` };
  }
}

export function bambuFeedMapping(model: LocalBambuModel, mapping: LocalFeed[], unit: number | null) {
  const ams_mapping = mapping.map(tray => tray === "external" ? -1 : tray - 1);
  if (model !== "a2l" && !extendedBambuModel(model)) return { ams_mapping };
  const ams_mapping2 = mapping.map(tray => tray === "external" ? { ams_id: 255, slot_id: 0 } :
    { ams_id: unit, slot_id: tray - 1 });
  return { ams_mapping, ams_mapping2 };
}

export class BambuLocal {
  private mqtt?: MqttClient;
  private target?: LocalPairing & { serial: string; model: LocalBambuModel; tls: ConnectionOptions };
  private telemetry = new BambuTelemetry();
  private camera?: ReturnType<typeof tlsConnect>;
  private rtsp?: RtspCamera;
  private frame: string | null = null;
  private sequence = 1;
  private pending?: { id: string; name: string; expected: LocalFeed[]; running?: true; ended?: true };
  private progress: LocalProgress | null = null;

  private requestTopic() { return `device/${this.target?.serial}/request`; }
  close() {
    this.stopCamera();
    this.mqtt?.end(true);
    this.mqtt = undefined;
    this.target = undefined;
    this.pending = undefined;
    this.progress = null;
  }

  async pair(input: LocalPairing, trust: (serial: string, fingerprint: string, model?: LocalBambuModel) => Promise<boolean>) {
    if (!input || typeof input.host !== "string" || !localAddress(input.host) ||
        typeof input.accessCode !== "string" || !/^[a-z\d]{8}$/i.test(input.accessCode)) {
      throw new Error("Enter the printer’s private IPv4 address and its eight-character LAN access code.");
    }
    this.close();
    const cert = await inspectCertificate(input.host, 8883);
    const serial = /^CN=([A-Z0-9]{15})$/m.exec(cert.subject)?.[1];
    if (!serial) throw new Error("This certificate does not identify a supported Bambu printer.");
    const legacyModel = bambuModelFromSerial(serial);
    if (!await trust(serial, cert.fingerprint256, legacyModel)) throw new Error("Pairing was cancelled.");
    const tls = { ca: cert.toString(), allowPartialTrustChain: true, minVersion: "TLSv1.2",
      checkServerIdentity: ((_, peer) => peer.fingerprint256 === cert.fingerprint256 ?
        undefined : new Error("The printer’s TLS certificate changed.")) as NonNullable<ConnectionOptions["checkServerIdentity"]> } satisfies ConnectionOptions;
    try {
      const { connectAsync } = await import("mqtt");
      const mqtt = await connectAsync(`mqtts://${input.host}:8883`, { ...tls,
        username: "bblp", password: input.accessCode, reconnectPeriod: 0, connectTimeout: 5000 }, true);
      this.mqtt = mqtt;
      mqtt.on("error", () => undefined);
      const topic = `device/${serial}/report`;
      await mqtt.subscribeAsync(topic);
      const identity = legacyModel ? undefined : await this.readIdentity(mqtt, serial);
      const model = legacyModel ?? identity?.model;
      if (!model) throw new Error("The printer did not authenticate as a supported model.");
      this.telemetry = new BambuTelemetry(model, identity && {
        firmware: identity.firmware, feederFirmware: identity.feederFirmware,
      });
      this.target = { ...input, serial, model, tls };
      mqtt.on("message", (received, bytes) => {
        if (received !== topic || bytes.length > 1_000_000) return;
        let print: Fields;
        try { print = object(JSON.parse(bytes.toString()).print); } catch { return; }
        this.accept(print);
      });
      return await this.refresh();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  private async readIdentity(mqtt: MqttClient, serial: string) {
    const sequence = String(this.sequence++);
    return new Promise<ReturnType<typeof identifyLanPrinter>>((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error("The printer did not return its authenticated model.")), 5000);
      const finish = (error?: Error, result?: ReturnType<typeof identifyLanPrinter>) => {
        clearTimeout(timer);
        mqtt.off("message", listener);
        if (error) reject(error); else resolve(result);
      };
      const listener = (topic: string, bytes: Buffer) => {
        if (topic !== `device/${serial}/report` || bytes.length > 1_000_000) return;
        try {
          const info = object(JSON.parse(bytes.toString()).info);
          if (info.command === "get_version" && String(info.sequence_id) === sequence) {
            finish(undefined, identifyLanPrinter(info));
          }
        } catch { /* Ignore malformed telemetry. */ }
      };
      mqtt.on("message", listener);
      void mqtt.publishAsync(`device/${serial}/request`, JSON.stringify({
        info: { command: "get_version", sequence_id: sequence },
      })).catch(() => finish(new Error("The printer model query could not be sent.")));
    });
  }

  async refresh(requireRoute = false): Promise<LocalStatus> {
    const { mqtt } = this;
    if (!mqtt?.connected) throw new Error("Pair the printer first.");
    const stamp = () => requireRoute ? this.telemetry.primaryRoute?.lastCompleteReport : this.telemetry.lastReport;
    const initial = stamp();
    await mqtt.publishAsync(this.requestTopic(), JSON.stringify({ pushing: { command: "pushall",
      sequence_id: String(this.sequence++) } }));
    const deadline = Date.now() + 4500;
    while (stamp() === initial && mqtt.connected && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (stamp() === initial || !mqtt.connected) throw new Error("No fresh status was received from the printer.");
    return this.telemetry.snapshot();
  }

  read() {
    if (!this.mqtt?.connected || Date.now() - this.telemetry.lastReport > 30_000) {
      throw new Error("Live printer status is unavailable. Reconnect to refresh it.");
    }
    return { status: this.telemetry.snapshot(), progress: this.progress };
  }

  private accept(print: Fields) {
    if (print.command !== "push_status") return;
    this.telemetry.update(print);
    const status = this.telemetry.snapshot();
    this.watchForEnd(status);
    // Warm-up and purging can report a previous selection. Observe the active
    // tray only after this named job has begun depositing a layer.
    if (this.pending && status.job.replace(/(?:\.gcode)?\.3mf$/i, "") === this.pending.name && status.state === "RUNNING" &&
        status.layer !== null && status.layer > 0) {
      const expected = this.pending.expected;
      if (this.telemetry.primaryRoute?.wrongActiveTool) {
        this.progress = { expected, seen: this.progress?.seen ?? [], observed: null, state: "mismatch" };
        return;
      }
      if (status.active === null || status.active === "unloaded") return;
      if (this.progress?.state !== "mismatch") {
        const seen = [...(this.progress?.seen ?? [])];
        const allowed = expected.includes(status.active);
        if (allowed && !seen.includes(status.active)) seen.push(status.active);
        this.progress = { expected, seen, observed: status.active,
          state: !allowed ? "mismatch" : seen.length === expected.length ? "matched" : "waiting" };
      }
    }
  }

  /** A new job is allowed only after the printer itself says that this one ran and ended. */
  private watchForEnd(status: LocalStatus) {
    const job = this.pending;
    if (!job || job.ended || status.job.replace(/(?:\.gcode)?\.3mf$/i, "") !== job.name) return;
    if (["PREPARE", "RUNNING", "PAUSE", "SLICING"].includes(status.state)) { job.running = true; return; }
    // Before it has started, FINISH or FAILED can still describe the print before this one.
    if (!job.running || !["FINISH", "FAILED", "IDLE"].includes(status.state)) return;
    job.ended = true;
    if (this.progress) this.progress = { ...this.progress, ended: status.state === "FINISH" ? "finished" : "stopped" };
  }

  cameraFrame() { return this.frame; }
  stopCamera() {
    this.camera?.destroy();
    this.camera = undefined;
    this.rtsp?.close();
    this.rtsp = undefined;
    this.frame = null;
  }

  async startCamera() {
    const target = this.target;
    if (!target || !this.mqtt?.connected) throw new Error("Pair the printer first.");
    this.stopCamera();
    if (localBambuModels[target.model].camera === "rtsp") {
      const feed = await openRtspCamera(target.host, target.accessCode, target.tls,
        frame => { this.frame = frame; }, 322, !!extendedBambuModel(target.model));
      this.rtsp = feed;
      try { await feed.ready; } catch (error) { this.stopCamera(); throw error; }
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const socket = tlsConnect({ ...target.tls, host: target.host, port: 6000 }, () => {
        const packet = Buffer.alloc(80);
        packet.writeUInt32LE(0x40, 0);
        packet.writeUInt32LE(0x3000, 4);
        packet.write("bblp", 16, "ascii");
        packet.write(target.accessCode, 48, "ascii");
        socket.write(packet);
      });
      this.camera = socket;
      let pending = Buffer.alloc(0);
      let first = true;
      socket.setTimeout(12_000, () => socket.destroy(new Error("The chamber camera did not send a frame.")));
      socket.on("error", reject);
      socket.on("close", () => {
        if (this.camera === socket) this.stopCamera();
        if (first) reject(new Error("The chamber camera closed before sending an image."));
      });
      socket.on("data", chunk => {
        pending = Buffer.concat([pending, chunk]);
        while (pending.length >= 16) {
          const size = pending.readUInt32LE(0);
          if (size < 4 || size > cameraLimit) {
            socket.destroy(new Error("The chamber camera returned an unexpected frame."));
            return;
          }
          if (pending.length < 16 + size) return;
          const jpeg = pending.subarray(16, 16 + size);
          pending = pending.subarray(16 + size);
          if (jpeg.readUInt16BE(0) !== 0xffd8 || jpeg.readUInt16BE(size - 2) !== 0xffd9) continue;
          this.frame = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
          if (first) { first = false; resolve(); }
        }
      });
    });
  }

  private async upload(target: NonNullable<BambuLocal["target"]>, path: string, bytes: Uint8Array) {
    const { Client } = await import("basic-ftp");
    const ftp = new Client(12_000);
    try {
      await ftp.access({ host: target.host, port: 990, secure: "implicit", user: "bblp",
        password: target.accessCode, secureOptions: target.tls });
      await ftp.uploadFrom(Readable.from([bytes]), path);
      if (await ftp.size(path) !== bytes.length) throw new Error("The SD card copy did not match the reviewed package size.");
    } finally { ftp.close(); }
  }

  async start(slicer: Slicer, id: string, mapping: LocalFeed[], confirm: (status: LocalStatus) => Promise<boolean>) {
    if (!Array.isArray(mapping) || mapping.some(tray => tray !== "external" && !trays.includes(tray)) ||
        new Set(mapping).size !== mapping.length) throw new Error("Choose a different AMS slot for each filament.");
    const { target, mqtt } = this;
    if (!target || !mqtt?.connected) throw new Error("Pair the printer first.");
    if (this.pending && !this.pending.ended) {
      throw new Error("Your last print has not been reported as finished. Wait for it to end. If the printer is already free, disconnect and pair again.");
    }
    const slice = slicer.requireExportable(id);
    const summary = slice.summary;
    if (summary.printer !== target.model || !summary.connectedPackage || summary.materials.length < 1 || summary.materials.length > 4 ||
        summary.materials.some((material, index) => material.tool !== index) ||
        mapping.length !== summary.materials.length) {
      throw new Error(`Generate and review a package for this ${printers[target.model].label} and map all of its filaments.`);
    }
    const usingAms = !mapping.includes("external");
    const extended = extendedBambuModel(target.model);
    if (extended && (!usingAms || mapping.length !== 1)) {
      throw new Error("Select one slot on the primary nozzle’s AMS 2 Pro.");
    }
    if (!usingAms && mapping.length !== 1) throw new Error("Use a single filament for the external spool.");
    const snapshot = (status: LocalStatus) => mapping.flatMap(tray => tray === "external" ? [] : [status.slots[tray - 1]]);
    const verify = (status: LocalStatus) => {
      if (!["IDLE", "FINISH", "FAILED"].includes(status.state)) throw new Error("The printer must be idle before starting a new job.");
      if (extended && !status.primaryRoute?.ready) {
        throw new Error("Verify one AMS 2 Pro on the primary nozzle and a reported 0.4 mm nozzle before starting.");
      }
      if (usingAms && (status.extraFeeders || (target.model === "a2l" && status.feederUnit === null))) throw new Error("Connect a single four-slot AMS unit for this workflow.");
      for (const spool of snapshot(status)) {
        if (spool.occupied !== true || (spool.material && spool.material.toLowerCase() !== summary.material)) {
          throw new Error(`AMS A${spool.tray} must be occupied and match ${summary.material.toUpperCase()}.`);
        }
      }
    };
    const before = await this.refresh(!!extended);
    verify(before);
    if (!await confirm(before)) return false;
    const bytes = await slicer.reviewedBambuPackage(slice);
    const name = `Studio-${randomUUID().slice(0, 12)}`;
    const { path, url } = bambuStorage(target.model, `${name}.gcode.3mf`);
    await this.upload(target, path, bytes);
    const current = await this.refresh(!!extended);
    verify(current);
    if (this.target !== target || this.mqtt !== mqtt || current.feederUnit !== before.feederUnit ||
        JSON.stringify(current.primaryRoute) !== JSON.stringify(before.primaryRoute) || JSON.stringify(snapshot(current)) !== JSON.stringify(snapshot(before)) ||
        slicer.requireExportable(id) !== slice) throw new Error("The reviewed job or AMS spool changed. Review it again.");
    const seq = String(this.sequence++);
    const rejected = () => { this.pending = undefined; this.progress = null; };
    this.pending = { id: seq, name, expected: mapping };
    this.progress = { expected: mapping, seen: [], observed: null, state: "waiting" };
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => finish(new Error("The printer did not confirm the start. Check the printer before trying again.")), 12_000);
      const finish = (error?: Error) => {
        clearTimeout(timeout);
        mqtt.off("message", listen);
        if (error) reject(error); else resolve();
      };
      const listen = (topic: string, bytes: Buffer) => {
        if (topic !== `device/${target.serial}/report` || bytes.length > 1_000_000) return;
        let payload: Fields;
        try { payload = object(JSON.parse(bytes.toString()).print); } catch { return; }
        if (payload.command !== "project_file" || String(payload.sequence_id) !== seq) return;
        const accepted = String(payload.result).toUpperCase() === "SUCCESS";
        // A clear refusal means nothing started, so the job can be sent again after fixing the cause.
        if (!accepted) rejected();
        finish(accepted ? undefined :
          new Error("The printer rejected the job. Check Developer Mode and the printer’s display."));
      };
      mqtt.on("message", listen);
      void mqtt.publishAsync(this.requestTopic(), JSON.stringify({ print: {
        sequence_id: seq, command: "project_file", param: "Metadata/plate_1.gcode",
        url, subtask_name: name,
        ...(extended ? { file: `${name}.gcode.3mf`, auto_bed_leveling: 1, extrude_cali_flag: 0,
          extrude_cali_manual_mode: 0, nozzle_offset_cali: extended.tool === "single" ? 0 : 2 } : {}),
        ...(target.model === "a2l" ? { file: `${name}.gcode.3mf`, auto_bed_leveling: 1, extrude_cali_flag: 0 } : {}),
        md5: extended ? "" : createHash("md5").update(unpackConnectedPlate(bytes)).digest("hex"),
        project_id: "0", profile_id: "0", task_id: "0", subtask_id: "0", bed_type: "auto",
        timelapse: false, bed_leveling: true, flow_cali: false, vibration_cali: target.model !== "p2s", layer_inspect: false,
        use_ams: usingAms, ...bambuFeedMapping(target.model, mapping, current.feederUnit),
      } }), { qos: 0 }).catch(() => finish(new Error("Start delivery is unknown. Check the printer before trying again.")));
    });
    return true;
  }
}
