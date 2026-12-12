import { prusaColors, prusaRoutes, prusaVersion, type PrusaModel } from "./prusa-routes";
import { bambuOfflineVersion } from "./bambu-preview";

export const features = ["Outer walls", "Inner walls", "Sparse infill", "Solid infill", "Top / bottom",
  "Supports", "Support interface", "Skirt / brim", "Purge", "Other extrusion", "Travel", "Bridges", "Ironing"] as const;
export const travel = features.indexOf("Travel");
const bridges = features.indexOf("Bridges");
const ironing = features.indexOf("Ironing");
const other = 9;
const maxSegments = 2_000_000;
const maxLayers = 7000;
const maxMaterials = 16;
const maxFindings = 80;
export const maxGcodeBytes = 100 * 1024 * 1024;

export type PreviewHeader = { seconds?: number; grams?: number; filamentMm?: number; z: number[]; terminalHeightMissing?: boolean };
export type CommandFinding = {
  command: string; line: number; layer?: number; count: number;
  effect: "outside-toolpath" | "partial-toolpath"; explanation: string;
};
type MaterialChange = { line: number; tool: number };
export type Layer = { z: number; segments: Float32Array; tools: Uint8Array; changes: MaterialChange[] };
export type LayerView = Layer & { thickness: number; context?: { segments: Float32Array; tools: Uint8Array; sampled: boolean } };
export type LayerPreview = PreviewHeader & {
  layers: Layer[]; findings: CommandFinding[]; omittedFindings: number; partial: boolean;
  materials: { tool: number; color?: string }[];
};

function safeNumber(value: unknown, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max) {
    throw new Error("OrcaSlicer returned invalid print estimates.");
  }
  return value;
}

export function parseStatistics(stats: unknown): PreviewHeader {
  const data = stats as { version?: unknown; generator?: string; units?: Record<string, string>;
    summary?: { time: unknown; weight: unknown; layer_count: unknown; filaments: { length: unknown }[] };
    layers?: { z?: unknown }[] };
  const summary = data?.summary;
  if (data?.version !== 1 || data.generator !== "OrcaSlicer 2.5.3" || data.units?.time !== "s" ||
      data.units.length !== "mm" || data.units.weight !== "g" || !summary || !Array.isArray(data.layers) ||
      !data.layers.length || data.layers.length > maxLayers || summary.layer_count !== data.layers.length ||
      !Array.isArray(summary.filaments) || summary.filaments.length < 1 || summary.filaments.length > maxMaterials) {
    throw new Error("OrcaSlicer did not return supported filament estimates.");
  }
  const z = data.layers.map(layer => safeNumber(layer.z, 500));
  // Orca 2.5.3 can put zero in statistics for a final nominal layer without extrusion.
  const terminalHeightMissing = z.length > 1 && z.at(-1) === 0 && z[z.length - 2] > 0;
  if (z.some((value, index) => index > 0 && value < z[index - 1] - 0.0001 &&
      !(terminalHeightMissing && index === z.length - 1))) {
    throw new Error("OrcaSlicer returned layers in an unsupported order.");
  }
  const estimate = (value: unknown, max: number) => value == null ? undefined : safeNumber(value, max);
  const lengths = summary.filaments.map(filament => estimate(filament?.length, 100_000_000));
  return {
    seconds: estimate(summary.time, 31_536_000), grams: estimate(summary.weight, 100_000),
    filamentMm: lengths.every((length): length is number => length !== undefined)
      ? safeNumber(lengths.reduce((sum, length) => sum + length, 0), 100_000_000) : undefined, z, terminalHeightMissing,
  };
}

function classify(label: string) {
  const name = label.trim().toLowerCase();
  if (name === "custom") return other;
  if (name.includes("support")) return name.includes("interface") ? 6 : 5;
  if (/skirt|brim/.test(name)) return 7;
  if (/purge|prime tower|wipe tower|flush/.test(name)) return 8;
  if (/outer wall|external perimeter/.test(name)) return 0;
  if (/wall|perimeter/.test(name)) return 1;
  if (name.includes("ironing")) return ironing;
  if (name.includes("bridge")) return bridges;
  if (/top|bottom|skin/.test(name)) return 4;
  if (name.includes("solid")) return 3;
  if (name.includes("infill")) return 2;
  return other;
}

