import { build } from "esbuild";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const source = ["./src/ai/plan.ts", "./src/ai/examples.ts", "./src/ai/prompt.ts", "./src/ai/providers.ts", "./src/desktop/ai-service.ts",
  "./src/desktop/recovery.ts", "./src/create/showcase.ts", "./src/create/assembly.ts", "./src/ai/saved-plan.ts", "./src/library/project.ts", "./src/desktop/orca-presets.ts", "./src/desktop/unzip.ts", "./src/print/cost.ts", "./src/geometry/solid.ts", "./src/geometry/topology.ts"]
  .map(path => `export * from ${JSON.stringify(path)};`).join("\n");
const folder = await mkdtemp(join(process.cwd(), ".studio-test-"));
const outfile = join(folder, "api.mjs");
let api;
try {
  await build({ stdin: { contents: source, resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", target: "node22",
    loader: { ".wasm": "binary" }, outfile,
    banner: { js: `import { createRequire as studioRequire } from "node:module"; const require = studioRequire(${JSON.stringify(import.meta.url)});` } });
  api = await import(`file://${outfile.replaceAll("\\", "/")}`);
} finally { await rm(folder, { recursive: true, force: true }); }
const plate = [220, 220, 220];
const temporary = async t => {
  const path = await mkdtemp(join(tmpdir(), "studio-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
};
async function joinPiece(plan, piece) {
  for (const nudge of api.planNudgesMm) {
    const members = api.planObjects(plan, "plate", plate, randomUUID, nudge).filter((_, index) => piece === undefined || plan.parts[index].piece === piece);
    try { return { ...await api.buildSolidGroup(members, {}), members, piece, path: `assets/${randomUUID()}.stl` }; }
    catch (error) { if (nudge === api.planNudgesMm.at(-1)) throw error; }
  }
}
const solidObject = ({ mesh, centerMm, members, piece, path }) => ({ id: randomUUID(), name: piece ?? "Joined", plateId: members[0].plateId,
  source: { kind: "mesh", assetPath: path, dimensionsMm: mesh.dimensionsMm }, group: { members, centerMm },
  transform: { translationMm: centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] } });
const box = { name: "Block", shape: "box", size: ["w", 20, 10], at: [0, 0, 5] };
const planOf = (change = {}) => ({ title: "Block", summary: "", sizes: [{ id: "w", label: "Width", value: 30, min: 10, max: 50 }], parts: [box], ...change });

test("AI formulas do arithmetic only", () => {
  assert.equal(api.evaluate("-(w + 2) * 3 / 2", { w: 4 }), -9);
  assert.equal(api.evaluate("max(w, 2) - min(1, 5)", { w: 4 }), 3);
  for (const formula of ["w.constructor", "constructor", "process.exit()", "w = 3", "`x`", "1 / 0", "(1", "1 2", "a[0]", "__proto__"])
    assert.throws(() => api.evaluate(formula, { w: 4 }), api.AiPlanError, formula);
});

test("AI plans are checked before anything is built", () => {
  assert.equal(api.readAiPlan(planOf()).parts.length, 1);
  assert.deepEqual(api.parseAiReply('Sure!\n```json\n{"refusal":"I can only design parts."}\n```'), { refusal: "I can only design parts." });
  assert.throws(() => api.parseAiReply("I cannot do that"), api.AiPlanError);
  for (const bad of [{ parts: [] }, { parts: [{ ...box, shape: "gear" }] }, { parts: [{ ...box, size: [0, 20, 10] }] },
    { parts: [{ ...box, size: ["missing", 20, 10] }] }, { parts: Array(api.maxAiParts + 1).fill(box) }])
    assert.throws(() => api.readAiPlan(planOf(bad)), api.AiPlanError, JSON.stringify(bad).slice(0, 80));
});

test("an AI design becomes ordinary editable shapes and can be described again", () => {
  const [object] = api.planObjects(api.readAiPlan(planOf()), randomUUID(), plate, randomUUID);
  assert.deepEqual(object.transform.translationMm, [110, 110, 5]);
  assert.equal(object.source.parameters.widthMm, 30);
  const again = api.planFromObject(object, plate);
  assert.deepEqual(again.parts[0].size, [30, 20, 10]);
  assert.deepEqual(again.parts[0].at, [0, 0, 5]);
  assert.equal(api.planFromObject({ ...object, locked: true }, plate), undefined);
});

test("ready-made designs join into one closed solid across their size ranges", async () => {
  for (const { name, plan } of api.aiExamples) {
    for (const pick of [size => size.value, size => size.min, size => size.max]) {
      const sized = api.readAiPlan({ ...plan, sizes: plan.sizes.map(size => ({ ...size, value: pick(size) })) });
      const names = api.planPieces(sized), solids = [];
      for (const piece of names.length ? names : [undefined]) {
        const built = await joinPiece(sized, piece).catch(error => { throw new Error(`${name}: ${error.message}`); });
        assert.equal(api.topology(built.mesh.positions).report.shells, 1, name);
        solids.push(built);
      }
      if (solids.length > 1) await assert.rejects(api.buildSolidGroup(solids.map(solidObject), Object.fromEntries(solids.map(item => [item.path, item.mesh])), "intersection"),
        undefined, `${name}: separate parts must not overlap`);
    }
  }
});

test("AI services are asked in their own format and the key travels only in a header", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    return Response.json(url.includes("googleapis") ? { candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: "gemini" }] } }] }
      : url.includes("anthropic") ? { content: [{ type: "text", text: "anthropic" }] } : { choices: [{ message: { content: "chat" } }] });
  };
  const image = { type: "image/png", data: "AAAA" };
  for (const [provider, expected, model] of [["gemini", "gemini", "gemini-x"], ["openrouter", "chat", "openrouter/free"],
    ["openai", "chat", "gpt-x"], ["anthropic", "anthropic", "claude-x"]])
    assert.equal(await api.askAi({ provider, key: "SECRET" }, model, "rules", "make a box", image, fetcher, AbortSignal.timeout(1000)), expected);
  for (const { url, init } of calls) {
    assert.match(url, /^https:/);
    assert.ok(!url.includes("SECRET") && !init.body.includes("SECRET"));
    assert.ok(JSON.stringify([...new Headers(init.headers)]).includes("SECRET"));
    assert.ok(init.body.includes("AAAA"));
  }
  assert.throws(() => api.aiAddress("http://example.com/v1"));
  assert.ok(api.aiAddress("http://localhost:11434/v1"));
});

