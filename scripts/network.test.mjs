import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: { contents: [
    "./src/desktop/network-printer.ts", "./src/desktop/network-http.ts", "./src/desktop/slicer.ts",
    "./src/print/setup.ts", "./src/print/custom-printer.ts", "./src/create/design.ts", "./src/geometry/mesh.ts",
  ].map(path => `export * from "${path}";`).join("\n"), resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "esm",
});
const bundle = await mkdtemp(join(tmpdir(), "studio-network-test-"));
const bundlePath = join(bundle, "fixture.mjs");
await writeFile(bundlePath, outputFiles[0].contents);
const api = await import(pathToFileURL(bundlePath)).finally(() => rm(bundle, { recursive: true, force: true }));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const moonAddress = "http://192.168.0.31:7125/printer1/";
const octoAddress = "https://192.168.0.32/octoprint/";
const key = "simulator-key-only";
const sample = new TextEncoder().encode("; verified software fixture\n");
const fixtureSettings = protocol => ({ ...api.defaultPrintSettings, printer: "custom", supports: "off",
  customPrinter: { ...api.defaultCustomPrinter, firmware: protocol === "moonraker" ? "klipper" : "marlin2" } });

function simulator(protocol, settings = fixtureSettings(protocol)) {
  const moon = protocol === "moonraker";
  const address = moon ? moonAddress : octoAddress;
  const base = new URL(address);
  const expected = api.printPrinterFor(settings);
  const [width, depth, height] = expected.bounds;
  const macros = settings.printer === "voron24" ? { "gcode_macro print_start": {}, "gcode_macro print_end": {} } : {};
  const state = {
    phase: "idle", device: expected.label, width, path: "", filename: "", data: undefined,
    writes: [], badUpload: false, tampered: false, cloneAtUpload: false, busyAtUpload: false,
    lostResponse: false, staleHistory: false, pauseHistory: false, rejectAuth: false, cameraCalls: 0,
  };
  const request = async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, base.origin);
    assert.ok(url.pathname.startsWith(base.pathname));
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.get("X-Api-Key"), key);
    if (state.rejectAuth) return new Response(null, { status: 403 });
    const path = url.pathname.slice(base.pathname.length);
    const json = (value, status = 200) => Response.json(value, { status });
    const printing = state.phase === "printing", paused = state.phase === "paused";
    const expired = state.phase === "complete" || state.phase === "failed";
    if (init.method === "POST") {
      state.writes.push(path);
      if (path === (moon ? "server/files/upload" : "api/files/local")) {
        assert.equal(init.body.get("print"), "false");
        const file = init.body.get("file");
        assert.match(file.name, /^studio-[\da-f-]+\.gcode$/);
        state.path = file.name;
        state.data = Buffer.from(await file.arrayBuffer());
        if (moon) {
          assert.equal(init.body.get("root"), "gcodes");
          assert.equal(init.body.get("checksum"), hash(state.data));
        } else assert.equal(init.body.get("select"), "false");
        if (state.cloneAtUpload) state.device = "Different printer";
        if (state.busyAtUpload) state.phase = "printing";
        const name = state.badUpload ? "other.gcode" : state.path;
        return json(moon ? { item: { path: name, root: "gcodes" }, print_started: false, print_queued: false } :
          { files: { local: { path: name, origin: "local" } } }, 201);
      }
      assert.equal(path, moon ? "printer/print/start" : `api/files/local/${state.path}`);
      if (moon) assert.equal(url.searchParams.get("filename"), state.path);
      else assert.deepEqual(JSON.parse(init.body), { command: "select", print: true });
      if (state.lostResponse) throw new Error("simulated lost reply");
      state.filename = state.path;
      state.phase = "printing";
      return moon ? json({ result: "ok" }) : new Response(null, { status: 204 });
    }
    if (path === (moon ? `server/files/gcodes/${state.path}` : `downloads/files/local/${state.path}`)) {
      return new Response(state.tampered ? new Uint8Array([4, 2]) : state.data);
    }
    if (path === "webcam/") {
      assert.equal(url.search, "?action=snapshot");
      state.cameraCalls++;
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 0x00]), { headers: { "Content-Type": "image/jpeg" } });
    }
    if (moon) {
      if (path === "printer/info") return json({ result: { state: "ready", hostname: state.device, config_file: "/printer.cfg", software_version: "fixture-klipper" } });
      if (path === "printer/objects/query") return json({ result: { status: {
        webhooks: { state: "ready" },
        print_stats: { state: state.phase === "idle" ? "standby" : state.phase === "failed" ? "error" : state.phase,
          filename: state.filename, print_duration: 38, filament_used: 75 },
        virtual_sdcard: { progress: expired ? 1 : .42 }, extruder: { temperature: 210 }, heater_bed: { temperature: 55 },
        configfile: { settings: {
          printer: { kinematics: "cartesian" }, stepper_x: { position_min: 0, position_max: state.width },
          stepper_y: { position_min: 0, position_max: depth }, stepper_z: { position_max: height },
          extruder: { nozzle_diameter: .4 }, ...macros,
        } },
      } } });
      if (path === "server/webcams/list") return json({ result: { webcams: [
        { enabled: true, snapshot_url: "https://outside.example/private-key" },
        { enabled: true, snapshot_url: "webcam/?action=snapshot" },
      ] } });
    } else {
      if (path === "api/version") return json({ server: "1.11.7" });
      if (path === "api/connection") return json({ current: { state: "Operational", port: "/dev/ttyACM0", printerProfile: "bed" } });
      if (path === "api/printerprofiles/bed") return json({ profile: { id: "bed", name: state.device, model: expected.label,
        heatedBed: true, extruder: { count: 1, nozzleDiameter: .4 },
        volume: { formFactor: "rectangular", origin: "lowerleft", width: state.width, depth, height, custom_box: false } } });
      if (path === "api/printer") return json({ state: { flags: { ready: !printing && !paused, operational: true, printing, paused } },
        temperature: { tool0: { actual: 210 }, bed: { actual: 55 } } });
      if (path === "api/job") return json({ state: printing ? "Printing" : paused ? "Paused" : "Operational",
        job: { file: { path: state.filename } }, progress: { completion: expired ? 100 : 42, printTime: 38, printTimeLeft: 10 } });
      if (path === "api/settings") return json({ webcam: { compat: { snapshot: "webcam/?action=snapshot" } } });
      if (path === `api/files/local/${state.path}`) {
        return state.phase === "complete" || state.phase === "failed" ?
          json({ path: state.staleHistory ? "another.gcode" : state.path, origin: "local", prints: { last: { success: state.phase === "complete" } } }) :
          json({ path: state.path, origin: "local" });
      }
    }
    assert.fail(`unexpected fixture endpoint ${path}`);
  };
  return { state, request, pairing: { address, protocol, settings, apiKey: key } };
}

