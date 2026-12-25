import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { ExtrudeGeometry, Shape } from "three";
import { build } from "esbuild";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";

const source = [
  "./src/create/design.ts", "./src/geometry/mesh.ts", "./src/library/project.ts",
  "./src/print/setup.ts", "./src/print/prusa-routes.ts", "./src/print/prusa-preview.ts", "./src/print/calibration.ts", "./src/print/custom-printer.ts", "./src/print/model.ts", "./src/print/preview.ts",
  "./src/desktop/orca-process.ts", "./src/desktop/orca-updates.ts", "./src/desktop/slicer.ts",
  "./src/desktop/bambu-modern.ts", "./src/desktop/bambu-rtsp.ts",
  "./src/printer/bambu-models.ts", "./src/desktop/bambu-local.ts", "./src/desktop/filament-library.ts", "./src/printer/bambu.ts", "./src/desktop/bambu-handoff.ts", "./src/print/connected-package.ts",
].map(path => `export * from ${JSON.stringify(path)};`).join("\n");
const { outputFiles } = await build({ stdin: { contents: source, resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "esm" });
const api = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
const project = () => api.newProject(randomUUID(), randomUUID(), "2026-12-02T10:00:00Z");
const configured = (printer = "p1s") => ({ ...api.defaultPrintSettings, printer });
function boxAt(x, y, z, p = project(), [widthMm, depthMm, heightMm] = [10, 8, 8]) {
  const box = api.createPrimitive("box", p, randomUUID());
  box.source.parameters = { widthMm, depthMm, heightMm };
  box.transform.translationMm = [x, y, z];
  return api.exportStl([box], {});
}

test("print intent resolves reproducibly, retains overrides, and reopens with the project", () => {
  const settings = { ...configured(), detail: "ultra-fine", finish: "extra-smooth",
    strength: "extra-strength", supports: "only-where-needed", overrides: { layer_height: 0.18, wall_loops: 5 } };
  assert.equal(api.resolveSettings(settings).layer_height, 0.18);
  assert.equal(api.resolveSettings({ ...settings, detail: "draft", strength: "strong" }).wall_loops, 5);
  const effective = api.resolveSettings({ ...settings, overrides: {} });
  assert.equal(effective.layer_height, 0.12);
  assert.equal(effective.wall_loops, 6);
  assert.equal(effective.outer_wall_speed, 51);
  assert.equal(effective.top_surface_speed, 51);
  assert.equal(effective.support_threshold_angle, 20);
  assert.equal(effective.enable_support, true);
  assert.equal(api.resolveSettings({ ...settings, supports: "off" }).enable_support, false);
  assert.equal(api.resolveSettings({ ...settings, materialUse: "economical" }).sparse_infill_density, 30);
  assert.throws(() => api.resolveSettings({ ...configured("mk3s"), overrides: { outer_wall_speed: 90 } }), /65 mm/);
  assert.throws(() => api.validatePrintSettings({ ...settings, overrides: { start_gcode: "bad" } }), /Unknown/);
  const initial = { ...project(), printSetup: settings };
  const data = api.encodeProject(initial, "0.3.0");
  const files = unzipSync(data);
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  assert.equal(manifest.schemaVersion, 4);
  assert.deepEqual(api.decodeProject(data).printSetup, settings);
  const { finish, ...legacy } = configured();
  manifest.schemaVersion = 3;
  manifest.setup = { ...legacy, version: 1, overrides: { outer_wall_speed: 60 } };
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
  const migrated = api.decodeProject(zipSync(files)).printSetup;
  assert.deepEqual(migrated, { ...configured(), overrides: { outer_wall_speed: 60 } });
  assert.equal(api.resolveSettings(migrated).top_surface_speed, undefined);
});

test("a native project reopens with object colors and exact local filament references", () => {
  const start = project();
  const box = api.createPrimitive("box", start, randomUUID());
  const plan = { colors: { [box.id]: 2 }, profiles: { pla: { 2: "a".repeat(64) }, petg: { 0: "b".repeat(64) } } };
  const design = { ...start.design, objects: [box] };
  const saved = { ...start, design, printSetup: configured(), filamentPlan: plan };
  const bytes = api.encodeProject(saved, "0.5.0");
  assert.equal(JSON.parse(strFromU8(unzipSync(bytes)["manifest.json"])).schemaVersion, 5);
  assert.deepEqual(api.decodeProject(bytes).filamentPlan, plan);
  assert.throws(() => api.encodeProject({ ...saved, design: start.design }, "0.5.0"), /invalid design data/);
  assert.throws(() => api.encodeProject({ ...saved, filamentPlan: { ...plan, profiles: { pla: { 2: "../profile" } } } }, "0.5.0"),
    /invalid design data/);
});

test("staging preserves two positioned meshes and rejects out-of-bounds or floating geometry", () => {
  const bounds = api.printers.p1s.bounds;
  const xml = strFromU8(unzipSync(api.encodePrintPlate([boxAt(35,65,4), boxAt(155,105,4)], bounds))["3D/3dmodel.model"]);
  assert.match(xml, /<item objectid="1"\/><item objectid="2"\/>/);
  assert.match(xml, /<vertex x="30" y="61" z="0"\/>/);
  assert.match(xml, /<vertex x="150" y="101" z="0"\/>/);
  assert.throws(() => api.encodePrintPlate([boxAt(259,80,4)], bounds), /outside/);
  assert.throws(() => api.encodePrintPlate([boxAt(60,80,5)], bounds), /above the plate/);
});

test("preview parses absolute and relative extrusion, layer heights, features, and travel", async () => {
  const header = { seconds: 60, grams: 1, filamentMm: 320, z: [0.2, 0.4] };
  const lines = ["; generated by OrcaSlicer 2.5.3", "G90", "M82", "G92 E0", "G1 X10 Y10",
    "; CHANGE_LAYER", "; FEATURE: Outer wall", "G1 X15 Y10 E1", "G1 X15 Y15",
    "; LAYER_CHANGE", "M83", "T1", ";TYPE:Support interface", "G1 X17 Y15 E.4", "M104 S0",
    "; filament_colour = #ed584e;#124ca0"];
  const parsed = await api.indexGcode(lines, header);
  assert.equal(parsed.layers.length, 2);
  assert.equal(parsed.partial, false);
  assert.deepEqual([...parsed.layers[0].segments], [10, 10, 15, 10, 0, 15, 10, 15, 15, api.travel]);
  assert.deepEqual([...parsed.layers[1].segments], [15, 15, 17, 15, 6]);
  assert.deepEqual([...parsed.layers[1].tools], [1]);
  assert.deepEqual(parsed.layers[1].changes, [{ line: 12, tool: 1 }]);
  assert.deepEqual(parsed.materials.map(x => x.color), ["#ed584e", "#124ca0"]);
  assert.deepEqual(parsed.findings.at(-1), { command: "M104", line: 15, layer: 2, count: 1,
    effect: "outside-toolpath", explanation: "Temperature or fan control." });
  await assert.rejects(api.indexGcode(lines, { ...header, z: [0.2] }), /disagree/);

  const curved = await api.indexGcode(lines.map(x => x === "G1 X15 Y15" ? "G2 X15 Y15 I0 J2" : x), header);
  assert.equal(curved.partial, true);
  assert.equal(curved.findings[0].layer, 1);
  assert.equal(curved.findings[0].line, 9);
  assert.equal(curved.layers[0].segments.length, 5);
  assert.equal(curved.layers[1].segments.length, 5);

  const unknown = await api.indexGcode(lines.map(x => x === "G1 X15 Y15" ? "G5 X15 Y15" : x), header);
  assert.equal(unknown.partial, true);
  assert.equal(unknown.layers[1].segments.length, 0);
  assert.match(unknown.findings[0].explanation, /later toolpaths/);
});

test("P2S fan sequence and X2D shutdown markers keep unrelated commands under review", async () => {
  const opening = ["; OrcaSlicer 2.5.3", "G90", "M83", "G1 X10 Y10",
    "; CHANGE_LAYER", "; FEATURE: Outer wall", "G1 X15 Y10 E0.1"];
  const fan = ["M622.1 S0", "M1002 judge_flag ventobox_replace_aux1_fan_flag",
    "M622 J0", "M106 P10 S94.35", "M623"];
  const closing = ["; FEATURE: Custom", "; MACHINE_END_GCODE_START", "G150.3", "G1 X0 Y0"];
  const header = { z: [0.2] };
  assert.equal((await api.indexGcode([...opening, ...fan, ...closing], header, { p2sAuxiliaryFan: true })).partial, false);
  assert.equal((await api.indexGcode([...opening, ...fan, ...closing], header)).partial, true);
  assert.equal((await api.indexGcode([...opening, ...fan.slice(0, 3), "G5 X20 Y20", ...closing],
    header, { p2sAuxiliaryFan: true })).partial, true);
  assert.equal((await api.indexGcode([...opening, ...closing.slice(1)], header)).partial, true);
});

test("preview reconciles only an empty terminal statistics sentinel with an increasing G-code height", async () => {
  function stats(z) {
    return api.parseStatistics({ version: 1, generator: "OrcaSlicer 2.5.3",
      units: { time: "s", length: "mm", weight: "g" },
      summary: { layer_count: z.length, filaments: [{ length: 1 }] }, layers: z.map(z => ({ z })) });
  }
  assert.throws(() => stats([0.2, 0, 0.6]), /unsupported order/);
  assert.throws(() => stats([0.2, 0.15]), /unsupported order/);
  const header = stats([0.2, 0]);
  const lines = ["; OrcaSlicer 2.5.3", "G90", "G1 X10 Y10", "M83", "; CHANGE_LAYER",
    "G1 X15 Y10 E0.1", "; CHANGE_LAYER", "; Z_HEIGHT: 0.4", "G1 X16 Y10"];
  assert.deepEqual((await api.indexGcode(lines, header)).z, [0.2, 0.4]);
  await assert.rejects(api.indexGcode(lines.filter(line => !line.includes("Z_HEIGHT")), header), /final layer/);
  await assert.rejects(api.indexGcode(lines.map(line => line.replace("0.4", "0.1")), header), /final layer/);
  await assert.rejects(api.indexGcode([...lines, "G1 X17 Y10 E0.1"], header), /final layer/);
});

test("managed process responds to cancellation and deadline", async () => {
  const active = new AbortController();
  const processResult = api.runOrcaProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"],
    process.cwd(), active.signal, 3000);
  active.abort();
  await assert.rejects(processResult, /cancelled/);
  await assert.rejects(api.runOrcaProcess(process.execPath, ["-e", "setInterval(() => {}, 1000)"],
    process.cwd(), new AbortController().signal, 35), /timed out/);
});

