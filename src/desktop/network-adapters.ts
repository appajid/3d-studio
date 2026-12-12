import type { NetworkState } from "../printer/network";
import { cameraAddress, fraction, label, number, object, type PrinterHttp } from "./network-http";

export type Device = {
  device: string; version: string; identity: string;
  bounds?: [number, number, number]; nozzleSize?: number; single: boolean;
  state: NetworkState; filename?: string; nozzle?: number; bed?: number;
  progress?: number; elapsed?: number; remaining?: number; filamentMm?: number;
  successfulMacros?: boolean;
};

function dimensions(x: unknown, y: unknown, z: unknown): Device["bounds"] {
  const a = number(x), b = number(y), c = number(z);
  return a && b && c && a > 0 && b > 0 && c > 0 && a <= 1000 && b <= 1000 && c <= 1000 ? [a, b, c] : undefined;
}

export async function readMoonraker(http: PrinterHttp): Promise<Device> {
  const [infoRaw, queryRaw] = await Promise.all([
    http.json("printer/info"),
    http.json("printer/objects/query?webhooks&print_stats&virtual_sdcard&extruder&heater_bed&configfile"),
  ]);
  const info = object(object(infoRaw).result);
  const query = object(object(object(queryRaw).result).status);
  const stats = object(query.print_stats);
  const config = object(object(query.configfile).settings);
  const x = object(config.stepper_x), y = object(config.stepper_y), z = object(config.stepper_z);
  const atFront = (axis: Record<string, unknown>) => {
    const minimum = number(axis.position_min) ?? 0;
    return minimum <= 0 && minimum >= -7;
  };
  const bounds = config.printer && atFront(x) && atFront(y)
    ? dimensions(x.position_max, y.position_max, z.position_max) : undefined;
  const nozzleSize = number(object(config.extruder).nozzle_diameter);
  const single = !!config.extruder && !Object.keys(config).some(key => /^extruder\d+$/.test(key));
  const successfulMacros = Object.hasOwn(config, "gcode_macro print_start") && Object.hasOwn(config, "gcode_macro print_end");
  const states: Record<string, NetworkState> = { standby: "idle", printing: "printing", paused: "paused",
    complete: "complete", error: "failed", cancelled: "failed" };
  const rawState = label(stats.state);
  const state = info.state === "ready" && object(query.webhooks).state === "ready" && Object.hasOwn(states, rawState)
    ? states[rawState] : "unavailable";
  const device = label(info.hostname), version = label(info.software_version), configuration = label(info.config_file);
  if (!device || !version || !configuration) throw new Error("Moonraker did not report its Klipper host and configuration.");
  return {
    device, version, identity: JSON.stringify([device, version, configuration, bounds, nozzleSize, single, successfulMacros]),
    bounds, nozzleSize, single, successfulMacros, state,
    filename: label(stats.filename) || undefined, nozzle: number(object(query.extruder).temperature), bed: number(object(query.heater_bed).temperature),
    progress: fraction(object(query.virtual_sdcard).progress), elapsed: number(stats.print_duration), filamentMm: number(stats.filament_used),
  };
}

export async function readOctoPrint(http: PrinterHttp): Promise<Device> {
  const [versionRaw, connectionRaw] = await Promise.all([http.json("api/version"), http.json("api/connection")]);
  const version = label(object(versionRaw).server);
  const connection = object(object(connectionRaw).current);
  const profileId = label(connection.printerProfile), port = label(connection.port);
  if (!version || !profileId || !/^[\w.-]{1,120}$/.test(profileId) || profileId === "." || profileId === "..") {
    throw new Error("OctoPrint did not report a connected printer profile.");
  }
  const profile = object(object(await http.json(`api/printerprofiles/${encodeURIComponent(profileId)}`)).profile);
  const device = label(profile.name), model = label(profile.model);
  if (!device || profile.id !== profileId) throw new Error("OctoPrint did not report the active printer identity.");
  const volume = object(profile.volume), extruder = object(profile.extruder);
  const bounds = volume.formFactor === "rectangular" && volume.origin === "lowerleft" && !volume.custom_box
    ? dimensions(volume.width, volume.depth, volume.height) : undefined;
  const nozzleSize = number(extruder.nozzleDiameter), single = extruder.count === 1 && profile.heatedBed === true;
  const identity = JSON.stringify([version, profileId, port, device, model, bounds, nozzleSize, single]);
  const base = { device: model && model !== device ? `${device} · ${model}` : device, version, identity, bounds, nozzleSize, single };
  if (!port || /closed|offline|error|connecting|disconnect/i.test(label(connection.state))) return { ...base, state: "unavailable" };
  const [printerRaw, jobRaw] = await Promise.all([http.json("api/printer"), http.json("api/job")]);
  const printer = object(printerRaw), job = object(jobRaw);
  const flags = object(object(printer.state).flags);
  const file = object(object(job.job).file), progress = object(job.progress), temperatures = object(printer.temperature);
  const state = flags.error === true ? "failed" : flags.paused === true ? "paused" : flags.printing === true ? "printing" :
    flags.operational === true && flags.ready === true && flags.printing === false && flags.paused === false &&
    flags.pausing !== true && flags.cancelling !== true && flags.finishing !== true && label(job.state) === "Operational" ? "idle" : "unavailable";
  return { ...base, state, filename: label(file.path ?? file.name) || undefined, progress: fraction(progress.completion, 100),
    elapsed: number(progress.printTime), remaining: number(progress.printTimeLeft),
    nozzle: number(object(temperatures.tool0).actual), bed: number(object(temperatures.bed).actual) };
}

export async function discoverCamera(http: PrinterHttp, moon: boolean) {
  try {
    const raw = object(await http.json(moon ? "server/webcams/list" : "api/settings"));
    if (moon) {
      const entries = object(raw.result).webcams;
      if (Array.isArray(entries)) for (const entry of entries) {
        const item = object(entry);
        if (item.enabled === false) continue;
        const address = typeof item.snapshot_url === "string" ? cameraAddress(item.snapshot_url, http.base) : undefined;
        if (address) return address;
      }
    } else {
      const webcam = object(raw.webcam);
      const value = object(webcam.compat).snapshot ?? webcam.snapshotUrl ?? webcam.snapshot;
      if (typeof value === "string") return cameraAddress(value, http.base);
    }
  } catch { /* Camera access is optional. A same-server snapshot URL can be provided manually. */ }
}

export async function octoFinished(http: PrinterHttp, filename: string) {
  const entry = object(await http.json(`api/files/local/${filename}`));
  const last = object(object(entry.prints).last);
  return entry.path === filename && entry.origin === "local" && typeof last.success === "boolean" ? last.success : undefined;
}