function fixtureSource(settings, bytes = sample) {
  const result = { summary: { id: randomUUID(), printer: settings.printer, customPrinter: settings.customPrinter,
    partial: false, connectedPackage: false, materials: [{ tool: 0 }], material: "pla", layers: 3 } };
  return { result, requireExportable: () => result, reviewedBytes: async () => bytes };
}

for (const protocol of ["moonraker", "octoprint"]) {
  test(`${protocol} pairs, monitors camera and verifies explicit dispatch and completion`, async () => {
    const { state, request, pairing } = simulator(protocol);
    const adapter = new api.NetworkPrinter(request);
    assert.equal(await adapter.connect(pairing, async () => false), null);
    assert.equal(await adapter.read(), null);
    const connected = await adapter.connect(pairing, async status => {
      assert.equal(status.printer, "custom");
      assert.equal(status.state, "idle");
      assert.equal("apiKey" in status, false);
      assert.equal(status.camera, true);
      return true;
    });
    assert.equal(connected.nozzle, 210);
    assert.equal(connected.bed, 55);
    assert.equal(connected.progress, .42);
    assert.equal(await adapter.frame(), "data:image/jpeg;base64,/9j/2QA=");
    assert.equal(state.cameraCalls, 1);
    const slice = fixtureSource(pairing.settings);
    assert.equal(await adapter.start(slice, slice.result.summary.id, async () => false), false);
    assert.deepEqual(state.writes, []);
    assert.equal(await adapter.start(slice, slice.result.summary.id, async () => {
      assert.deepEqual(state.writes, []);
      return true;
    }), true);
    assert.deepEqual(state.data, Buffer.from(sample));
    assert.equal(state.writes.length, 2);
    assert.equal((await adapter.read()).tracked.state, "printing");
    state.phase = "paused";
    assert.equal((await adapter.read()).tracked.state, "paused");
    state.phase = "complete";
    assert.equal((await adapter.read()).tracked.state, "complete");
    await adapter.start(slice, slice.result.summary.id, async () => true);
    state.phase = "failed";
    assert.equal((await adapter.read()).tracked.state, "failed");
    adapter.close();
    assert.equal(await adapter.read(), null);
    console.log(JSON.stringify({ protocol, states: ["idle", "printing", "paused", "complete", "failed"], verifiedUpload: true, camera: true }));
  });

  test(`${protocol} rejects wrong routes, busy device, changed identity, mismatched bytes and duplicate starts`, async () => {
    const build = async () => {
      const sim = simulator(protocol);
      const adapter = new api.NetworkPrinter(sim.request);
      await adapter.connect(sim.pairing, async () => true);
      return { ...sim, adapter, slice: fixtureSource(sim.pairing.settings) };
    };
    for (const problem of ["cloneAtUpload", "busyAtUpload", "tampered", "badUpload", "lostResponse"]) {
      const { adapter, state, slice } = await build();
      state[problem] = true;
      await assert.rejects(adapter.start(slice, slice.result.summary.id, async () => true));
      assert.equal(state.writes.length, problem === "lostResponse" ? 2 : 1);
      if (problem === "lostResponse") {
        await assert.rejects(adapter.start(slice, slice.result.summary.id, async () => true), /previous start/);
        assert.equal(state.writes.length, 2);
      }
    }
    const { adapter, state, slice, pairing } = await build();
    state.phase = "printing";
    await assert.rejects(adapter.start(slice, slice.result.summary.id, async () => assert.fail("showed confirmation while printing")), /idle/);
    state.phase = "idle";
    await assert.rejects(adapter.start(fixtureSource({ ...pairing.settings, printer: "p1s" }), randomUUID(), async () => true), /fresh preview/);
    await assert.rejects(adapter.start(slice, slice.result.summary.id, async () => { state.device = "New target"; return true; }), /identity/);
    assert.deepEqual(state.writes, []);
    state.width = 290;
    await assert.rejects(adapter.connect(pairing, async () => true), /build volume/);
    state.rejectAuth = true;
    await assert.rejects(adapter.connect(pairing, async () => true), /API key/);
  });
}