test("Bambu handoff validates the chosen slot and never opens a cancelled or changed job", async () => {
  const directory = await mkdtemp(join(process.cwd(), ".qa-handoff-"));
  try {
    const slice = { summary: { printer: "p1s", material: "pla", connectedPackage: true, layers: 40, materials: [{ tool: 0 }] } };
    let current = slice;
    const embedded = new TextEncoder().encode("reviewed G-code");
    const payload = zipSync({ "Metadata/plate_1.gcode": embedded });
    assert.deepEqual(api.unpackConnectedPlate(payload), embedded);
    assert.throws(() => api.unpackConnectedPlate(zipSync({ "Metadata/plate_2.gcode": embedded })), /unsupported/);
    const request = { sliceId: randomUUID(), route: { source: "ams", tray: 3, polymer: "pla" } };
    const fake = { requireExportable: () => current, reviewedBambuPackage: async () => payload };
    const neverOpen = async () => assert.fail("Handoff was not approved");
    const callbacks = { directory, confirm: async () => false, open: neverOpen };
    assert.deepEqual(await api.handoffBambuJob(fake, request, callbacks), { state: "cancelled" });
    assert.deepEqual(await readdir(directory), []);
    await assert.rejects(api.handoffBambuJob(fake, { ...request, route: { ...request.route, polymer: "petg" } },
      callbacks), /match/);
    await assert.rejects(api.handoffBambuJob(fake, { ...request, route: { ...request.route, tray: 5 } },
      callbacks), /slot/);
    await assert.rejects(api.handoffBambuJob(fake, request, { ...callbacks, confirm: async () => {
      current = { ...slice };
      return true;
    } }), /changed/);
    assert.deepEqual(await readdir(directory), []);
    current = slice;
    await assert.rejects(api.handoffBambuJob(fake, request, { ...callbacks, confirm: async () => true,
      open: async () => { throw new Error("no handler"); } }), /could not open/);
    assert.deepEqual(await readdir(directory), []);
    const result = await api.handoffBambuJob(fake, request, {
      ...callbacks, confirm: async (route, layers) => {
        assert.deepEqual(route, request.route);
        assert.equal(layers, 40);
        return true;
      },
      open: async link => {
        const url = new URL(link);
        const file = url.searchParams.get("path");
        assert.equal(url.protocol, "bambu-connect:");
        assert.equal(url.hostname, "import-file");
        assert.equal(url.searchParams.get("version"), "1.0.0");
        assert.equal(url.searchParams.has("tray"), false);
        assert.deepEqual(new Uint8Array(await readFile(file)), payload);
      },
    });
    assert.deepEqual(result, { state: "handed-off", route: request.route });
    const encoded = api.bambuImportUrl(resolve("a b+é.gcode.3mf"), "job & test");
    assert.equal(new URL(encoded).searchParams.get("path"), resolve("a b+é.gcode.3mf"));
    assert.equal(new URL(encoded).searchParams.get("name"), "job & test");
    assert.match(encoded, /%20/);
    current = { summary: { ...slice.summary, printer: "mk3s" } };
    await assert.rejects(api.handoffBambuJob(fake, request, callbacks), /single-filament P1S/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("P1S partial telemetry separates selected feed from four occupied slots", () => {
  const ams = new api.BambuTelemetry();
  ams.update({ gcode_state: "FINISH", ams: { tray_exist_bits: "F", tray_now: "255", ams: [
    { id: "0", tray: [{ id: "1", tray_type: "PLA", tray_color: "FFFFFFFF" }] },
  ] } });
  assert.equal(ams.snapshot().active, "unloaded");
  assert.ok(ams.snapshot().slots.every(slot => slot.occupied));
  assert.equal(ams.snapshot().slots[1].material, "PLA");
  ams.update({ gcode_state: "RUNNING", layer_num: 1, ams: { tray_now: "3" } });
  assert.equal(ams.snapshot().active, 4);
  assert.equal(ams.snapshot().slots[1].material, "PLA");
  ams.update({ ams: { tray_exist_bits: "D", tray_now: "254" } });
  assert.equal(ams.snapshot().active, "external");
  assert.equal(ams.snapshot().slots[1].occupied, false);
  assert.equal(ams.snapshot().slots[1].material, "");
  ams.update({ ams: { tray_exist_bits: "F", tray_now: "4" } });
  assert.equal(ams.snapshot().active, null);
  assert.equal(ams.snapshot().slots[1].material, "");
});

test("connected model selection keeps storage routes and feeder limits distinct", () => {
  for (const [model, device] of Object.entries(api.localBambuModels)) {
    if (device.serialPrefix) assert.equal(api.bambuModelFromSerial(device.serialPrefix + "012345678901"), model);
    else {
      const identity = api.identifyLanPrinter({ module: [{ name: "ota", product_name: api.printers[model].label,
        project_name: device.modelId, sw_ver: "01.03.00.00" }, { name: "n3f/0", sw_ver: "03.00.21.29" }] });
      assert.deepEqual(identity, { model, firmware: "01.03.00.00", feederFirmware: "03.00.21.29" });
    }
    const route = api.bambuStorage(model, "Studio-job.gcode.3mf");
    if (model === "a2l" || !device.serialPrefix) assert.deepEqual(route, {
      path: "/Studio-job.gcode.3mf", url: "ftp://Studio-job.gcode.3mf",
    });
    else if (model.startsWith("a1")) assert.deepEqual(route, {
      path: "/model/Studio-job.gcode.3mf", url: "ftp:///model/Studio-job.gcode.3mf",
    });
    else assert.deepEqual(route, { path: "/Studio-job.gcode.3mf", url: "file:///sdcard/Studio-job.gcode.3mf" });
  }
  assert.equal(api.bambuModelFromSerial("999012345678901"), undefined);
  const telemetry = new api.BambuTelemetry("a1mini");
  telemetry.update({ ams: { tray_now: "254", tray_exist_bits: "FF", ams: [{ id: "0" }, { id: "1" }] } });
  assert.equal(telemetry.snapshot().model, "a1mini");
  assert.equal(telemetry.snapshot().active, "external");
  assert.equal(telemetry.snapshot().extraFeeders, true);
});

test("A2L AMS Lite telemetry preserves the hardware unit in print mappings", () => {
  const telemetry = new api.BambuTelemetry("a2l");
  telemetry.update({ ams: { tray_exist_bits: "0B000000", tray_now: "1", ams: [
    { id: "16", tray: [{ id: "1", tray_type: "PLA", tray_color: "FFFFFFFF" }] },
  ] } });
  const lite = telemetry.snapshot();
  assert.equal(lite.feederUnit, 16);
  assert.equal(lite.extraFeeders, false);
  assert.equal(lite.active, 2);
  assert.deepEqual(lite.slots.map(slot => slot.occupied), [true, true, false, true]);
  assert.equal(lite.slots[1].color, "#FFFFFF");
  telemetry.update({ ams: { tray_now: "3" } });
  assert.equal(telemetry.snapshot().active, 4);
  assert.deepEqual(api.bambuFeedMapping("a2l", [2, 4], lite.feederUnit), {
    ams_mapping: [1, 3], ams_mapping2: [{ ams_id: 16, slot_id: 1 }, { ams_id: 16, slot_id: 3 }],
  });
  assert.deepEqual(api.bambuFeedMapping("p1s", [2, 4], 0), { ams_mapping: [1, 3] });
  assert.deepEqual(api.bambuFeedMapping("a2l", ["external"], null), {
    ams_mapping: [-1], ams_mapping2: [{ ams_id: 255, slot_id: 0 }],
  });
  telemetry.update({ ams: { tray_exist_bits: "0B000003", ams: [{ id: "0" }, { id: "16" }] } });
  assert.equal(telemetry.snapshot().extraFeeders, true);
  assert.equal(telemetry.snapshot().feederUnit, null);
  telemetry.update({ ams: { tray_exist_bits: "03", ams: [{ id: "0" }] } });
  assert.equal(telemetry.snapshot().feederUnit, 0);
  assert.equal(telemetry.snapshot().extraFeeders, false);
  assert.deepEqual(telemetry.snapshot().slots.map(slot => slot.occupied), [true, true, false, false]);
  assert.equal(telemetry.snapshot().slots[1].color, "");
});


const modernPrinters = ["p2s", "x2d", "h2d", "h2dpro", "h2s", "h2c"];

function modernReport(tool, patch = {}) {
  return {
    command: "push_status", gcode_state: "IDLE", layer_num: 0,
    device: { nozzle: { info: [{ id: 0, diameter: 0.4 }, { id: 1, diameter: 0.4 }] },
      extruder: { state: tool << 8, info: [{ id: tool, snow: 1 }] } },
    ams: { ams_exist_bits: "1", tray_exist_bits: "2", tray_now: "1",
      ams: [{ id: "0", info: tool ? "2103" : "2003", tray: [{ id: "1", tray_type: "PLA" }] }] },
    ...patch,
  };
}

test("modern printer identity and primary route fail closed for ambiguous or wrong telemetry", () => {
  assert.equal(api.bambuModelFromSerial("094012345678901"), undefined);
  assert.equal(api.identifyLanPrinter({ module: [{ name: "ota", project_name: "O1D", product_name: "Bambu Lab H2S" }] }), undefined);
  assert.equal(api.identifyLanPrinter({ module: [{ name: "ota", product_name: "Unknown" }] }), undefined);
  for (const model of modernPrinters) {
    const tool = ["p2s", "h2s"].includes(model) ? 0 : 1;
    const telemetry = new api.BambuTelemetry(model);
    const report = modernReport(tool);
    telemetry.update(report);
    assert.equal(telemetry.snapshot().primaryRoute.ready, true, model);
    assert.equal(telemetry.snapshot().primaryRoute.nozzle, tool, model);
    assert.equal(telemetry.snapshot().active, 2, model);
    telemetry.update({ device: { extruder: { state: (1 - tool) << 8, info: [{ id: 1 - tool, snow: 1 }] } } });
    assert.equal(telemetry.snapshot().active, null, model);
    telemetry.update(modernReport(tool, { ams: { ...report.ams, tray_exist_bits: "10000000000000002" } }));
    assert.equal(telemetry.snapshot().primaryRoute.ready, false, model);
    assert.equal(telemetry.snapshot().extraFeeders, true, model);
    telemetry.update(modernReport(tool, { ams: { ...report.ams, ams: [{ id: "0", info: tool ? "2003" : "2103" }] } }));
    assert.equal(telemetry.snapshot().primaryRoute.ready, false, model);
  }
});

test("modern AMS dispatch uses a confirmed route and rejects changes before publishing", async () => {
  for (const model of modernPrinters) {
    const tool = ["p2s", "h2s"].includes(model) ? 0 : 1;
    const setup = () => {
      const local = new api.BambuLocal();
      const mqtt = new EventEmitter();
      mqtt.connected = true;
      const sent = [];
      mqtt.publishAsync = async (_topic, message, options) => {
        sent.push(JSON.parse(message).print);
        assert.equal(options.qos, 0);
        const last = sent.at(-1);
        mqtt.emit("message", "device/STUDIOFAKESERIAL/report", Buffer.from(JSON.stringify({
          print: { result: "SUCCESS", command: "project_file", sequence_id: last.sequence_id },
        })));
      };
      local.target = { model, serial: "STUDIOFAKESERIAL" };
      local.mqtt = mqtt;
      const telemetry = new api.BambuTelemetry(model);
      telemetry.update(modernReport(tool));
      local.telemetry = telemetry;
      local.refresh = async strict => { assert.equal(strict, true); return telemetry.snapshot(); };
      const bytes = new Uint8Array([4, 2]);
      const slice = { summary: { printer: model, connectedPackage: true, materials: [{ tool: 0 }], material: "pla" } };
      const uploads = [];
      local.upload = async (_target, path, payload) => { uploads.push(path); assert.deepEqual(payload, bytes); };
      const slicer = { requireExportable: () => slice, reviewedBambuPackage: async () => bytes };
      return { local, uploads, sent, slicer, telemetry };
    };
    const declined = setup();
    assert.equal(await declined.local.start(declined.slicer, "sample", [2], async () => false), false, model);
    assert.deepEqual(declined.uploads, [], model);
    assert.deepEqual(declined.sent, [], model);
    await assert.rejects(declined.local.start(declined.slicer, "sample", ["external"], async () => true), /one slot/);
    const changed = setup();
    const upload = changed.local.upload;
    changed.local.upload = async (...args) => {
      await upload(...args);
      const report = modernReport(tool);
      report.ams.ams[0].info = tool ? "2003" : "2103";
      changed.telemetry.update(report);
    };
    await assert.rejects(changed.local.start(changed.slicer, "sample", [2], async () => true), /Verify one AMS 2 Pro/);
    assert.deepEqual(changed.sent, [], model);
    const accepted = setup();
    assert.equal(await accepted.local.start(accepted.slicer, "sample", [2], async status => status.primaryRoute.nozzle === tool), true, model);
    assert.equal(accepted.sent.length, 1, model);
    const command = accepted.sent[0];
    assert.equal(command.use_ams, true, model);
    assert.equal(command.vibration_cali, model !== "p2s", model);
    assert.equal(command.url, "ftp://" + command.file, model);
    assert.equal(accepted.uploads[0], "/" + command.file, model);
    assert.equal(command.nozzle_mapping, undefined);
    assert.deepEqual(command.ams_mapping, [1], model);
    assert.deepEqual(command.ams_mapping2, [{ ams_id: 0, slot_id: 1 }], model);
    const active = modernReport(tool, { gcode_state: "RUNNING", subtask_name: command.subtask_name, layer_num: 1 });
    accepted.local.accept(active);
    assert.equal(accepted.local.read().progress.state, "matched", model);
    active.device.extruder.state = (1 - tool) << 8;
    accepted.local.accept(active);
    assert.equal(accepted.local.read().progress.state, "mismatch", model);
    // The next job waits until the printer itself reports that this one ended.
    const next = () => accepted.local.start(accepted.slicer, "sample", [2], async () => true);
    await assert.rejects(next(), /not been reported as finished/, model);
    accepted.local.accept(modernReport(tool, { gcode_state: "FINISH", subtask_name: "Someone-else" }));
    await assert.rejects(next(), /not been reported as finished/, model);
    accepted.local.accept(modernReport(tool, { gcode_state: "FINISH", subtask_name: command.subtask_name }));
    assert.equal(accepted.local.read().progress.ended, "finished", model);
    assert.equal(await next(), true, model);
    assert.equal(accepted.sent.length, 2, model);
    // An old FINISH that arrives before the new job starts does not free the printer.
    accepted.local.accept(modernReport(tool, { gcode_state: "FINISH", subtask_name: accepted.sent[1].subtask_name }));
    await assert.rejects(next(), /not been reported as finished/, model);
  }
});

test("new camera relay rewrites only the RTSP request authority across TCP chunks", async () => {
  const route = api.cameraRequestStream("127.0.0.1:41000", "192.168.0.10:322");
  const source = Readable.from([Buffer.from("DESCRIBE rtsp://127.0.0.1:4"), Buffer.from("1000/live RTSP/1.0\r\n"),
    Buffer.from("CSeq: 7\r\nAuthorization: Digest uri=rtsp://127.0.0.1:41000/live\r\n\r\n"), Buffer.from([36, 1, 0, 1, 44])]);
  const bytes = [];
  for await (const chunk of source.pipe(route)) bytes.push(chunk);
  const combined = Buffer.concat(bytes);
  assert.match(combined.toString("latin1"), /^DESCRIBE rtsp:\/\/192\.168\.0\.10:322\/live RTSP\/1\.0/);
  assert.match(combined.toString("latin1"), /Authorization: Digest uri=rtsp:\/\/127\.0\.0\.1:41000\/live/);
  assert.deepEqual(combined.subarray(-5), Buffer.from([36, 1, 0, 1, 44]));
});

test("local dispatch rejects the wrong printer and stops at a declined start without reading the package", async () => {
  const local = new api.BambuLocal();
  local.mqtt = { connected: true };
  local.target = { model: "p1s" };
  local.refresh = async () => ({ state: "IDLE", extraFeeders: false, slots: [
    { tray: 1, occupied: true, material: "PLA" },
  ] });
  const summary = { printer: "a1", connectedPackage: true, materials: [{ tool: 0 }], material: "pla" };
  const fakeSlicer = {
    requireExportable: () => ({ summary }),
    reviewedBambuPackage: () => assert.fail("read package after printer mismatch or cancel"),
  };
  await assert.rejects(local.start(fakeSlicer, "slice", [1], () => assert.fail("confirmed wrong printer")), /P1S/);
  summary.printer = "p1s";
  let confirmations = 0;
  assert.equal(await local.start(fakeSlicer, "slice", [1], async () => { confirmations++; return false; }), false);
  assert.equal(confirmations, 1);
});

test("Orca filament imports resolve local inheritance and exclude executable or machine settings", async () => {
  const work = await mkdtemp(join(process.cwd(), ".qa-filaments-"));
  try {
    const library = new api.FilamentLibrary(join(work, "library"));
    const base = { type: "filament", name: "Base PLA", filament_type: ["PLA"], nozzle_temperature: ["210"] };
    const records = [base, ...["ELEGOO", "Anycubic", "eSUN"].map((brand, index) => ({
      type: "filament", name: `${brand} Standard PLA`, inherits: "Base PLA", filament_vendor: [brand],
      filament_max_volumetric_speed: [String(12 + index)], filament_start_gcode: ["M104 S300"],
      machine_start_gcode: "M112", filament_diameter: ["1.75"],
    }))];
    const archive = join(work, "profiles.orca_filaments");
    await writeFile(archive, zipSync(Object.fromEntries(records.map((item, index) =>
      [`profiles/${index}.json`, strToU8(JSON.stringify(item))]))));
    const result = await library.import([archive]);
    assert.equal(result.profiles.length, 3);
    const entry = await library.read(result.profiles[1].id);
    assert.deepEqual(entry.tuning, { nozzle_temperature: ["210"], filament_max_volumetric_speed: ["13"] });
    assert.equal((await library.list()).length, 3);
  } finally { await rm(work, { recursive: true, force: true }); }
});

const orca = process.env.STUDIO_ORCA_TEST;
test("OrcaSlicer 2.5.3 slices its catalog profiles and both materials, previews and exports Bambu G-code",
  { skip: !orca }, async () => {
  const work = await mkdtemp(join(process.cwd(), ".qa-slice-"));
  try {
    const library = new api.FilamentLibrary(join(work, "filaments"));
    const service = new api.Slicer({ display: process.cwd(), workspace: work, filamentLibrary: library,
      preferences: join(work, "settings.json"), worker: resolve("dist/slice-worker.cjs") });
    const status = await service.chooseBinary(orca);
    assert.equal(status.ready, true, status.message);
    const parts = [boxAt(40,70,4), boxAt(160,110,4)];
    let lastId;
    for (const printer of Object.keys(api.printers)) {
      if (api.isBambuOfflineModel(printer) || api.isPrusaModel(printer) || printer === "custom") continue;
      const preset = api.printers[printer];
      const newOffline = "singleMaterialPrimary" in preset;
      const secondCenter = newOffline ? [preset.bounds[0] - 16, preset.bounds[1] - 28] :
        printer === "a2l" ? [302, 291] : [160, 110];
      const printerParts = [parts[0], boxAt(...secondCenter, 4)];
      for (const material of ["pla", "petg"]) {
        const settings = { ...configured(printer), material, ...(material === "petg"
          ? { detail: "ultra-fine", strength: "extra-strength", finish: "extra-smooth", supports: "only-where-needed" }
          : { finish: "smooth", supports: "automatic" }) };
        const id = randomUUID();
        const summary = await service.start({ id, settings, parts: printerParts });
        assert.equal(summary.partial, false, JSON.stringify(summary.findings.filter(x => x.effect === "partial-toolpath")));
        assert.equal(summary.printerPreset, api.printers[printer].name);
        assert.equal(summary.materialPreset, api.printers[printer].materials[material]);
        assert.ok(summary.seconds > 0 && summary.grams > 0 && summary.layers >= 39);
        if (newOffline) {
          assert.deepEqual(summary.materials.map(({ tool }) => tool), [0]);
          const effective = JSON.parse(await readFile(join(service.requireExportable(id).root, "effective.json"), "utf8"));
          assert.deepEqual(effective.filament_map, ["1"]);
          assert.deepEqual(effective.nozzle_diameter, "machineBounds" in preset ? ["0.4", "0.4"] : ["0.4"]);
          assert.equal(effective.curr_bed_type, "Textured PEI Plate");
          console.log(printer + " / " + material + ": primary filament, " + preset.bounds.join(" × ") +
            " mm envelope, Textured PEI " + effective.textured_plate_temp_initial_layer[0] + "°C on first layer");
        }
        const layer = service.layer(id, 0);
        assert.ok(layer.segments.length > 20);
        assert.equal(layer.tools.length, layer.segments.length / 5);
        assert.ok(service.layer(id, 1, true).context.segments.length > 20);
        assert.ok(summary.findings.some(finding => finding.effect === "outside-toolpath"));
        assert.throws(() => service.layer(id, summary.layers), /no longer available/);
        const offset = api.printers[printer].offset;
        const positions = [];
        for (let i = 0; i < layer.segments.length; i += 5) {
          if (layer.segments[i + 4] === 0) positions.push([layer.segments[i + 2] + offset[0], layer.segments[i + 3] + offset[1]]);
        }
        assert.ok(positions.some(([x,y]) => Math.abs(x - 40) < 6 && Math.abs(y - 70) < 5), printer + " first placement");
        assert.ok(positions.some(([x,y]) => Math.abs(x - secondCenter[0]) < 6 && Math.abs(y - secondCenter[1]) < 5), printer + " second placement");
        if (lastId) await assert.rejects(service.export(lastId, join(work, "stale.gcode")), /updated preview/);
        const file = join(work, `${printer}-${material}.gcode`);
        await service.export(id, file);
        const exported = await readFile(file);
        const [stage] = (await readdir(work)).filter(name => name.startsWith("job-"));
        assert.deepEqual(exported, await readFile(join(work, stage, "sliced", "plate_1.gcode")));
        const content = exported.toString("utf8");
        assert.match(content, /generated by OrcaSlicer 2\.5\.3/);
        assert.ok(content.includes(api.printers[printer].name));
        if (api.isCrossBrandPrinter(printer)) {
          const effective = JSON.parse(await readFile(join(work, stage, "effective.json"), "utf8"));
          const stock = await api.readPreset(resolve("orca-presets-2.5.3"), `${printer}-${material}`);
          const first = value => Number(Array.isArray(value) ? value[0] : value);
          const plate = preset.bed === "High Temp Plate" ? "hot_plate_temp_initial_layer" : "textured_plate_temp_initial_layer";
          assert.equal(effective.gcode_flavor, preset.firmware);
          assert.equal(first(effective.nozzle_temperature_initial_layer), first(stock.nozzle_temperature_initial_layer));
          assert.equal(first(effective[plate]), first(stock[plate]));
          assert.ok(content.includes(printer === "kobra3" ? "G9111 bedTemp=" :
            printer === "voron24" ? "PRINT_START EXTRUDER=" : "G28"));
          console.log(JSON.stringify({ printer, firmware: preset.firmware, material, preset: summary.materialPreset,
            nozzleC: first(effective.nozzle_temperature_initial_layer), bedC: first(effective[plate]),
            layers: summary.layers, seconds: summary.seconds, grams: summary.grams, sha256: api.digest(exported) }));
        }
        assert.equal(summary.connectedPackage, false);
        lastId = id;
        console.log(`${printer} / ${material}: ${summary.layers} layers, ${content.length} G-code characters`);
      }
    }
    const studioBox = boxAt(110, 110, 13, project(), [34, 34, 26]);
    for (const printer of Object.keys(api.printers).filter(api.isCrossBrandPrinter)) {
      const id = randomUUID();
      const summary = await service.start({ id, settings: configured(printer), parts: [studioBox] });
      assert.equal(summary.partial, false, `${printer} default box: ${JSON.stringify(summary.findings.filter(x => x.effect === "partial-toolpath").slice(0, 4))}`);
      assert.equal(summary.layers, 130);
      assert.ok(service.requireExportable(id));
      console.log(`${printer} / PLA: default 34 × 34 × 26 Studio box preview and export validated`);
    }
    for (const printer of ["a2l", "x1", "x1e", "p2s", "x2d", "h2d", "h2dpro", "h2s", "h2c"]) {
      const preset = api.printers[printer];
      if ("singleMaterialPrimary" in preset) {
        await assert.rejects(service.start({ id: randomUUID(), settings: configured(printer), parts,
          packageForBambu: true, objectColors: [0, 1] }), /one material/);
        for (const material of ["pla", "petg"]) {
          const job = await service.start({ id: randomUUID(), settings: { ...configured(printer), material },
            parts: [parts[0], boxAt(preset.bounds[0] - 16, preset.bounds[1] - 28, 4)], packageForBambu: true });
          assert.equal(job.partial, false, JSON.stringify(job.findings.filter(entry => entry.effect === "partial-toolpath")));
          assert.equal(job.connectedPackage, true);
          assert.deepEqual(job.materials.map(entry => entry.tool), [0]);
          const result = service.requireExportable(job.id);
          const archive = await service.reviewedBambuPackage(result);
          assert.deepEqual(api.unpackConnectedPlate(archive), new Uint8Array(await service.reviewedBytes(result)));
          const xml = strFromU8(unzipSync(archive)["Metadata/slice_info.config"]);
          assert.ok(xml.includes('key="printer_model_id" value="' + api.localBambuModels[printer].modelId + '"'));
          assert.ok(service.layer(job.id, 0).segments.length > 20);
          console.log(printer + " / " + material + ": verified connected package and reviewed first layer");
        }
        assert.throws(() => api.encodePrintPlate([boxAt(preset.bounds[0] - 4, 60, 4)], preset.bounds), /outside/);
        assert.throws(() => api.encodePrintPlate([boxAt(40, 60, preset.bounds[2] - 3)], preset.bounds), /outside/);
      }
      const projectWithPrinter = { ...project(), printSetup: configured(printer) };
      assert.equal(api.decodeProject(api.encodeProject(projectWithPrinter, "0.5.2")).printSetup.printer, printer);
    }
    for (const material of ["pla", "petg"]) {
      const id = randomUUID();
      const settings = { ...configured(), material };
      const job = await service.start({ id, settings, parts, packageForBambu: true });
      assert.equal(job.partial, false);
      assert.equal(job.connectedPackage, true);
      assert.equal(job.material, material);
      const layer = service.layer(id, 0);
      const outerX = [];
      for (let index = 0; index < layer.segments.length; index += 5) {
        if (layer.segments[index + 4] === 0) outerX.push(layer.segments[index + 2]);
      }
      assert.ok(outerX.some(x => Math.abs(x - 40) < 6));
      assert.ok(outerX.some(x => Math.abs(x - 160) < 6));
      const reviewed = await service.reviewedBytes(service.requireExportable(id));
      const request = { sliceId: id, route: { source: "ams", tray: 4, polymer: material } };
      const result = await api.handoffBambuJob(service, request, { directory: join(work, "handoff"),
        confirm: async () => true, open: async uri => {
          const file = new URL(uri).searchParams.get("path");
          const archive = await readFile(file);
          assert.deepEqual(api.unpackConnectedPlate(archive), new Uint8Array(reviewed));
          const sliceInfo = strFromU8(unzipSync(archive)["Metadata/slice_info.config"]);
          assert.match(sliceInfo, /key="printer_model_id" value="C12"/);
          assert.match(sliceInfo, new RegExp(`<filament [^>]+type="${material.toUpperCase()}"`));
        } });
      assert.deepEqual(result, { state: "handed-off", route: request.route });
      console.log(`p1s / ${material}: connected archive verified with ${job.layers} reviewed layers`);
    }
    for (const model of ["p1p", "a1", "a1mini", "x1c", "a2l", "x1", "x1e"]) {
      const fourParts = [40, 64, 94, 120].map(x => boxAt(x, 80, 4));
      const connected = await service.start({ id: randomUUID(), settings: configured(model), parts: fourParts,
        packageForBambu: true, objectColors: [0, 1, 2, 3] });
      const result = service.requireExportable(connected.id);
      assert.deepEqual(connected.materials.map(material => material.tool), [0, 1, 2, 3], model);
      const archive = await service.reviewedBambuPackage(result);
      const xml = strFromU8(unzipSync(archive)["Metadata/slice_info.config"]);
      assert.ok(xml.includes(`key="printer_model_id" value="${api.localBambuModels[model].modelId}"`), model);
      assert.deepEqual(api.unpackConnectedPlate(archive), new Uint8Array(await service.reviewedBytes(result)));
    }
    const multiId = randomUUID();
    const multi = await service.start({ id: multiId, settings: configured(),
      parts: [boxAt(116, 125, 4), boxAt(134, 125, 4)], packageForBambu: true, objectColors: [0, 1] });
    assert.equal(multi.partial, false);
    assert.deepEqual(multi.materials, [
      { tool: 0, color: "#FFFFFF" }, { tool: 1, color: "#161616" },
    ]);
    const firstLayer = service.layer(multiId, 0);
    for (const [tool, center] of [[0, 116], [1, 134]]) {
      assert.ok(firstLayer.tools.some((value, i) => {
        const [x, y, , , feature] = firstLayer.segments.subarray(i * 5, i * 5 + 5);
        return value === tool && feature === 0 && Math.abs(x - center) < 6 && Math.abs(y + 2 - 125) < 6;
      }), `expected tool ${tool} on its first-layer model walls`);
    }
    const multiSlice = service.requireExportable(multiId);
    assert.deepEqual(api.unpackConnectedPlate(await service.reviewedBambuPackage(multiSlice)),
      new Uint8Array(await service.reviewedBytes(multiSlice)));
    const brands = ["ELEGOO", "Anycubic", "eSUN"];
    const profileFiles = await Promise.all(brands.map(async (brand, index) => {
      const path = join(work, `${brand}.json`);
      await writeFile(path, JSON.stringify({
        type: "filament", name: `${brand} Standard PLA`, filament_vendor: [brand], filament_type: ["PLA"],
        nozzle_temperature: [String(210 + index)], filament_max_volumetric_speed: ["12"],
      }));
      return path;
    }));
    const { profiles } = await library.import(profileFiles);
    const four = await service.start({ id: randomUUID(), settings: configured(), packageForBambu: true,
      parts: [boxAt(86, 125, 4), boxAt(104, 125, 4), boxAt(122, 125, 4), boxAt(140, 125, 4)],
      objectColors: [0, 1, 2, 3], filamentProfileIds: [null, ...profiles.map(profile => profile.id)] });
    assert.deepEqual(four.materials.map(material => material.tool), [0, 1, 2, 3]);
    assert.deepEqual(four.filamentNames?.slice(1), profiles.map(profile => profile.name));
    const fourSlice = service.requireExportable(four.id);
    const effectiveFour = JSON.parse(await readFile(join(fourSlice.root, "effective.json"), "utf8"));
    assert.deepEqual(effectiveFour.nozzle_temperature, ["220", "220", "210", "210", "211", "211", "212", "212"]);
    assert.deepEqual(api.unpackConnectedPlate(await service.reviewedBambuPackage(fourSlice)),
      new Uint8Array(await service.reviewedBytes(fourSlice)));
    const outline = new Shape();
    [[-4, 0], [4, 0], [4, 12], [14, 12], [14, 16], [-14, 16], [-14, 12], [-4, 12]].forEach(
      ([x, y], index) => index ? outline.lineTo(x, y) : outline.moveTo(x, y));
    outline.closePath();
    const wing = new ExtrudeGeometry(outline, { depth: 12, bevelEnabled: false });
    wing.rotateX(Math.PI / 2);
    const wingPath = "support-fixture.stl";
    const wingNode = { ...api.createPrimitive("box", project(), randomUUID()),
      source: { kind: "mesh", assetPath: wingPath, dimensionsMm: [28, 12, 16] } };
    wingNode.transform.translationMm = [120, 120, 0];
    const wingBytes = api.exportStl([wingNode], { [wingPath]: { positions: new Float32Array(wing.getAttribute("position").array),
      dimensionsMm: [28, 12, 16] } });
    wing.dispose();
    for (const supports of ["automatic", "off"]) {
      const item = await service.start({ id: randomUUID(), settings: { ...configured(), supports }, parts: [wingBytes] });
      assert.equal(item.partial, false);
      const supportSegments = Array.from({ length: item.layers }, (_, index) => service.layer(item.id, index))
        .some(layer => layer.segments.some((value, index) => index % 5 === 4 && (value === 5 || value === 6)));
      assert.equal(supportSegments, supports === "automatic");
    }
    await service.close();
    const pending = service.start({ id: randomUUID(), settings: configured(), parts });
    const closing = service.close();
    assert.deepEqual(await pending, { cancelled: true });
    await closing;
  } finally { await rm(work, { recursive: true, force: true }); }
});

test("preset check rejects a modified machine snapshot", async () => {
  const work = await mkdtemp(join(process.cwd(), ".qa-presets-"));
  try {
    await writeFile(join(work, "p1s-machine.json"), "{}");
    await assert.rejects(api.readPreset(work, "p1s-machine"), /verified 2.5.3/);
  } finally { await rm(work, { recursive: true, force: true }); }
});

const bambuStudio = process.env.STUDIO_BAMBU_TEST;
test("Bambu Studio 2.9.2 slices P3C and H3C offline and verifies both configured PrintTool routes",
  { skip: !bambuStudio }, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-bambu-offline-"));
  const service = new api.Slicer({ display: process.cwd(), workspace: work,
    preferences: join(work, "settings.json"), worker: resolve("dist/slice-worker.cjs") });
  try {
    const status = await service.chooseBinary(bambuStudio, "p3c");
    assert.equal(status.ready, true, status.message);
    for (const printer of ["p3c", "h3c"]) {
      const settings = configured(printer);
      const parts = [boxAt(135, 145, 4), boxAt(165, 145, 4)];
      await assert.rejects(service.start({ id: randomUUID(), settings, parts, packageForBambu: true }), /connected package/);
      await assert.rejects(service.start({ id: randomUUID(), settings: { ...settings, material: "petg" },
        parts, objectColors: [0, 1] }), /PLA filament/);
      for (const [material, objects, colors] of [
        ["pla", [parts[0]]], ["petg", [parts[0]]],
        ["pla", parts, [0, 1]], ["pla", parts, [1, 0]],
      ]) {
        const id = randomUUID();
        const summary = await service.start({ id, settings: { ...settings, material,
          overrides: material === "petg" ? { layer_height: 0.18, wall_loops: 4 } : {} },
          parts: objects, ...(colors ? { objectColors: colors, channelPalette: [0, 1] } : {}) });
        assert.equal(summary.partial, false, JSON.stringify(summary.findings.filter(x => x.effect === "partial-toolpath")));
        assert.equal(summary.connectedPackage, false);
        assert.equal(summary.version, "02.09.02.62");
        assert.equal(summary.printerPreset, api.printers[printer].name);
        assert.equal(summary.processPreset, api.printers[printer].process);
        assert.equal(summary.materialPreset, api.printers[printer].materials[material]);
        assert.ok(summary.seconds > 0 && summary.grams > 0 && summary.layers >= 39);
        assert.deepEqual(summary.nozzleRoutes, colors ? [0, 1] : [0]);
        assert.deepEqual(summary.filamentNames, colors ? [summary.materialPreset, api.printers[printer].secondaryPla] : [summary.materialPreset]);
        const layer = service.layer(id, 0);
        if (colors) {
          const modelTools = [new Set(), new Set()];
          for (const [index, tool] of layer.tools.entries()) {
            const [x0, y0, x1, y1, feature] = layer.segments.subarray(index * 5, index * 5 + 5);
            if (feature !== 0 || Math.abs(y0 - 145) > 5 || Math.abs(y1 - 145) > 5) continue;
            for (const [part, center] of [135, 165].entries()) {
              if (Math.abs(x0 - center) < 6 && Math.abs(x1 - center) < 6) modelTools[part].add(tool);
            }
          }
          assert.deepEqual(modelTools.map(set => [...set]), colors.map(tool => [tool]));
        }
        const path = join(work, `${printer}-${material}-${colors?.join("") ?? "single"}.gcode`);
        await service.export(id, path);
        const reviewed = await service.reviewedBytes(service.requireExportable(id));
        assert.deepEqual(Buffer.from(reviewed), await readFile(path));
        const gcode = Buffer.from(reviewed).toString();
        if (colors) {
          assert.match(gcode, /NOZZLE_CHANGE_START OF0 NF1 ON0 NN1/);
          assert.match(gcode, /NOZZLE_CHANGE_START OF1 NF0 ON1 NN0/);
        }
        console.log(JSON.stringify({ printer, material, firstLayer: colors, layers: summary.layers, seconds: summary.seconds,
          grams: summary.grams, nozzleRoutes: summary.nozzleRoutes, presets: summary.filamentNames, sha256: api.digest(reviewed) }));
      }
    }
  } finally {
    await service.close();
    await rm(work, { recursive: true, force: true });
  }
});

test("custom printer profiles reject undeclared commands, unsupported tools and impossible beds", () => {
  const profile = api.defaultCustomPrinter;
  for (const invalid of [
    { ...profile, machine_start_gcode: "G1 X10" },
    { ...profile, extruders: 2 },
    { ...profile, firmware: "unknown" },
    { ...profile, origin: "front-left", shape: "circle" },
    { ...profile, xySpeed: 400 },
  ]) assert.throws(() => api.validateCustomPrinter(invalid), /profile|limits|diameter/);
  const circle = { ...profile, shape: "circle", origin: "center" };
  const bed = api.customBed(circle);
  assert.throws(() => api.encodePrintPlate([boxAt(10, 10, 4)], bed.bounds, bed), /outside the round/);
  const archive = api.encodeProject({ ...project(), printSetup: { ...configured("custom"), customPrinter: circle } }, "0.5.9");
  assert.deepEqual(api.decodeProject(archive).printSetup.customPrinter, circle);
  assert.throws(() => api.checkCustomMaterial({ ...profile, bedMax: 60 }, "petg"), /75 °C bed/);
});

test("OrcaSlicer slices custom Marlin, Klipper and RepRapFirmware beds with PLA and PETG",
  { skip: !orca }, async () => {
    const work = await mkdtemp(join(tmpdir(), "studio-custom-profiles-"));
    const service = new api.Slicer({ display: process.cwd(), workspace: work,
      preferences: join(work, "settings.json"), worker: resolve("dist/slice-worker.cjs") });
    try {
      await service.chooseBinary(orca);
      const center = [98, 104];
      const parts = [boxAt(...center, 4), boxAt(145, 130, 4)];
      for (const [firmware, shape, origin] of [
        ["marlin2", "rectangle", "front-left"], ["klipper", "circle", "center"],
        ["reprapfirmware", "rectangle", "center"],
      ]) {
        const profile = { ...api.defaultCustomPrinter, name: `Test ${firmware}`, firmware, shape, origin,
          width: 220, depth: 220, xySpeed: 72, acceleration: 800 };
        for (const material of ["pla", "petg"]) {
          const id = randomUUID();
          const summary = await service.start({ id, settings: { ...configured("custom"), customPrinter: profile, material }, parts });
          assert.equal(summary.partial, false, JSON.stringify(summary.findings.filter(f => f.effect === "partial-toolpath")));
          assert.equal(summary.connectedPackage, false);
          assert.equal(summary.printerPreset, profile.name);
          assert.ok(summary.layers >= 39 && summary.seconds > 0 && summary.grams > 0);
          assert.deepEqual(summary.customPrinter, profile);
          assert.deepEqual(summary.materials.map(entry => entry.tool), [0]);
          const firstLayer = service.layer(id, 0);
          const centers = [center, [145, 130]];
          for (const [cx, cy] of centers) {
            assert.ok(firstLayer.tools.some((_, i) => firstLayer.segments[i*5+4] === 0 &&
              Math.abs(firstLayer.segments[i*5] - cx) < 6 && Math.abs(firstLayer.segments[i*5+1] - cy) < 5),
            `First-layer deposition at ${cx}, ${cy} is missing for ${firmware}`);
          }
          const path = join(work, "reviewed.gcode");
          await service.export(id, path);
          const bytes = await readFile(path);
          const gcode = bytes.toString();
          assert.deepEqual(bytes, Buffer.from(await service.reviewedBytes(service.requireExportable(id))));
          assert.match(gcode, new RegExp(`^; gcode_flavor = ${firmware}$`, "m"));
          assert.match(gcode, new RegExp(`^M109 S${material === "pla" ? 205 : 235}\\b`, "m"));
          assert.match(gcode, new RegExp(`^M190 S${material === "pla" ? 55 : 75}\\b`, "m"));
          console.log(JSON.stringify({ firmware, shape, origin, material, layers: summary.layers, seconds: summary.seconds,
            grams: summary.grams, placements: centers, sha256: api.digest(bytes) }));
        }
      }
    } finally {
      await service.close();
      await rm(work, { recursive: true, force: true });
    }
  });

function sliceFixture(points, depth, standing = true) {
  const outline = new Shape();
  for (const [index, [x, y]] of points.entries()) {
    if (index) outline.lineTo(x, y); else outline.moveTo(x, y);
  }
  outline.closePath();
  const geometry = new ExtrudeGeometry(outline, { depth, bevelEnabled: false });
  if (standing) geometry.rotateX(Math.PI / 2);
  const assetPath = "advanced-fixture.stl";
  const node = { ...api.createPrimitive("box", project(), randomUUID()),
    source: { kind: "mesh", assetPath, dimensionsMm: [40, 20, 20] } };
  node.transform.translationMm = [104, 107, 0];
  try {
    return api.exportStl([node], { [assetPath]: {
      positions: new Float32Array(geometry.getAttribute("position").array), dimensionsMm: [40, 20, 20],
    } });
  } finally { geometry.dispose(); }
}

function pathMeasure(layers, feature, accepts = () => true) {
  let length = 0;
  for (const layer of layers) {
    for (let i = 0; i < layer.segments.length; i += 5) {
      const [x0, y0, x1, y1, kind] = layer.segments.subarray(i, i + 5);
      if (kind === feature && accepts(layer.z, (x0 + x1) / 2, (y0 + y1) / 2)) length += Math.hypot(x1 - x0, y1 - y0);
    }
  }
  return length;
}

test("core and object controls survive the project archive and validate supported values", () => {
  const p = project(), box = api.createPrimitive("box", p, randomUUID());
  p.design.objects.push(box);
  const settings = { ...configured(), core: { walls: "arachne", infill: "gyroid", seam: "back", ironing: "top", bridgeSpeed: 20 },
    objectTuning: { [box.id]: { walls: 5, infill: 22, band: { from: 4, to: 7.5, infill: 40 } } } };
  const archive = api.encodeProject({ ...p, printSetup: settings }, "0.5.10");
  assert.deepEqual(api.decodeProject(archive).printSetup, settings);
  assert.equal(api.processOverrides(settings).wall_generator, "arachne");
  assert.throws(() => api.validatePrintSettings({ ...settings, core: { wall_generator: "arbitrary" } }), /supported slicing control/);
  assert.throws(() => api.validatePrintSettings({ ...settings, core: { bridgeSpeed: 100 } }), /supported slicing control/);
  assert.throws(() => api.validatePrintSettings({ ...settings, objectTuning: { [box.id]: { band: { from: 8, to: 4, infill: 30 } } } }), /height-range/);
  assert.throws(() => api.resolveSettings({ ...settings, printer: "p3c" }), /require OrcaSlicer/);
});

test("real P1S slices compare wall, infill, seam, support, bridge, ironing and object controls",
  { skip: !orca }, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-core-controls-"));
  const service = new api.Slicer({ display: process.cwd(), workspace: work, preferences: join(work, "prefs.json"),
    worker: resolve("dist/slice-worker.cjs") });
  async function slice(name, parts, settings, objectIds) {
    const id = randomUUID();
    const job = await service.start({ id, parts, settings: { ...configured(), supports: "off", ...settings }, objectIds });
    assert.equal(job.partial, false, `${name}: ${JSON.stringify(job.findings.filter(item => item.effect === "partial-toolpath").slice(0, 5))}`);
    const path = join(work, "review.gcode");
    await service.export(id, path);
    const file = await readFile(path);
    assert.deepEqual(file, Buffer.from(await service.reviewedBytes(service.requireExportable(id))));
    const gcode = file.toString("utf8");
    const layers = Array.from({ length: job.layers }, (_, index) => service.layer(id, index));
    // Re-index the exported bytes with the same layer elevations to verify what Review shows.
    const replay = await api.indexGcode(gcode.split(/\r?\n/), { z: layers.map(layer => layer.z) });
    assert.equal(replay.partial, false);
    for (const [index, layer] of layers.entries()) {
      assert.deepEqual(replay.layers[index].segments, layer.segments);
      assert.deepEqual(replay.layers[index].tools, layer.tools);
    }
    console.log(JSON.stringify({ job: name, layers: layers.length, sha256: api.digest(file) }));
    return { layers, gcode };
  }
  const feature = name => api.features.indexOf(name);
  function signature(layers, kind) {
    const data = layers.flatMap(layer => Array.from(layer.segments).filter((_, index) => layer.segments[index - index % 5 + 4] === kind));
    return api.digest(new Uint8Array(Float32Array.from(data).buffer));
  }
  try {
    assert.equal((await service.chooseBinary(orca)).ready, true);
    const outer = feature("Outer walls"), inner = feature("Inner walls"), infill = feature("Sparse infill");
    const thin = sliceFixture([[0, 0], [36, 0], [36, 2.2], [0, 0.29]], 5, false);
    const classic = await slice("wall-classic", [thin], { core: { walls: "classic" } });
    const arachne = await slice("wall-arachne", [thin], { core: { walls: "arachne" } });
    assert.match(classic.gcode, /^; wall_generator = classic$/m);
    assert.match(arachne.gcode, /^; wall_generator = arachne$/m);
    assert.notEqual(signature(classic.layers, outer), signature(arachne.layers, outer));

    const box = boxAt(104, 107, 6, project(), [25, 23, 12]);
    const grid = await slice("infill-grid", [box], { core: { infill: "grid" } });
    const gyroid = await slice("infill-gyroid", [box], { core: { infill: "gyroid" } });
    assert.match(grid.gcode, /^; sparse_infill_pattern = grid$/m);
    assert.match(gyroid.gcode, /^; sparse_infill_pattern = gyroid$/m);
    assert.ok(pathMeasure(grid.layers, infill) > 0 && pathMeasure(gyroid.layers, infill) > 0);
    assert.notEqual(signature(grid.layers, infill), signature(gyroid.layers, infill));

    const seamBack = await slice("seam-back", [box], { core: { seam: "back" } });
    const seamRandom = await slice("seam-random", [box], { core: { seam: "random" } });
    assert.match(seamBack.gcode, /^; seam_position = back$/m);
    assert.match(seamRandom.gcode, /^; seam_position = random$/m);
    assert.notEqual(signature(seamBack.layers, outer), signature(seamRandom.layers, outer));

    const bridge = sliceFixture([[-18, 0], [-14, 0], [-14, 10], [14, 10], [14, 0], [18, 0], [18, 14], [-18, 14]], 14);
    const slow = await slice("bridge-slow", [bridge], { core: { bridgeSpeed: 16, bridgeFlow: 80 } });
    const faster = await slice("bridge-faster", [bridge], { core: { bridgeSpeed: 26, bridgeFlow: 100 } });
    assert.ok(pathMeasure(slow.layers, feature("Bridges")) > 0 && pathMeasure(faster.layers, feature("Bridges")) > 0);
    assert.match(slow.gcode, /^; bridge_flow = 0.8$/m);
    assert.match(faster.gcode, /^; bridge_flow = 1$/m);
    for (const [candidate, value] of [[slow, 16], [faster, 26]]) {
      const paths = candidate.gcode.split("; EXECUTABLE_BLOCK_START")[1];
      const marked = [...paths.matchAll(/^; FEATURE: Bridge\r?\n([\s\S]*?)(?=^; FEATURE:|$(?![\s\S]))/gm)];
      assert.ok(marked.some(match => new RegExp(`\\bF${value * 60}\\b`).test(match[1])), `missing bridge feed ${value}`);
    }

    const wing = sliceFixture([[-4,0],[4,0],[4,12],[14,12],[14,16],[-14,16],[-14,12],[-4,12]], 12);
    const supports = [];
    for (const supportStyle of ["grid", "tree", "organic"]) {
      const job = await slice(`support-${supportStyle}`, [wing], { supports: "automatic", core: { supportStyle } });
      const support = feature("Supports");
      assert.ok(pathMeasure(job.layers, support) > 0);
      assert.match(job.gcode, new RegExp(`^; support_style = ${supportStyle === "tree" ? "tree_hybrid" : supportStyle}$`, "m"));
      supports.push(signature(job.layers, support));
    }
    assert.equal(new Set(supports).size, 3);

    const ironed = await slice("ironing-on", [box], { core: { ironing: "top" } });
    assert.match(ironed.gcode, /^; FEATURE: Ironing$/m);
    assert.equal(pathMeasure(grid.layers, feature("Ironing")), 0);
    assert.ok(pathMeasure(ironed.layers, feature("Ironing")) > 0);
    const slope = sliceFixture([[-12,0],[12,0],[12,5],[5,15],[-5,15],[-12,5]], 14);
    const fixed = await slice("layers-fixed", [slope], {});
    const variable = await slice("layers-adaptive", [slope], { core: { adaptive: "slopes" } });
    const steps = [...new Set(variable.layers.slice(1).map((layer, i) => Math.round((layer.z - variable.layers[i].z) * 100)))];
    assert.ok(steps.includes(20) && steps.some(value => value < 16 && value >= 8), JSON.stringify(steps));
    assert.ok(variable.layers.length > fixed.layers.length);
    const displayedSteps = [...new Set(variable.layers.slice(1).map(layer => Math.round(layer.thickness * 100)))];
    assert.deepEqual(displayedSteps, steps);
    assert.notEqual(signature(fixed.layers, outer), signature(variable.layers, outer));

    const [a, b] = [randomUUID(), randomUUID()];
    const pair = [boxAt(96, 110, 6, project(), [25, 25, 12]), boxAt(147, 110, 6, project(), [25, 25, 12])];
    const ordinary = await slice("objects-plate-defaults", pair, {}, [a, b]);
    const tuned = await slice("objects-and-height-band", pair, { objectTuning: {
      [a]: { walls: 5, infill: 20 }, [b]: { band: { from: 4, to: 8, infill: 45 } },
    } }, [a, b]);
    const left = (_z, x) => x < 120;
    const rightCenter = (z, x) => x > 120 && z >= 4.4 && z <= 7.6;
    const rightLow = (z, x) => x > 120 && z >= 2 && z <= 3.4;
    assert.ok(pathMeasure(tuned.layers, inner, left) > pathMeasure(ordinary.layers, inner, left) * 1.45);
    assert.ok(pathMeasure(tuned.layers, infill, rightCenter) > pathMeasure(ordinary.layers, infill, rightCenter) * 1.6);
    const unchanged = pathMeasure(tuned.layers, infill, rightLow) / pathMeasure(ordinary.layers, infill, rightLow);
    assert.ok(unchanged > 0.95 && unchanged < 1.05, String(unchanged));
    await assert.rejects(service.start({ id: randomUUID(), parts: [box], settings: { ...configured(),
      objectTuning: { [a]: { band: { from: 10, to: 14, infill: 30 } } } }, objectIds: [a] }), /extends above/);
  } finally {
    await service.close();
    await rm(work, { recursive: true, force: true });
  }
});

test("a saved two-plate project restores independent settings and exports the selected plate",
  { skip: !orca }, async () => {
    const p = project();
    p.printSetup = { ...configured(), material: "pla", core: { walls: "classic", infill: "grid" }, overrides: { layer_height: 0.2 } };
    const secondId = randomUUID();
    const second = { id: secondId, title: "Plate 2", sizeMm: [200, 210, 190] };
    const firstObject = api.createPrimitive("box", p, randomUUID());
    const secondObject = api.createPrimitive("box", { ...p, plate: second }, randomUUID());
    for (const [node, x] of [[firstObject, 65], [secondObject, 157]]) {
      node.source.parameters = { widthMm: 22, depthMm: 21, heightMm: 6 };
      node.transform.translationMm = [x, 100, 3];
    }
    p.design.objects.push(firstObject);
    p.otherPlates = [{ plate: second, design: { revision: 1, objects: [secondObject] },
      printSetup: { ...configured(), material: "petg", core: { walls: "arachne", infill: "gyroid", ironing: "top" }, overrides: { layer_height: 0.15 } } }];
    assert.throws(() => api.encodeProject({ ...p, otherPlates: [...p.otherPlates, p.otherPlates[0]] }, "0.5.10"), /invalid design/);
    const reopened = api.decodeProject(api.encodeProject(p, "0.5.10"));
    assert.deepEqual(reopened.otherPlates, p.otherPlates);
    const activeSecond = api.activatePlate(reopened, secondId);
    assert.deepEqual(api.activatePlate(activeSecond, p.plate.id), reopened);
    assert.equal(api.decodeProject(api.encodeProject(activeSecond, "0.5.10")).plate.id, secondId);
    const work = await mkdtemp(join(tmpdir(), "studio-plate-controls-"));
    const service = new api.Slicer({ display: process.cwd(), workspace: work, preferences: join(work, "prefs.json"),
      worker: resolve("dist/slice-worker.cjs") });
    try {
      assert.equal((await service.chooseBinary(orca)).ready, true);
      const firstJob = await service.start({ id: randomUUID(), plateTitle: reopened.plate.title, settings: reopened.printSetup,
        parts: [api.exportStl(reopened.design.objects, {})], packageForBambu: true });
      assert.equal(firstJob.partial, false);
      assert.equal(firstJob.plateTitle, "Plate 1");
      assert.equal(firstJob.material, "pla");
      const firstResult = service.requireExportable(firstJob.id);
      assert.deepEqual(api.unpackConnectedPlate(await service.reviewedBambuPackage(firstResult)),
        new Uint8Array(await service.reviewedBytes(firstResult)));
      await service.export(firstJob.id, join(work, "plate-1.gcode"));
      await service.discard(firstJob.id);
      assert.throws(() => service.requireExportable(firstJob.id), /updated preview/);
      const secondJob = await service.start({ id: randomUUID(), plateTitle: activeSecond.plate.title,
        settings: activeSecond.printSetup, parts: [api.exportStl(activeSecond.design.objects, {})] });
      assert.equal(secondJob.partial, false);
      assert.equal(secondJob.plateTitle, "Plate 2");
      assert.equal(secondJob.material, "petg");
      await service.export(secondJob.id, join(work, "plate-2.gcode"));
      assert.notEqual(firstJob.layers, secondJob.layers);
      const plate1 = await readFile(join(work, "plate-1.gcode"), "utf8");
      const plate2 = await readFile(join(work, "plate-2.gcode"), "utf8");
      assert.match(plate1, /^; sparse_infill_pattern = grid$/m);
      assert.match(plate2, /^; sparse_infill_pattern = gyroid$/m);
      assert.match(plate2, /^; FEATURE: Ironing$/m);
      assert.ok(pathMeasure([service.layer(secondJob.id, 0)], 0, (_z, x) => Math.abs(x - 157) < 12) > 0);
      assert.equal(pathMeasure([service.layer(secondJob.id, 0)], 0, (_z, x) => Math.abs(x - 65) < 12), 0);
      console.log(JSON.stringify({ plate1: firstJob.plateTitle, layers1: firstJob.layers, material1: firstJob.material,
        plate2: secondJob.plateTitle, layers2: secondJob.layers, material2: secondJob.material,
        priorPreviewInvalidated: true, connectedP1SPackageMatchesReview: true }));
    } finally {
      await service.close();
      await rm(work, { recursive: true, force: true });
    }
  });

test("calibration plates preserve the source project and native material tuning", () => {
  const p = project();
  const setup = { ...configured(), materialTuning: { pla: { 0: { temperature: 215, flow: 0.98 } },
    petg: { 0: { temperature: 245, flow: 1.04 } } }, purge: { minimumPrime: 26, towerWidth: 42 } };
  p.printSetup = setup;
  for (const [template, expected] of [["dimensions", [20, 20, 20]], ["firstLayer", [30, 30, 0.2]], ["surface", [24, 20, 2]]]) {
    const plate = api.makeCalibrationPlate(p, template, setup, randomUUID(), randomUUID(), [256, 256, 250]);
    assert.deepEqual(api.localDimensions(plate.design.objects[0]), expected);
    assert.equal(plate.design.objects[0].transform.translationMm[2], expected[2] / 2);
    assert.deepEqual(plate.printSetup.materialTuning, setup.materialTuning);
    assert.equal(plate.printSetup.purge, undefined);
    const reopened = api.decodeProject(api.encodeProject({ ...p, otherPlates: [plate] }, "0.5.11"));
    assert.deepEqual(reopened.printSetup, setup);
    assert.deepEqual(reopened.otherPlates[0], plate);
    assert.equal(p.design.objects.length, 0);
  }
  assert.throws(() => api.validatePrintSettings({ ...setup, materialTuning: { pla: { 0: { temperature: 250 } } } }), /material tuning/);
  assert.throws(() => api.validatePrintSettings({ ...setup, materialTuning: { pla: { 0: { start_gcode: "bad" } } } }), /material tuning/);
  assert.throws(() => api.validatePrintSettings({ ...setup, purge: { minimumPrime: 1 } }), /prime tower width/);
  assert.throws(() => api.validatePrintSettings({ ...setup, surfacePaint: { [randomUUID()]: { unknown: 1 } } }), /surfaces/);
});

test("P1S calibration coupons, tuned filaments and prime tower export with OrcaSlicer",
  { skip: !orca }, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-calibration-"));
  const service = new api.Slicer({ display: process.cwd(), workspace: work, preferences: join(work, "prefs.json"),
    worker: resolve("dist/slice-worker.cjs") });
  async function slice(settings, parts, extras = {}) {
    const id = randomUUID();
    const summary = await service.start({ id, settings, parts, ...extras });
    assert.equal(summary.partial, false, JSON.stringify(summary.findings.slice(0, 5)));
    const result = service.requireExportable(id);
    await service.export(id, join(work, "review.gcode"));
    const bytes = await readFile(join(work, "review.gcode"));
    assert.deepEqual(bytes, Buffer.from(await service.reviewedBytes(result)));
    const gcode = bytes.toString("utf8");
    const layers = Array.from({ length: summary.layers }, (_, index) => service.layer(id, index));
    const replay = await api.indexGcode(gcode.split(/\r?\n/), { z: layers.map(layer => layer.z) }, { bambuAms: !!extras.objectColors });
    assert.equal(replay.partial, false);
    layers.forEach((layer, index) => {
      assert.equal(api.digest(new Uint8Array(layer.segments.buffer)), api.digest(new Uint8Array(replay.layers[index].segments.buffer)));
      assert.deepEqual(layer.tools, replay.layers[index].tools);
    });
    return { summary, gcode, bytes, layers, result,
      effective: JSON.parse(await readFile(join(result.root, "effective.json"), "utf8")) };
  }
  try {
    assert.equal((await service.chooseBinary(orca)).ready, true);
    const p = project();
    for (const [template, layerCount] of [["dimensions", 100], ["firstLayer", 1], ["surface", 10]]) {
      const settings = { ...configured(), materialTuning: { pla: { 0: { temperature: 215, flow: 0.98, volumetric: 9 } } } };
      const plate = api.makeCalibrationPlate(p, template, settings, randomUUID(), randomUUID(), [256, 256, 250]);
      const result = await slice(plate.printSetup, [api.exportStl(plate.design.objects, {})]);
      assert.equal(result.summary.layers, layerCount);
      assert.match(result.gcode, /^M10[49] S215\b/m);
      assert.ok(result.layers[0].segments.some((kind, index) => index % 5 === 4 && kind === 0));
      assert.ok(result.effective.filament_flow_ratio.every(value => Number(value) === 0.98));
      assert.ok(result.effective.filament_max_volumetric_speed.every(value => Number(value) === 9));
      console.log(JSON.stringify({ calibration: template, layers: layerCount, material: "PLA", sha256: api.digest(result.bytes) }));
    }
    const settings = { ...configured(), supports: "off", materialTuning: { pla: { 0: { temperature: 215 }, 1: { temperature: 225 } } },
      purge: { towerWidth: 42, minimumPrime: 26 } };
    const parts = [boxAt(116, 125, 2, p, [12, 10, 4]), boxAt(140, 125, 2, p, [12, 10, 4])];
    const { gcode, bytes, layers, effective, result, summary } = await slice(settings, parts, { packageForBambu: true, objectColors: [0, 1] });
    assert.equal(Number(effective.prime_tower_width), 42);
    assert.ok(effective.filament_minimal_purge_on_wipe_tower.every(value => Number(value) === 26));
    assert.deepEqual([...new Set(effective.nozzle_temperature.map(Number))], [215, 225]);
    assert.match(gcode, /^M620 S[01]A\b/m);
    assert.match(gcode, /^M621 S[01]A\b/m);
    assert.ok(layers.some(layer => layer.segments.some((kind, index) => index % 5 === 4 && kind === api.features.indexOf("Purge"))),
      JSON.stringify([...new Set(gcode.split("\n").filter(line => /^; FEATURE:/.test(line)))]));
    assert.deepEqual(summary.materials.map(item => item.tool), [0, 1]);
    assert.deepEqual(api.unpackConnectedPlate(await service.reviewedBambuPackage(result)), new Uint8Array(bytes));
    console.log(JSON.stringify({ feeder: "P1S AMS", tools: [0, 1], primeWidth: 42, minimumPrime: 26, temperatures: [215, 225], sha256: api.digest(bytes) }));
    const objectId = randomUUID();
    const painted = await slice({ ...configured(), supports: "off", surfacePaint: { [objectId]: { top: 1 } } },
      [boxAt(118, 120, 3, p, [22, 20, 6])], { packageForBambu: true, objectIds: [objectId], objectColors: [0], channelPalette: [0, 1] });
    assert.deepEqual(painted.summary.materials.map(item => item.tool), [0, 1]);
    assert.ok(painted.layers.at(-1).tools.some((tool, index) => tool === 1 &&
      Math.abs(painted.layers.at(-1).segments[5 * index] - 118) < 12));
    console.log(JSON.stringify({ paint: "top-facing", tools: painted.summary.materials.map(item => item.tool), sha256: api.digest(painted.bytes) }));

  } finally {
    await service.close();
    await rm(work, { recursive: true, force: true });
  }
});

test("P3C and H3C slice mixed PLA and PETG with separate PrintTools",
  { skip: !bambuStudio }, async () => {
    const work = await mkdtemp(join(tmpdir(), "studio-bambu-mixed-"));
    const service = new api.Slicer({ display: process.cwd(), workspace: work, preferences: join(work, "prefs.json"),
      worker: resolve("dist/slice-worker.cjs") });
    try {
      assert.equal((await service.chooseBinary(bambuStudio, "p3c")).ready, true);
      for (const printer of ["p3c", "h3c"]) {
        const id = randomUUID();
        const summary = await service.start({ id, settings: { ...configured(printer), secondPrintTool: "petg" },
          parts: [boxAt(135, 145, 4), boxAt(165, 145, 4)], objectColors: [0, 1], channelPalette: [0, 1] });
        assert.equal(summary.partial, false);
        assert.equal(summary.connectedPackage, false);
        assert.deepEqual(summary.nozzleRoutes, [0, 1]);
        assert.deepEqual(summary.filamentNames, [api.printers[printer].materials.pla, api.printers[printer].materials.petg]);
        const result = service.requireExportable(id);
        const effective = JSON.parse(await readFile(join(result.root, "effective.json"), "utf8"));
        assert.deepEqual(effective.filament_type, ["PLA", "PETG"]);
        const path = join(work, "mixed.gcode");
        await service.export(id, path);
        const raw = await readFile(path);
        assert.deepEqual(raw, Buffer.from(await service.reviewedBytes(result)));
        assert.match(raw.toString(), /NOZZLE_CHANGE_START OF0 NF1 ON0 NN1/);
        assert.match(raw.toString(), /NOZZLE_CHANGE_START OF1 NF0 ON1 NN0/);
        const layer = service.layer(id, 0);
        for (const [tool, x] of [[0, 135], [1, 165]]) {
          assert.ok(layer.tools.some((value, index) => value === tool && Math.abs(layer.segments[index * 5] - x) < 6
            && Math.abs(layer.segments[index * 5 + 1] - 145) < 6 && layer.segments[index * 5 + 4] === 0));
        }
        console.log(JSON.stringify({ mixedPrintTools: printer, polymers: effective.filament_type,
          temperatures: effective.nozzle_temperature, routes: summary.nozzleRoutes, sha256: api.digest(raw) }));
      }
    } finally {
      await service.close();
      await rm(work, { recursive: true, force: true });
    }
  });

test("Kobra 3 exports reviewed four-channel ACE Pro G-code offline", { skip: !orca }, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-kobra-ace-"));
  const service = new api.Slicer({ display: process.cwd(), workspace: work, preferences: join(work, "prefs.json"),
    worker: resolve("dist/slice-worker.cjs") });
  try {
    assert.equal((await service.chooseBinary(orca)).ready, true);
    const id = randomUUID(), centers = [65, 85, 105, 125];
    const summary = await service.start({ id, settings: { ...configured("kobra3"), supports: "off" },
      parts: centers.map(x => boxAt(x, 122, 4)), objectColors: [0, 1, 2, 3] });
    assert.equal(summary.partial, false, JSON.stringify(summary.findings.slice(0, 5)));
    assert.equal(summary.connectedPackage, false);
    assert.deepEqual(summary.materials.map(item => item.tool), [0, 1, 2, 3]);
    const layer = service.layer(id, 0);
    for (const [tool, x] of centers.entries()) {
      assert.ok(layer.tools.some((value, index) => value === tool && Math.abs(layer.segments[index * 5] - x) < 6
        && Math.abs(layer.segments[index * 5 + 1] - 122) < 6 && layer.segments[index * 5 + 4] === 0));
    }
    const result = service.requireExportable(id), path = join(work, "ace.gcode");
    await service.export(id, path);
    const raw = await readFile(path);
    assert.deepEqual(raw, Buffer.from(await service.reviewedBytes(result)));
    const gcode = raw.toString();
    for (const tool of [0, 1, 2, 3]) assert.match(gcode, new RegExp(`^T${tool}\\b`, "m"));
    assert.match(gcode, /^; single_extruder_multi_material = 1$/m);
    console.log(JSON.stringify({ feeder: "Kobra 3 ACE Pro", tools: [0, 1, 2, 3], sha256: api.digest(raw) }));
  } finally {
    await service.close();
    await rm(work, { recursive: true, force: true });
  }
});