const modelsReply = async () => Response.json({ data: [{ id: "one" }, { id: "two" }] });
const custom = { provider: "custom", key: "SECRET-KEY", address: "http://localhost:1/v1" };

test("saved AI keys are sealed, never returned, and forgotten on request", async t => {
  const path = join(await temporary(t), "ai.json");
  const secrets = { available: async () => true, seal: async text => Buffer.from([...text].reverse().join("")), open: async data => [...data.toString()].reverse().join("") };
  const service = new api.AiService(path, secrets, modelsReply);
  const settings = await service.connect(custom);
  assert.ok(!JSON.stringify(settings).includes("SECRET-KEY"));
  assert.ok(!(await readFile(path, "utf8")).includes("SECRET-KEY"));
  let used;
  const restarted = new api.AiService(path, secrets, async (_url, init) => {
    used = new Headers(init.headers).get("authorization");
    return Response.json({ choices: [{ message: { content: "{}" } }] });
  });
  await restarted.ask({ id: "1", instructions: "", text: "hi" });
  assert.equal(used, "Bearer SECRET-KEY");
  assert.deepEqual((await restarted.forget("custom")).connections, []);
  assert.ok(!(await readFile(path, "utf8")).includes("sealed"));
});

test("without a password store the AI key lasts only until the app closes", async t => {
  const path = join(await temporary(t), "ai.json");
  const secrets = { available: async () => false, seal: async () => assert.fail("must not be written"), open: async () => assert.fail() };
  const service = new api.AiService(path, secrets, modelsReply);
  assert.equal((await service.connect(custom)).connections[0].remembered, false);
  assert.ok(!(await readFile(path, "utf8")).includes("sealed"));
});