test("printer endpoints reject public targets, URL credentials and off-server camera feeds", async () => {
  for (const invalid of ["https://127.0.0.1", "https://1.1.1.1", "ftp://192.168.1.10", "http://key@192.168.1.10", "http://192.168.1.10?q=key"]) {
    assert.throws(() => api.printerAddress(invalid));
  }
  const sim = simulator("moonraker");
  const adapter = new api.NetworkPrinter(sim.request);
  await assert.rejects(adapter.connect({ ...sim.pairing, snapshot: "https://elsewhere.example/webcam" }, async () => true), /same printer server/);
  assert.equal(sim.state.cameraCalls, 0);
});

test("real OrcaSlicer previews dispatch byte-identical PLA and PETG on each simulated adapter",
  { skip: !process.env.STUDIO_ORCA_TEST }, async () => {
    const root = await mkdtemp(join(tmpdir(), "studio-network-"));
    const source = new api.Slicer({ workspace: root, display: process.cwd(), preferences: join(root, "settings.json"),
      worker: resolve("dist/slice-worker.cjs") });
    try {
      assert.equal((await source.chooseBinary(process.env.STUDIO_ORCA_TEST)).ready, true);
      const project = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
      const model = api.createPrimitive("box", project, randomUUID());
      model.source.parameters = { widthMm: 13, depthMm: 11, heightMm: 3 };
      model.transform.translationMm = [100, 100, 1.5];
      const parts = [api.exportStl([model], {})];
      const routes = [
        ["moonraker", "custom"], ["moonraker", "voron24"], ["octoprint", "custom"],
        ["octoprint", "mk3s"], ["octoprint", "mk4s"], ["octoprint", "ender3v3se"],
      ];
      for (const [protocol, model] of routes) for (const material of ["pla", "petg"]) {
        const settings = { ...fixtureSettings(protocol), printer: model, material };
        const sim = simulator(protocol, settings);
        const printer = new api.NetworkPrinter(sim.request);
        await printer.connect({ ...sim.pairing, settings }, async () => true);
        const id = randomUUID();
        const preview = await source.start({ id, settings, parts });
        assert.equal(preview.partial, false);
        const bytes = await source.reviewedBytes(source.requireExportable(id));
        assert.equal(await printer.start(source, id, async (_status, job) => job.id === id && job.material === material), true);
        assert.deepEqual(sim.state.data, Buffer.from(bytes));
        assert.ok(source.layer(id, 0).segments.length > 20);
        sim.state.phase = "complete";
        assert.equal((await printer.read()).tracked.state, "complete");
        console.log(JSON.stringify({ transportFixture: protocol, model, material, layers: preview.layers, sha256: hash(bytes) }));
        printer.close();
      }
    } finally {
      await source.close();
      await rm(root, { recursive: true, force: true });
    }
  });
