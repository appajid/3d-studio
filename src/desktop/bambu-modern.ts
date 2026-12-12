import { extendedBambuModel, localBambuModels, type LocalBambuModel } from "../printer/bambu-models";
import type { LocalStatus } from "../printer/local";
import type { Tray } from "../printer/bambu";
import { printers } from "../print/setup";

type Fields = Record<string, unknown>;
export const fields = (value: unknown): Fields =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
export function whole(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return null;
  const integer = Number(value);
  return Number.isSafeInteger(integer) && integer >= 0 ? integer : null;
}
const version = (value: unknown) => typeof value === "string" && /^\d{2}(\.\d{2}){3}$/.test(value) ? value : undefined;

export function identifyLanPrinter(info: Fields) {
  if (!Array.isArray(info.module)) return;
  const modules = info.module.map(fields);
  const ota = modules.filter(module => module.name === "ota");
  if (ota.length !== 1) return;
  const reported = ota[0];
  const matches = (Object.keys(localBambuModels) as LocalBambuModel[]).filter(model => {
    const config = extendedBambuModel(model);
    return config && reported.product_name === printers[model].label &&
      (!reported.project_name || reported.project_name === config.modelId);
  });
  if (matches.length !== 1) return;
  const feeder = modules.find(module => module.name === "n3f/0");
  return { model: matches[0], firmware: version(reported.sw_ver), feederFirmware: version(feeder?.sw_ver) };
}

function word(value: unknown) {
  return typeof value === "string" && /^[a-f\d]{1,8}$/i.test(value) ? Number.parseInt(value, 16) : null;
}

export function modernAmsMask(value: unknown) {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^[a-f\d]{1,64}$/i.test(text)) return null;
  const bits = BigInt("0x" + text);
  return { slots: Number(bits & 15n), otherUnits: bits >> 4n !== 0n };
}

export class BambuPrimaryRoute {
  active: LocalStatus["active"] = null;
  wrongActiveTool = false;
  ready = false;
  nozzle: number | null = null;
  lastCompleteReport = 0;

  // Orca's verified profiles map their first logical nozzle to device index 1
  // on dual-nozzle models, including the H2C's fixed nozzle.
  private readonly primaryTool: number;
  constructor(tool: NonNullable<ReturnType<typeof extendedBambuModel>>["tool"]) {
    this.primaryTool = tool === "single" ? 0 : 1;
  }

  update(print: Fields) {
    const ams = fields(print.ams);
    const device = fields(print.device);
    const nozzle = fields(device.nozzle);
    const extruder = fields(device.extruder);
    this.active = this.activeSlot(extruder);
    const unitList = Array.isArray(ams.ams) ? ams.ams.map(fields) : undefined;
    if (unitList && (unitList.length !== 1 || whole(unitList[0].id) !== 0)) this.ready = false;
    if (!unitList || !("tray_exist_bits" in ams) || !Array.isArray(nozzle.info)) return;
    this.lastCompleteReport = Date.now();
    const units = modernAmsMask(ams.ams_exist_bits);
    const slots = modernAmsMask(ams.tray_exist_bits);
    const info = word(unitList[0]?.info);
    const connectedToPrimary = info !== null && (info & 15) === 3 && ((info >> 8) & 15) === this.primaryTool;
    this.nozzle = this.primaryTool;
    const nozzles = nozzle.info.map(fields).filter(item => whole(item.id) === this.nozzle);
    const size = nozzles[0]?.diameter;
    const standardSize = nozzles.length === 1 && (size === 0.4 || size === "0.4");
    this.ready = units?.slots === 1 && !units.otherUnits && !!slots && !slots.otherUnits &&
      unitList.length === 1 && whole(unitList[0].id) === 0 && connectedToPrimary && standardSize;
  }

  private activeSlot(extruder: Fields): LocalStatus["active"] {
    const state = whole(extruder.state);
    this.wrongActiveTool = false;
    if (state === null || !Array.isArray(extruder.info)) return null;
    const activeTool = (state >> 8) & 1;
    if (activeTool !== this.primaryTool) {
      this.wrongActiveTool = true;
      return null;
    }
    const snow = whole(extruder.info.map(fields).find(item => whole(item.id) === this.primaryTool)?.snow);
    if (snow === 0xffff) return "unloaded";
    return snow !== null && snow <= 3 ? (snow + 1) as Tray : null;
  }
}