const codec = { encode: async project => ({ bytes: new TextEncoder().encode(JSON.stringify(project)), hash: "h" }),
  decode: async bytes => ({ project: JSON.parse(new TextDecoder().decode(bytes)), hash: "h" }) };

test("recovery offers the last copy after a crash and removes it once work is safe", async t => {
  const path = await temporary(t);
  const first = new api.RecoveryStore(path, codec);
  assert.equal(await first.pending(), null);
  assert.equal(await first.save({ title: "Vase" }, "vase.3dstudio"), true);
  const next = new api.RecoveryStore(path, codec);
  assert.equal(await next.save({ title: "Other" }), false, "an unanswered copy is never replaced");
  assert.equal((await next.pending()).title, "Vase");
  assert.deepEqual(await next.restore(), { title: "Vase" });
  await next.clear();
  assert.deepEqual(await readdir(path), []);
  assert.equal(await new api.RecoveryStore(path, codec).pending(), null);
});

test("a damaged recovery copy is set aside and new work is protected", async t => {
  const path = await temporary(t);
  await new api.RecoveryStore(path, codec).pending();
  await writeFile(join(path, "recovery.3dstudio"), "junk");
  await writeFile(join(path, "recovery.json"), JSON.stringify({ title: "Broken", savedAt: new Date().toISOString(), hash: "x" }));
  const store = new api.RecoveryStore(path, codec);
  assert.equal((await store.pending()).title, "Broken");
  await assert.rejects(store.restore(), /could not be opened/);
  assert.deepEqual(await readdir(path), ["recovery-damaged.3dstudio"]);
  assert.equal(await store.save({ title: "New" }), true);
});

test("the cost estimate adds material, time and design", () => {
  const rates = api.readRates({ currency: "INR", spoolPrice: 1200, powerWatts: 100, electricityPrice: 8, wearPerHour: 10,
    workPerHour: 200, designPerHour: 300, failurePercent: 10, profitPercent: 30, taxPercent: 18 });
  const estimate = api.estimateCost({ grams: 25, seconds: 7200 }, rates, { copies: 10, handsOnMinutes: 15, designMinutes: 60, otherCost: 0 });
  // 30 material + 1.6 electricity + 20 wear, 10% for failures, 50 hands-on work, 300 design over 10 copies
  assert.ok(Math.abs(estimate.each - (51.6 * 1.1 + 50 + 30)) < 1e-9);
  assert.ok(Math.abs(estimate.all - estimate.each * 10) < 1e-9);
  assert.ok(Math.abs(estimate.priceWithTax - estimate.each * 1.3 * 1.18) < 1e-9);
  assert.deepEqual(estimate.missing, []);
  assert.equal(api.estimateCost({ resinMl: 50 }, { ...api.emptyRates, currency: "INR", resinPrice: 2000 }, api.emptyJob).each, 100);
  assert.equal(api.estimateCost({ grams: 25 }, api.emptyRates, api.emptyJob), undefined, "no price, no invented total");
  assert.equal(api.readJob({ copies: 0 }).copies, 1);
  assert.equal(api.currencyForLocale("en-IN"), "INR");
});