test("native projects retain Prusa slot and tool assignments", () => {
  const p = project();
  const box = api.createPrimitive("box", p, randomUUID());
  p.design.objects.push(box);
  p.printSetup = { ...configured("mk4smmu3"), prusaAssignments: { [box.id]: 4 } };
  const bytes = api.encodeProject(p, "0.5.12");
  assert.equal(JSON.parse(strFromU8(unzipSync(bytes)["manifest.json"])).schemaVersion, 11);
  assert.deepEqual(api.decodeProject(bytes).printSetup, p.printSetup);
  assert.throws(() => api.validatePrintSettings({ ...p.printSetup, prusaAssignments: { [box.id]: 5 } }), /valid Prusa/);
});

const prusaStudio = process.env.STUDIO_PRUSA_TEST;
test("Print Studio slices, previews and exports MK4S MMU3 and XL 2T offline", { skip: !prusaStudio }, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-prusa-offline-"));
  const service = new api.Slicer({ display: process.cwd(), workspace: work, preferences: join(work, "prefs.json"),
    worker: resolve("dist/slice-worker.cjs") });
  try {
    assert.equal((await service.chooseBinary(prusaStudio, "mk4smmu3")).ready, true);
    assert.equal((await service.status("xl2")).ready, true);
    for (const [model, assignments, polymer] of [
      ["mk4smmu3", [0, 1], "pla"],
      ["mk4smmu3", [4, 2, 0, 1, 3], "pla"],
      ["mk4smmu3", [3], "petg"],
      ["xl2", [0, 1], "pla-petg"],
      ["xl2", [1, 0], "pla-petg"],
      ["xl2", [1], "pla-petg"],
    ]) {
      const id = randomUUID();
      const settings = { ...configured(model), supports: assignments.length === 5 ? "only-where-needed" : "off",
        material: polymer === "petg" ? "petg" : "pla", overrides: { layer_height: 0.15, wall_loops: 4 },
        ...(polymer === "pla-petg" ? { secondPrintTool: "petg" } : {}) };
      const centers = assignments.map((_, index) => 65 + index * 22);
      const parts = centers.map(x => boxAt(x, 105, 2, project(), [12, 10, 4]));
      await assert.rejects(service.start({ id, settings, parts, prusaTools: assignments.map(() => 5) }), /supported Prusa/);
      await assert.rejects(service.start({ id, settings, parts, packageForBambu: true }), /connected package/);
      const summary = await service.start({ id, settings, parts, prusaTools: assignments, plateTitle: "Prusa fixture" });
      assert.equal(summary.partial, false, JSON.stringify(summary.findings.filter(item => item.effect === "partial-toolpath").slice(0, 8)));
      const tools = [...new Set(assignments)].sort();
      assert.deepEqual(summary.materials.map(item => item.tool), tools);
      assert.equal(summary.version, "2.9.7");
      assert.equal(summary.connectedPackage, false);
      assert.equal(summary.plateTitle, "Prusa fixture");
      assert.ok(summary.seconds > 0 && summary.grams > 0 && summary.filamentMm > 0);
      const path = join(work, "prusa.gcode");
      await service.export(id, path);
      const bytes = await readFile(path);
      assert.deepEqual(bytes, Buffer.from(await service.reviewedBytes(service.requireExportable(id))));
      const gcode = bytes.toString();
      const replay = await api.indexGcode(gcode.split(/\r?\n/), api.parsePrusaOutput(gcode, model, settings, summary.filamentNames), { prusa: model });
      assert.equal(replay.partial, false);
      assert.equal(replay.layers.length, summary.layers);
      assert.ok(Math.abs(service.layer(id, 1).thickness - 0.15) < 0.0001);
      replay.layers.forEach((layer, index) => {
        assert.deepEqual(layer.tools, service.layer(id, index).tools);
        assert.equal(api.digest(new Uint8Array(layer.segments.buffer)),
          api.digest(new Uint8Array(service.layer(id, index).segments.buffer)));
      });
      const layer = service.layer(id, 0);
      for (const [index, x] of centers.entries()) {
        const actual = new Set();
        layer.tools.forEach((tool, segment) => {
          const [x0, y0, x1, y1, role] = layer.segments.slice(segment * 5, segment * 5 + 5);
          if (role === 0 && Math.abs(x0 - x) <= 6 && Math.abs(x1 - x) <= 6 &&
              Math.abs(y0 - 105) <= 5 && Math.abs(y1 - 105) <= 5) actual.add(tool);
        });
        assert.deepEqual([...actual], [assignments[index]]);
      }
      for (const tool of tools) assert.match(gcode, new RegExp(`^T${tool}\\b`, "m"));
      assert.match(gcode, /^; nozzle_diameter = 0\.4(?:,0\.4)+$/m);
      assert.match(gcode, /^; single_extruder_multi_material = [01]$/m);
      if (model === "xl2") {
        assert.match(gcode, /^; filament_type = PLA;PETG$/m);
        assert.match(gcode, /^M10[49](?:\.1)? (?=[^;\r\n]*T1\b)[^;\r\n]*S250\b/m);
        assert.match(gcode, /^P0 S1(?: L2 D0)?\b/m);
      } else {
        const materialTypes = Array(5).fill(polymer.toUpperCase()).join(";");
        assert.ok(gcode.includes(`; filament_type = ${materialTypes}\n`));
        assert.ok(/^M862\.6 P "MMU3"/m.test(gcode) && /^M708 A0x[0-9a-f]+ X\d+/m.test(gcode));
      }
      if (assignments.length === 5 || (model === "xl2" && assignments.length === 1)) {
        const unknown = gcode.replace(";TYPE:External perimeter", ";TYPE:External perimeter\nG999");
        const flagged = await api.indexGcode(unknown.split(/\r?\n/),
          api.parsePrusaOutput(unknown, model, settings, summary.filamentNames), { prusa: model });
        assert.equal(flagged.partial, true);
        assert.ok(flagged.findings.some(finding => finding.command === "G999" && finding.effect === "partial-toolpath"));
        const changed = gcode.replace("; nozzle_diameter = 0.4", "; nozzle_diameter = 0.6");
        assert.throws(() => api.parsePrusaOutput(changed, model, settings, summary.filamentNames), /different printer/);
        await writeFile(service.requireExportable(id).path, Buffer.concat([bytes, Buffer.from("\n; modified\n")]));
        await assert.rejects(service.export(id, path), /changed/);
        assert.deepEqual(await readFile(path), bytes);
      }
      console.log(JSON.stringify({ prusa: model, objectTools: assignments, polymers: polymer, layers: summary.layers,
        nozzleTemperatures: /^; temperature = (.+)$/m.exec(gcode)?.[1], hash: api.digest(bytes) }));
    }
  } finally {
    await service.close();
    await rm(work, { recursive: true, force: true });
  }
});