type Axis = { position?: number; offset: number };
function move(axis: Axis, input: number | undefined, absolute: boolean) {
  if (input === undefined) return axis.position;
  return absolute ? input + axis.offset : axis.position === undefined ? undefined : axis.position + input;
}
const controls = [
  { codes: /^(M104|M109|M140|M190|M142|M106|M107|M710)$/, explanation: "Temperature or fan control." },
  { codes: /^(M73(?:\.2)?|M201(?:\.2)?|M203|M204|M205|M220|M221|M900|M975|M991|G4|M400)$/,
    explanation: "Progress, timing or printer speed and flow control." },
  { codes: /^(M115|M862\.[13]|M17|M18|M84|M412|M981|M624|M625)$/, explanation: "Printer, motor or object status control." },
];
const p2sFanRoutine = [
  /^M622\.1 S0$/,
  /^M1002 judge_flag ventobox_replace_aux1_fan_flag$/,
  /^M622 J0$/,
  /^M106 P10 S(?:(?:[0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-4])(?:\.[0-9]+)?|255(?:\.0+)?)$/,
  /^M623$/,
];
const numberWord = /([A-Z])\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/gi;

export type PreviewOptions = { firmware?: "marlin2" | "klipper" | "reprapfirmware"; prusaMk4s?: boolean; prusa?: PrusaModel; neptune4Pro?: boolean; bambuAms?: boolean; p2sAuxiliaryFan?: boolean; x1Inspection?: boolean; aSeries?: boolean; a2lDetection?: boolean; bambuNozzles?: readonly number[] };
export async function indexGcode(lines: AsyncIterable<string> | Iterable<string>, header: PreviewHeader,
  options: PreviewOptions = {}): Promise<LayerPreview> {
  const x: Axis = { position: 0, offset: 0 }, y: Axis = { position: 0, offset: 0 };
  let e: number | undefined = 0;
  let absoluteXY = true, absoluteE = true, units = 1, pathReliable = true;
  const nozzleMap = options.bambuNozzles;
  const prusa = options.prusa;
  const engine = prusa ? "PrusaSlicer" : nozzleMap ? "Bambu Studio" : "OrcaSlicer";
  let vendorChange = false;
  let pendingSwitch: { to: number; signature: string; ended: boolean; feed: "awaiting" | "selected" | "closed" } | undefined;
  let vendorRoutes = 0;
  let generated = false, ended = false, inLayer = false, custom = false;
  let category = other, tool = 0, lineNumber = 0, omittedFindings = 0;
  let numberOfSegments = 0, extrusions = 0, partial = false, changeCount = 0;
  let optionalRoutine: "timelapse" | "nozzle-check" | undefined;
  let optionalMovement = false;
  let calibrationFlag = false, calibrationBlock = false, a2lFilamentChange = false;
  let p2sFanStep = 0;
  let nominalTerminalZ: number | undefined;
  let terminalExtrusion = false;
  const terminalLayer = () => header.terminalHeightMissing && inLayer && layers.length === header.z.length - 1;
  let points: number[] = [], tools: number[] = [], changes: MaterialChange[] = [];
  const layers: Layer[] = [], findings = new Map<string, CommandFinding>(), materialIds = new Set<number>();
  let colors: string[] = prusa ? [...prusaColors] : [];

  function finding(command: string, effect: CommandFinding["effect"], explanation: string) {
    partial ||= effect === "partial-toolpath";
    const layer = inLayer && !ended ? layers.length + 1 : undefined;
    const key = JSON.stringify([command, effect, explanation, effect === "partial-toolpath" ? layer : undefined]);
    const previous = findings.get(key);
    if (previous) { previous.count++; return; }
    if (findings.size === maxFindings) {
      const informational = effect === "partial-toolpath" &&
        [...findings.entries()].find(([, entry]) => entry.effect === "outside-toolpath");
      if (!informational) { omittedFindings++; return; }
      omittedFindings += informational[1].count;
      findings.delete(informational[0]);
    }
    findings.set(key, { command, line: lineNumber, layer, count: 1, effect, explanation });
  }
  function finish() {
    let z = header.z[layers.length];
    if (z === undefined) throw new Error("The toolpath and OrcaSlicer layer estimates disagree.");
    if (terminalLayer()) {
      if (nominalTerminalZ === undefined || nominalTerminalZ <= layers.at(-1)!.z || terminalExtrusion) {
        throw new Error("The toolpath and OrcaSlicer layer estimates disagree at the final layer.");
      }
      z = nominalTerminalZ;
    }
    layers.push({ z, segments: Float32Array.from(points), tools: Uint8Array.from(tools), changes });
    points = [];
    tools = [];
    changes = [];
  }

  for await (const line of lines) {
    lineNumber++;
    if (line.length > 65536) throw new Error("The G-code contains a line that is too long.");
    const trimmed = line.trim();
    if (!generated && (prusa ? trimmed.startsWith(`; generated by PrusaSlicer ${prusaVersion} `) : nozzleMap ? trimmed === `; BambuStudio ${bambuOfflineVersion}`
      : /^;.*(?:OrcaSlicer[ -]2\.5\.3)/i.test(trimmed))) generated = true;
    if (/^;\s*EXECUTABLE_BLOCK_START\s*$/i.test(trimmed)) ended = false;
    if (/^;\s*(?:CHANGE_LAYER|LAYER_CHANGE)\s*$/.test(trimmed)) {
      if (p2sFanStep) {
        finding("P2S auxiliary fan", "partial-toolpath", "The auxiliary fan routine crossed a layer boundary.");
        p2sFanStep = 0;
        pathReliable = false;
      }
      if (vendorChange || pendingSwitch) throw new Error("An incomplete Bambu Studio tool change crossed a layer boundary.");
      if (inLayer) finish();
      inLayer = true;
      custom = optionalMovement = a2lFilamentChange = false;
      optionalRoutine = undefined;
      category = other;
      continue;
    }
    if (terminalLayer() && !ended) {
      const marker = /^;\s*(?:Z_HEIGHT|Z)\s*:\s*(\d+(?:\.\d+)?)\s*$/i.exec(trimmed);
      if (marker) {
        const value = Number(marker[1]);
        if (value > 500 || (nominalTerminalZ !== undefined && value !== nominalTerminalZ)) {
          throw new Error("The toolpath has an invalid final layer height.");
        }
        nominalTerminalZ = value;
      }
    }
    const feature = /^;\s*(?:TYPE|FEATURE)\s*:\s*(.*)$/i.exec(trimmed);
    if (feature) { custom = feature[1].trim().toLowerCase() === "custom"; category = classify(feature[1]); continue; }
    if (/^;\s*(?:filament end gcode|Filament-specific end gcode|MACHINE_END_GCODE_START)\s*$/i.test(trimmed) && custom && layers.length + 1 === header.z.length) ended = true;
    if (/^;\s*(?:EXECUTABLE_BLOCK_END|CONFIG_BLOCK_START|filament used\s*\[)/i.test(trimmed)) ended = true;
    if (/^;\s*SKIPTYPE\s*:\s*timelapse\s*$/i.test(trimmed)) optionalRoutine = "timelapse";
    if (options.a2lDetection && /^;\s*SKIPTYPE\s*:\s*g39_detection\s*$/i.test(trimmed)) optionalRoutine = "nozzle-check";
    if (/^;\s*SKIPPABLE_END\s*$/i.test(trimmed)) {
      if (optionalMovement) { x.position = y.position = undefined; e = undefined; }
      optionalRoutine = undefined;
      optionalMovement = false;
    }
    if (nozzleMap && inLayer && !ended) {
      const switchMarker = /^; NOZZLE_CHANGE_(START|END) (OF(\d+) NF(\d+) ON(\d+) NN(\d+))$/.exec(trimmed);
      if (switchMarker) {
        const [, phase, signature, from, to, oldNozzle, newNozzle] = switchMarker;
        if (phase === "START" && !pendingSwitch && Number(from) === tool && from !== to &&
            nozzleMap[Number(from)] === Number(oldNozzle) && nozzleMap[Number(to)] === Number(newNozzle)) {
          pendingSwitch = { to: Number(to), signature, ended: false, feed: "awaiting" };
        } else if (phase === "END" && pendingSwitch?.signature === signature && !pendingSwitch.ended) {
          pendingSwitch.ended = true;
        } else throw new Error("A Bambu Studio nozzle change disagrees with the selected route.");
      }
      if (trimmed === "; FilamentChangeGCodeStart") {
        if (vendorChange || !pendingSwitch?.ended) throw new Error("A filament change is missing its Bambu Studio nozzle route.");
        vendorChange = true;
      }
      if (trimmed === "; FilamentChangeGCodeEnd") {
        if (!vendorChange || pendingSwitch?.to !== tool || pendingSwitch?.feed !== "closed") throw new Error("A Bambu Studio filament change did not select its expected material.");
        vendorRoutes++;
        vendorChange = false;
        pendingSwitch = undefined;
      }
    }
    const filamentColors = /^;\s*filament_colour\s*=\s*(.+)$/i.exec(trimmed);
    if (filamentColors && !prusa) colors = filamentColors[1].split(";", maxMaterials).map(color => color.trim());

    const code = trimmed.split(";", 1)[0].trim();
    if (!code) continue;
    const command = /^([GMT])(\d+(?:\.\d+)?)(?=\s|[A-Z]|$)/i.exec(code);
    const mode = command ? command[1].toUpperCase() + Number(command[2]) : "Unrecognized instruction";
    const body = command ? code.slice(command[0].length) : code;
    const drawing = inLayer && !ended && !optionalRoutine;
    if (drawing && options.neptune4Pro && code === "M141 S0") {
      finding(mode, "outside-toolpath", "Chamber temperature control emitted by the Neptune 4 Pro profile.");
      continue;
    }
    if (drawing && (options.prusaMk4s || prusa) && (/^M74 W\d+(?:\.\d+)?$/.test(code) || /^M486 S(?:-1|\d+)$/.test(code))) {
      finding(mode, "outside-toolpath", "Prusa progress or object identification label.");
      continue;
    }
    if (prusa === "xl2" && /^P0 S1(?: L2 D0)?$/.test(code)) {
      if (drawing) finding("P0", "outside-toolpath", "XL firmware-controlled tool parking. Preview resumes at the next explicit position.");
      x.position = y.position = undefined;
      continue;
    }
    if (drawing && prusa && (/^(?:M572 S(?:\d+(?:\.\d+)?|\.\d+)|M591 (?:R|S0)|M220 B)$/.test(code) ||
        (prusa === "xl2" && /^M104\.1 T[01] P\d+ Q\d+ S\d+$/.test(code)))) {
      finding(mode, "outside-toolpath", "Prusa extrusion pressure, filament detection, speed, or deferred temperature setting.");
      continue;
    }
    if (drawing && options.firmware === "klipper" &&
        (/^SET_VELOCITY_LIMIT(?: (?:ACCEL|ACCEL_TO_DECEL|MINIMUM_CRUISE_RATIO|SQUARE_CORNER_VELOCITY|VELOCITY)=\d+(?:\.\d+)?)+$/.test(code)
          || /^EXCLUDE_OBJECT_(?:START|END) NAME=[A-Za-z0-9_-]{1,160}$/.test(code))) {
      finding(code.split(" ", 1)[0], "outside-toolpath", "Klipper motion limit or object identification label.");
      continue;
    }
    if (options.p2sAuxiliaryFan && drawing && (p2sFanStep || p2sFanRoutine[0].test(code))) {
      if (p2sFanRoutine[p2sFanStep].test(code)) {
        p2sFanStep = (p2sFanStep + 1) % p2sFanRoutine.length;
        if (!p2sFanStep) finding("P2S auxiliary fan", "outside-toolpath", "Conditional auxiliary fan control.");
        continue;
      }
      finding("P2S auxiliary fan", "partial-toolpath", "An unexpected conditional fan routine could affect later toolpaths.");
      p2sFanStep = 0;
      pathReliable = false;
    }
    if (options.a2lDetection && drawing && mode === "M620" && /^S[0-3]A$/.test(body.trim())) {
      a2lFilamentChange = true;
    }
    if (a2lFilamentChange && drawing) {
      const args = body.trim();
      const verticalLift = mode === "G2" && /^Z\d+(?:\.\d+)? I0\.86 J0\.86 P1 F10000$/.test(args);
      if (verticalLift || /^(G17|M983\.3|M1015\.[34]|G390\.7|M620\.6)$/.test(mode) ||
          /^SYNC T\d+(?:\.\d+)?$/.test(code)) {
        finding(mode === "Unrecognized instruction" ? "SYNC" : mode, "outside-toolpath", "A2L filament-change routine.");
        if (mode === "M620.6") a2lFilamentChange = false;
        continue;
      }
    }
    if (options.aSeries && drawing) {
      if (calibrationBlock) {
        finding(mode, "outside-toolpath", "Conditional A-series filament maintenance.");
        if (mode === "M623") calibrationBlock = false;
        continue;
      }
      if (mode === "M1002" && (body.trim() === "judge_flag filament_need_cali_flag" ||
          (a2lFilamentChange && body.trim() === "judge_flag powerloss_resume_flag"))) {
        calibrationFlag = true;
        finding(mode, "outside-toolpath", "A-series filament calibration flag.");
        continue;
      }
      if (calibrationFlag && mode === "M622" && body.trim() === "J1") {
        calibrationFlag = false;
        calibrationBlock = true;
        finding(mode, "outside-toolpath", "Conditional A-series filament maintenance.");
        continue;
      }
      calibrationFlag = false;
      if (/^(M620\.10|M622\.1|M9833|M1007|G392)$/.test(mode) ||
          (mode === "M1002" && /^set_filament_type:[A-Z0-9+ _-]+$/i.test(body.trim()))) {
        finding(mode, "outside-toolpath", "A-series filament-change control.");
        continue;
      }
    }
    if (vendorChange && pendingSwitch && /^(?:M620|M621)$/.test(mode) && /^S\d+A$/.test(body.trim())) {
      if (body.trim() !== `S${pendingSwitch.to}A` ||
          (mode === "M620" && pendingSwitch.feed !== "awaiting") ||
          (mode === "M621" && (pendingSwitch.feed !== "selected" || tool !== pendingSwitch.to))) {
        throw new Error("Bambu Studio generated a feeder command for an unexpected material channel.");
      }
      pendingSwitch.feed = mode === "M620" ? "selected" : "closed";
    }
    if (nozzleMap && drawing && vendorChange && (
        /^(?:M620(?:\.(?:1|6|11|15))?|M621|M622(?:\.1)?|M623|M628|M629|M650\.(?:5|8|11)|M983\.3|M1015\.[45])$/.test(mode) ||
        (mode === "G387" && /^Y\d+(?:\.\d+)? J1 F(?:18000|60000)$/.test(body.trim())) ||
        /^SYNC T[01]$/.test(code) ||
        (mode === "M1002" && /^(?:gcode_claim_action\s*:\s*[04]|set_next_filament_id:[A-Z0-9]+|set_filament_type:[A-Z0-9+ _-]+|judge_flag powerloss_resume_flag|set_flag powerloss_resume_flag=0)$/.test(body.trim())))) {
      finding(mode === "Unrecognized instruction" ? "SYNC" : mode, "outside-toolpath", "Bambu Studio vendor tool maintenance.");
      if (mode === "G387") x.position = y.position = undefined;
      continue;
    }
    if (nozzleMap && drawing && (/^(?:G17|M971|M632|M633|M639|M100[34])$/.test(mode) ||
        (mode === "M1002" && /^gcode_claim_action\s*:\s*0$/.test(body.trim())))) {
      finding(mode, "outside-toolpath", "Bambu Studio layer control.");
      continue;
    }
    if (optionalRoutine) {
      optionalMovement ||= /^(G[0-3]|G92)$/.test(mode);
      finding(mode, "outside-toolpath", optionalRoutine === "timelapse" ? "Optional timelapse routine." : "Optional A2L nozzle detection routine.");
      continue;
    }
    if (!drawing && !/^(G0|G1|G20|G21|G90|G91|G92|M82|M83|T[0-9]+)$/.test(mode)) {
      finding(mode, "outside-toolpath", inLayer ? "Printer shutdown routine." : "Printer startup or calibration routine.");
      if (!inLayer && /^(G28|G29|G80)$/.test(mode)) x.position = y.position = undefined;
      continue;
    }

    if (mode === "G90" || mode === "G91") { absoluteXY = mode === "G90"; continue; }
    if (mode === "M82" || mode === "M83") { absoluteE = mode === "M82"; continue; }
    if (mode === "G20" || mode === "G21") { units = mode === "G20" ? 25.4 : 1; continue; }
    if (/^T\d+$/.test(mode) && Number(mode.slice(1)) < maxMaterials) {
      const next = Number(mode.slice(1));
      if (prusa && !ended) {
        if (next >= prusaRoutes[prusa].channels || (prusa === "xl2" ? body.trim() !== "S1 L0 D0" : body.trim() !== "")) {
          throw new Error("PrusaSlicer selected an unexpected tool or filament slot.");
        }
        if (prusa === "xl2" && next !== tool) x.position = y.position = undefined;
      }
      if (nozzleMap && !ended && (next >= nozzleMap.length ||
          (drawing && next !== tool && (!vendorChange || pendingSwitch?.to !== next || pendingSwitch.feed !== "selected")))) {
        throw new Error("The Bambu Studio toolpath selected an unexpected material channel.");
      }
      if (drawing && next !== tool) {
        if (++changeCount > maxSegments) throw new Error("The toolpath contains too many material changes.");
        changes.push({ line: lineNumber, tool: next });
      }
      if (!ended) tool = next;
      continue;
    }

    if (!["G0", "G1", "G2", "G3", "G92"].includes(mode)) {
      if (options.bambuAms && /^(M620(?:\.1|\.11)?|M621|M628|M629)$/.test(mode)) {
        finding(mode, "outside-toolpath", "Bambu AMS filament change. Explicit tool and XY moves are drawn separately.");
        continue;
      }
      if (options.x1Inspection && mode === "M976" && /^\s*S1\s+P1\s*$/i.test(body)) {
        finding(mode, "outside-toolpath", "X1-series first-layer inspection.");
        continue;
      }
      if (options.a2lDetection && mode === "M1007" && body.trim() === "L1") {
        finding(mode, "outside-toolpath", "A2L layer monitoring.");
        continue;
      }
      const control = controls.find(rule => rule.codes.test(mode));
      if (control) finding(mode, "outside-toolpath", control.explanation);
      else if (drawing) {
        finding(mode, "partial-toolpath", "The preview cannot determine how this command affects later toolpaths.");
        pathReliable = false;
      } else finding(mode, "outside-toolpath", "Printer startup or shutdown operation.");
      continue;
    }

    const allowedWords = mode === "G2" || mode === "G3" ? "XYZEF IJKRP" : "XYZEF";
    const words = [...body.matchAll(numberWord)];
    if (drawing && (body.replace(numberWord, "").trim() ||
        words.some(word => !allowedWords.includes(word[1].toUpperCase())))) {
      finding(mode, "partial-toolpath", "This move uses coordinates or options the preview cannot interpret.");
      pathReliable = false;
      continue;
    }
    const values: Partial<Record<string, number>> = {};
    for (const word of words) {
      const value = Number(word[2]) * units;
      if (!Number.isFinite(value) || Math.abs(value) > 10_000_000) throw new Error("Unsupported G-code coordinates.");
      values[word[1].toUpperCase()] = value;
    }
    const { X, Y, E } = values;
    if (mode === "G92") {
      if (X !== undefined && x.position !== undefined) x.offset = x.position - X;
      if (Y !== undefined && y.position !== undefined) y.offset = y.position - Y;
      if ((X !== undefined && x.position === undefined || Y !== undefined && y.position === undefined) && drawing) {
        finding(mode, "partial-toolpath", "A position reset followed a move whose position is unknown.");
        pathReliable = false;
      }
      if (E !== undefined) e = E;
      continue;
    }
    const nextX = move(x, X, absoluteXY), nextY = move(y, Y, absoluteXY);
    const deltaE = E === undefined ? 0 : !absoluteE ? E : e === undefined ? undefined : E - e;
    const movesXY = X !== undefined || Y !== undefined;
    const curved = mode === "G2" || mode === "G3";
    if (drawing && !custom && terminalLayer() && (movesXY || curved) && E !== undefined &&
        (deltaE === undefined || deltaE > 0.000001)) terminalExtrusion = true;
    if (nozzleMap && drawing && mode === "G3" && !movesXY && E === undefined &&
        values.Z !== undefined && values.I !== undefined && values.J !== undefined && values.P === 1) {
      finding(mode, "outside-toolpath", "Helical nozzle lift with no extrusion or net XY displacement.");
      continue;
    }
    if (drawing && curved) finding(mode, "partial-toolpath", "This curved move cannot be drawn.");
    if (drawing && custom && movesXY) finding(mode, "partial-toolpath", "This custom move occurs inside a printed layer.");
    if (drawing && pathReliable && !custom && !curved && movesXY &&
        x.position !== undefined && y.position !== undefined && nextX !== undefined && nextY !== undefined &&
        (x.position !== nextX || y.position !== nextY)) {
      if (deltaE === undefined) {
        finding(mode, "partial-toolpath", "The extrusion position is unknown, so this move cannot be drawn.");
      } else {
        if (++numberOfSegments > maxSegments) throw new Error("The toolpath is too large for the layer preview.");
        const extruding = deltaE > 0.000001;
        points.push(x.position, y.position, nextX, nextY, extruding ? category : travel);
        tools.push(tool);
        if (extruding) { extrusions++; materialIds.add(tool); }
      }
    } else if (drawing && deltaE !== undefined && deltaE > 0.000001 && movesXY && !curved && !custom && pathReliable &&
        (x.position === undefined || y.position === undefined || nextX === undefined || nextY === undefined)) {
      finding(mode, "partial-toolpath", "The extrusion starts from an unknown position.");
    }
    x.position = nextX;
    y.position = nextY;
    if (E !== undefined) e = absoluteE ? E : e === undefined ? undefined : e + E;
  }
  if (p2sFanStep) finding("P2S auxiliary fan", "partial-toolpath", "The auxiliary fan routine is incomplete.");
  if (nozzleMap && (vendorChange || pendingSwitch || (nozzleMap.length > 1 && !vendorRoutes))) {
    throw new Error("The Bambu Studio toolpath did not complete the selected nozzle routes.");
  }
  if (inLayer) finish();
  if (!generated || layers.length !== header.z.length || (!extrusions && !partial)) {
    throw new Error(`The G-code did not match the expected ${engine} layers.`);
  }
  const materials = [...materialIds].sort((a, b) => a - b).map(id => ({
    tool: id, color: /^#[a-f0-9]{6}$/i.test(colors[id] ?? "") ? colors[id] : undefined,
  }));
  const { terminalHeightMissing: _terminalHeightMissing, ...estimates } = header;
  return { ...estimates, z: layers.map(layer => layer.z), layers, materials, partial, findings: [...findings.values()], omittedFindings };
}