test("a busy AI is asked again, then other free models are tried, without surprise costs", async () => {
  const models = ["gemini-3.8-flash", "gemini-4-argon", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-2.5-pro"]
    .map(id => ({ id, name: id }));
  const run = async (provider, chosen, statusOf) => {
    const asked = [];
    const fetcher = async (url, init) => {
      const id = provider === "gemini" ? /models\/([^:]+):/.exec(url)[1] : JSON.parse(init.body).model;
      asked.push(id);
      const status = statusOf(id, asked.length);
      return status === 200 ? Response.json({ candidates: [{ content: { parts: [{ text: "ok" }] } }], choices: [{ message: { content: "ok" } }] })
        : Response.json({ error: {} }, { status });
    };
    const result = await api.askAiPatiently({ provider, key: "k" }, chosen, models, "", "x", undefined, fetcher, AbortSignal.timeout(5000), async () => {})
      .catch(error => error);
    return { asked, result };
  };
  assert.deepEqual(api.backupAiModels("gemini", "gemini-3.8-flash", models), ["gemini-3.6-flash", "gemini-3.5-flash-lite"]);
  assert.deepEqual(api.backupAiModels("gemini", "gemini-4-argon", models), []);
  assert.deepEqual(await run("gemini", "gemini-3.8-flash", (_id, count) => count === 1 ? 503 : 200),
    { asked: ["gemini-3.8-flash", "gemini-3.8-flash"], result: { text: "ok", model: "gemini-3.8-flash" } });
  assert.equal((await run("gemini", "gemini-3.8-flash", id => id === "gemini-3.8-flash" ? 503 : 200)).result.model, "gemini-3.6-flash");
  assert.equal((await run("gemini", "gemini-3.8-flash", id => id.endsWith("lite") ? 200 : id.includes("3.6") ? 404 : 429)).result.model, "gemini-3.5-flash-lite");
  const down = await run("gemini", "gemini-3.8-flash", () => 503);
  assert.equal(down.asked.length, 7);
  assert.match(down.result.message, /too busy.*key is fine/);
  assert.match((await run("gemini", "gemini-3.8-flash", () => 429)).result.message, /free limit/);
  assert.deepEqual((await run("gemini", "gemini-3.8-flash", () => 403)).asked, ["gemini-3.8-flash"], "a refused key is not retried");
  assert.deepEqual((await run("openai", "gpt-x", () => 503)).asked, ["gpt-x", "gpt-x", "gpt-x"], "paid services keep the chosen model");
  assert.deepEqual((await run("openai", "gpt-x", () => 429)).asked, ["gpt-x"]);
});

test("the assembly view tells separate parts from the shapes of one printed piece", async () => {
  const id = () => randomUUID();
  const [base] = api.planObjects(api.readAiPlan(planOf()), "plate", plate, id);
  const lid = { ...base, id: id(), transform: { ...base.transform, translationMm: [110, 110, 30] } };
  const hole = { ...base, id: id(), name: "Hole", role: "hole" };
  const parts = api.showPieces([base, lid, hole, { ...base, id: id(), hidden: true }]);
  assert.equal(parts.kind, "parts");
  assert.deepEqual(parts.pieces.map(piece => piece.name), ["Block 1", "Block 2"]);
  const joined = api.readAiPlan({ ...api.aiExamples[0].plan });
  const members = api.planObjects(joined, "plate", plate, id);
  const built = await api.buildSolidGroup(members, {});
  const object = { ...base, id: "joined", source: { kind: "mesh", assetPath: "a", dimensionsMm: built.mesh.dimensionsMm },
    transform: { translationMm: built.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] }, group: { members, centerMm: built.centerMm } };
  const shapes = api.showPieces([object]);
  assert.equal(shapes.kind, "shapes");
  assert.equal(shapes.pieces.length, joined.parts.filter(part => !part.hole).length);
  assert.ok(shapes.pieces.every(piece => piece.cuts.length === joined.parts.filter(part => part.hole).length));
  assert.ok(shapes.pieces[0].object.transform.translationMm.every((value, axis) => Math.abs(value - members[0].transform.translationMm[axis]) < 1e-6));
  assert.equal(api.showPieces([object, lid]).kind, "parts", "a joined design beside another part is one part");
});

test("parts are added from the bottom up and never overlap when spread apart", () => {
  const box = (id, x, y, z, w, d, h) => ({ id, min: [x, y, z], max: [x + w, y + d, z + h] });
  const bounds = [box("lid", 0, 0, 40, 100, 60, 4), box("base", 0, 0, 0, 100, 60, 40), box("pin", 48, 28, 0, 4, 4, 44), box("foot", 0, 0, 0, 10, 10, 5), box("inner", 10, 10, 5, 80, 40, 30)];
  assert.deepEqual(api.assemblyOrder(bounds), ["base", "pin", "foot", "inner", "lid"]);
  const offsets = api.spreadOffsets(bounds);
  const moved = bounds.map(({ id, min, max }) => ({ min: min.map((v, i) => v + offsets.get(id)[i]), max: max.map((v, i) => v + offsets.get(id)[i]) }));
  moved.forEach((a, i) => moved.slice(i + 1).forEach(b =>
    assert.ok([0, 1, 2].some(axis => a.max[axis] <= b.min[axis] || b.max[axis] <= a.min[axis]))));
  assert.equal(api.realSize([180, 12.34, 100]), "18 cm × 12.3 mm × 10 cm");
});