test("unverified slicer updates cannot publish a managed installation", async () => {
  const root = await mkdtemp(join(tmpdir(), "studio-orca-update-test-"));
  try {
    const managed = join(root, "managed");
    const image = join(root, "unverified.dmg");
    await writeFile(image, "This is neither the approved release nor a mountable image.");
    let launched = false;
    const probe = async () => { launched = true; };
    await assert.rejects(api.installQualifiedOrcaImage(managed, image, new AbortController().signal, probe),
      ["darwin-arm64", "darwin-x64", "win32-x64", "linux-x64"].includes(`${process.platform}-${process.arch}`) ? /did not match its verified checksum/ : /No automatic slicer update/);
    assert.equal(launched, false);
    assert.deepEqual(await readdir(root), ["unverified.dmg"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("the slicer can prepare its engine again after a macOS window closes and reopens", async t => {
  const work = await mkdtemp(join(tmpdir(), "studio-reopen-"));
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  const request = globalThis.fetch;
  const service = new api.Slicer({ display: work, workspace: work, preferences: join(work, "prefs.json"),
    worker: "", managedOrca: join(work, "engines") });
  t.after(async () => {
    await service.close();
    globalThis.fetch = request;
    Object.defineProperty(process, "platform", platform);
    await rm(work, { recursive: true, force: true });
  });
  globalThis.fetch = () => Promise.reject(new Error("offline test"));
  Object.defineProperty(process, "platform", { ...platform, value: "darwin" });
  service.binary = () => Promise.reject(new Error("No engine installed."));
  await service.close();
  assert.equal((await service.status("p1s")).updating, undefined);
  service.reopen();
  assert.equal((await service.status("p1s")).updating, true);
});

test("a slicer download that goes quiet reconnects and carries on where it stopped", async t => {
  const folder = await mkdtemp(join(tmpdir(), "studio-download-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const whole = Buffer.from(Array.from({ length: 5000 }, (_, index) => index % 251)), path = join(folder, "slicer");
  const artifact = { url: "https://github.com/OrcaSlicer/file", bytes: whole.length };
  const part = (from, to, end) => new ReadableStream({ start(stream) { stream.enqueue(whole.subarray(from, to)); if (end) stream.close(); } });
  const asked = [], seen = [], signal = new AbortController().signal;
  await api.downloadOrcaImage(path, signal, { artifact, quietMs: 150, pauseMs: 1, progress: received => seen.push(received),
    fetcher: async (_url, { headers }) => {
      asked.push(headers.range);
      if (asked.length === 1) return new Response(part(0, 2000, false)); // goes quiet and never ends
      if (asked.length === 2) throw new TypeError("fetch failed");
      if (asked.length === 3) return new Response(part(2000, 3500, true), { status: 206 }); // stops early
      return new Response(part(3500, 5000, true), { status: 206 });
    } });
  assert.deepEqual(asked, [undefined, "bytes=2000-", "bytes=2000-", "bytes=3500-"]);
  assert.deepEqual(await readFile(path), whole);
  assert.equal(seen.at(-1), whole.length);
  // A server that cannot resume starts the file again.
  let calls = 0;
  await api.downloadOrcaImage(path, signal, { artifact, quietMs: 150, pauseMs: 1,
    fetcher: async () => new Response(calls++ ? part(0, 5000, true) : part(0, 700, false)) });
  assert.deepEqual(await readFile(path), whole);
  // No data at all gives up instead of waiting for ever, and other addresses are refused.
  calls = 0;
  await assert.rejects(api.downloadOrcaImage(path, signal, { artifact, quietMs: 20, pauseMs: 1,
    fetcher: (_url, { signal }) => { calls++; return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))); } }), /quiet/);
  assert.equal(calls, 5);
  await assert.rejects(api.downloadOrcaImage(path, signal, { artifact, pauseMs: 1,
    fetcher: async () => new Response(null, { status: 302, headers: { location: "https://example.com/x" } }) }), /outside GitHub/);
});