const lidded = () => api.readAiPlan(structuredClone(api.aiExamples.find(({ id }) => id === "lidded-box").plan));
const boundsOf = async objects => objects.map(object => {
  const { dimensionsMm: size } = object.source, [x, y, z] = object.transform.translationMm;
  return { min: [x - size[0] / 2, y - size[1] / 2, z - size[2] / 2], max: [x + size[0] / 2, y + size[1] / 2, z + size[2] / 2] };
});

test("separate pieces are named, checked and kept apart", () => {
  const plan = lidded();
  assert.deepEqual(api.planPieces(plan), ["Box", "Lid"]);
  assert.deepEqual(plan.flip, ["Lid"]);
  assert.deepEqual(api.readAiPlan(JSON.parse(JSON.stringify(plan))), plan, "a saved design reads back unchanged");
  const parts = [box, { ...box, piece: "Lid" }];
  assert.throws(() => api.readAiPlan(planOf({ parts: [...parts, { ...box, piece: "Base" }] })), /name of the piece/);
  assert.throws(() => api.readAiPlan(planOf({ parts: [{ ...box, piece: "Base" }, { ...box, piece: "Lid", hole: true }] })), /at least one solid/);
  assert.deepEqual(api.planPieces(api.readAiPlan(planOf({ parts: [{ ...box, piece: "Only" }] }))), [], "one piece is an ordinary design");
});

test("parts lie side by side for printing and go back together exactly", async () => {
  const plan = lidded(), id = randomUUID(), names = api.planPieces(plan);
  const assembled = (await Promise.all(names.map(async name => ({ ...api.inAssembly(solidObject(await joinPiece(plan, name)), id, name), aiPlan: plan }))));
  const bounds = await boundsOf(assembled);
  const laid = api.layOutParts(assembled.map((object, index) => ({ object, bounds: bounds[index], flip: plan.flip.includes(object.name) })), plate);
  const flat = await boundsOf(laid);
  for (const { min, max } of flat) { assert.ok(Math.abs(min[2]) < 1e-6); assert.ok(min[0] >= 0 && max[0] <= plate[0] && min[1] >= 0 && max[1] <= plate[1]); }
  assert.ok(flat[0].max[0] < flat[1].min[0] || flat[0].max[1] < flat[1].min[1]);
  assert.deepEqual(laid[1].transform.rotation, [1, 0, 0, 0], "the lid prints upside down");
  const gap = objects => objects[1].transform.translationMm.map((value, axis) => value - objects[0].transform.translationMm[axis]);
  const together = api.assembleObjects(laid);
  gap(together).forEach((value, axis) => assert.ok(Math.abs(value - gap(assembled)[axis]) < 1e-6));
  assert.deepEqual(together[1].transform.rotation, [0, 0, 0, 1]);
  assert.equal(api.assembleObjects([laid[0]])[0], laid[0], "one part alone stays where it is");
  assert.equal(api.assembleObjects([...laid, { ...laid[1], id: "copy" }]).length, 2, "an extra copy is not a second lid");
  // The size sliders come back from either part, unless a shape was changed by hand.
  const saved = api.savedPlan(laid[1], laid, plate);
  assert.deepEqual(saved.plan, plan);
  assert.deepEqual(saved.ids, laid.map(object => object.id));
  assert.equal(api.savedPlan(laid[1], [laid[1]], plate), undefined, "the box is missing");
  const edited = structuredClone(laid);
  edited[0].group.members[0].source.parameters.widthMm += 5;
  assert.equal(api.savedPlan(edited[1], edited, plate), undefined);
});

test("a moved AI part keeps its sliders and its place", () => {
  const plan = api.readAiPlan(planOf({ parts: [{ ...box, at: ["w / 10", 0, 5] }] }));
  const [made] = api.planObjects(plan, "plate", plate, randomUUID);
  const move = (object, by) => ({ ...object, transform: { ...object.transform, translationMm: object.transform.translationMm.map((v, i) => v + by[i]) } });
  const first = api.savedPlan(move({ ...made, aiPlan: plan }, [12, -4, 0]), [], plate);
  assert.deepEqual(first.plan.parts[0].at, ["(w / 10) + 12", -4, 5]);
  assert.deepEqual(first.plan.sizes, plan.sizes);
  const again = api.savedPlan(move({ ...api.planObjects(first.plan, "plate", plate, randomUUID)[0], aiPlan: first.plan }, [3, 0, 0]), [], plate);
  assert.equal(again.plan.parts[0].at[0], "(w / 10) + 15", "moving again does not make the formula longer");
  assert.equal(api.savedPlan({ ...made, transform: { ...made.transform, scale: [2, 1, 1] }, aiPlan: plan }, [], plate), undefined);
});

test("prices, design time, sliders and assembly travel in the project file", async () => {
  const plate1 = randomUUID(), plan = lidded(), set = randomUUID();
  const built = await Promise.all(api.planPieces(plan).map(name => joinPiece(plan, name)));
  const reId = object => ({ ...object, plateId: plate1, group: { ...object.group, members: object.group.members.map(member => ({ ...member, plateId: plate1 })) } });
  const objects = built.map((item, index) => reId({ ...api.inAssembly(solidObject(item), set, api.planPieces(plan)[index]), aiPlan: plan }));
  const costing = { rates: api.readRates({ currency: "INR", spoolPrice: 1200, taxPercent: 18 }), job: api.readJob({ copies: 5 }), designSeconds: 900 };
  const project = { id: randomUUID(), title: "Box", createdAt: new Date().toISOString(), revision: 1, plate: { id: plate1, title: "Plate 1", sizeMm: [256, 256, 256] },
    design: { revision: 1, objects }, assets: built.map(item => ({ path: item.path, name: "part", bytes: item.bytes })), costing };
  const back = api.decodeProject(api.encodeProject(project, "0.7.7"));
  assert.deepEqual(back.costing, costing);
  assert.deepEqual(back.design.objects, objects);
  assert.throws(() => api.encodeProject({ ...project, design: { revision: 1, objects: [{ ...objects[0], aiPlan: { title: "x", sizes: [], parts: [] } }, objects[1]] } }, "0.7.7"));
  assert.equal(api.decodeProject(api.encodeProject({ ...project, costing: { rates: "junk", designSeconds: -4 } }, "0.7.7")).costing?.designSeconds, undefined);
});

test("downloaded slicer archives unpack exactly and cannot write outside their folder", async t => {
  const { zipSync, strToU8 } = await import("fflate");
  const path = await temporary(t), archive = join(path, "a.zip");
  const signal = new AbortController().signal, big = new Uint8Array(300_000).map((_, i) => i % 251);
  await writeFile(archive, zipSync({ "app/run.exe": big, "app/empty.txt": new Uint8Array(), "app/raw.bin": [strToU8("raw"), { level: 0 }] }));
  await api.unzip(archive, join(path, "out"), signal, 1e6);
  assert.deepEqual(new Uint8Array(await readFile(join(path, "out", "app", "run.exe"))), big);
  assert.equal(await readFile(join(path, "out", "app", "raw.bin"), "utf8"), "raw");
  await assert.rejects(api.unzip(archive, join(path, "small"), signal, 1000));
  await writeFile(archive, zipSync({ "../evil.txt": strToU8("x") }));
  await assert.rejects(api.unzip(archive, join(path, "bad"), signal, 1e6), /unsafe/);
  assert.ok(!(await readdir(path)).includes("evil.txt"));
});

test("printer settings that differ from the reviewed ones are refused", async t => {
  const path = join(await temporary(t), "presets");
  await assert.rejects(api.preparePresets(path, new AbortController().signal, async () => Response.json({ name: "changed" })), /fingerprints|missing/);
  await assert.rejects(readdir(path));
});
