import { build } from "esbuild";
import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, OrthographicCamera, PerspectiveCamera, Quaternion, Raycaster, TorusGeometry, Triangle, Vector2, Vector3 } from "three";
import { randomUUID } from "node:crypto";
import { unzipSync, zipSync } from "fflate";

const files = ["./src/create/asset-pattern.ts", "./src/create/component-links.ts", "./src/create/layout-guides.ts", "./src/create/linked-pattern.ts", "./src/create/face-sketch.ts", "./src/geometry/mesh-face.ts", "./src/create/design.ts", "./src/create/mesh-face-selection.ts", "./src/geometry/mesh-face-brush.ts", "./src/create/affine.ts", "./src/create/animation.ts", "./src/create/image-relief.ts", "./src/create/material-mass.ts", "./src/create/exploded-view.ts", "./src/interchange/turntable-video.ts", "./src/ui/viewport-scrollbars.ts", "./src/ui/viewport-camera.ts", "./src/create/strength.ts", "./src/create/mesh-pattern.ts", "./src/create/mesh-shell.ts", "./src/create/part-bundle.ts", "./src/create/sculpt.ts", "./src/interchange/svg.ts", "./src/interchange/svg-export.ts", "./src/create/appearance.ts", "./src/create/selection.ts", "./src/create/viewport-transform.ts", "./src/create/precision.ts", "./src/create/shape-presets.ts", "./src/create/starter-presets.ts", "./src/create/hinge.ts", "./src/create/history.ts", "./src/create/groups.ts", "./src/create/sketch.ts", "./src/create/sketch-placement.ts",
  "./src/create/parts.ts", "./src/create/revolve.ts", "./src/create/revolve-placement.ts",
  "./src/create/sweep.ts", "./src/create/sweep-placement.ts",
  "./src/create/loft.ts", "./src/create/loft-placement.ts", "./src/create/edge-treatment.ts", "./src/create/workplane.ts", "./src/create/face-workplane.ts", "./src/print/resin-hollowing.ts", "./src/geometry/mesh.ts",
  "./src/geometry/topology.ts", "./src/geometry/repair.ts", "./src/prepare/plate.ts",
  "./src/library/project.ts", "./src/library/zip.ts"];
const bundle = await build({
  stdin: { contents: files.map(path => `export * from ${JSON.stringify(path)};`).join("\n"), resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "esm",
});
const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`);
const ids = {
  project: "74bab477-ae24-426f-a4f2-ffe30955e232",
  plate: "bbf8e1dc-3aac-4c38-8d43-0b2deba71bf8",
  object: "a1939d2f-9f11-40aa-ba29-0365d2bc152a",
  original: "assets/251840f6-2c7f-4cd6-ade3-2b3152663d5c.stl",
  repaired: "assets/8d7d0092-cb34-4ba6-882d-1ca6d64dfc68.stl",
};
const project = () => api.newProject(ids.project, ids.plate, "2026-12-02T10:00:00Z");
const neutral = { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
const fixture = (width = 10, depth = 10, height = 10, missingTop = false) => {
  const node = api.createPrimitive("box", project(), ids.object);
  node.source.parameters = { widthMm: width, depthMm: depth, heightMm: height };
  const positions = api.parseStl(api.exportStl([{ ...node, transform: neutral }], {})).positions;
  if (!missingTop) return positions;
  const result = [];
  for (let i = 0; i < positions.length; i += 9) {
    if ([2, 5, 8].every(axis => positions[i + axis] === height / 2)) continue;
    result.push(...positions.subarray(i, i + 9));
  }
  return Float32Array.from(result);
};
function asMesh(positions, size = [10, 10, 10]) {
  return { positions, dimensionsMm: size };
}
function imported(path, size = [10, 10, 10]) {
  return { ...api.createPrimitive("box", project(), ids.object), source: {
    kind: "mesh", assetPath: path, dimensionsMm: size,
  }, transform: neutral };
}
function asStl(positions, object = imported(ids.original)) {
  return api.exportStl([object], { [object.source.assetPath]: asMesh(positions) });
}
function flipTriangle(vertices, index) {
  const output = new Float32Array(vertices);
  const from = index * 9 + 3;
  const corner = output.slice(from, from + 3);
  output.copyWithin(from, from + 3, from + 6);
  output.set(corner, from + 3);
  return output;
}

test("inspection distinguishes holes, duplicate and collapsed triangles, and inconsistent winding", () => {
  const missing = fixture(10, 10, 10, true);
  const report = api.topology(missing).report;
  assert.equal(report.boundaryEdges, 4);
  assert.equal(report.nonManifoldEdges, 0);
  assert.equal(report.shells, 1);
  const inverted = flipTriangle(fixture(), 0);
  const damaged = Float32Array.from([...inverted, ...inverted.slice(0, 9), ...Array(9).fill(0)]);
  const inspected = api.topology(damaged).report;
  assert.equal(inspected.duplicateFaces, 1);
  assert.equal(inspected.degenerateFaces, 1);
  assert.equal(inspected.windingConflicts, 3);
  const proposal = api.proposeRepair(damaged);
  assert.equal(proposal.changes.removed, 2);
  assert.equal(proposal.changes.reversed, 1);
  assert.equal(api.topology(proposal.positions).report.windingConflicts, 0);
  assert.deepEqual(api.parseStl(asStl(proposal.positions)).dimensionsMm, [10, 10, 10]);
});

test("repair closes a small planar opening without changing dimensions or input", () => {
  const source = fixture(10, 10, 10, true);
  const snapshot = source.slice();
  const result = api.proposeRepair(source);
  assert.equal(result.changes.closedHoles, 1);
  assert.equal(result.before.boundaryEdges, 4);
  assert.equal(result.after.boundaryEdges, 0);
  assert.equal(result.after.windingConflicts, 0);
  assert.deepEqual(result.centerShiftMm, [0, 0, 0]);
  assert.deepEqual(source, snapshot);
  assert.equal(api.proposeRepair(result.positions), null);
});

test("repair leaves large openings and multiply shared edges for manual review", () => {
  assert.equal(api.proposeRepair(fixture(50, 50, 10, true)), null);
  const cube = fixture();
  const changed = Float32Array.from([...cube, ...cube.slice(0, 6), 2, 3, 4]);
  assert.ok(api.topology(changed).report.nonManifoldEdges > 0);
  assert.equal(api.proposeRepair(changed), null);
});

test("plate fit uses rotated world geometry, flags height and placement, and undo restores the result", () => {
  const p = project();
  const node = api.createPrimitive("box", p, ids.object);
  node.source.parameters = { widthMm: 20, depthMm: 50, heightMm: 70 };
  const plate = [60, 60, 30];
  node.transform = { ...neutral, translationMm: [-10, 30, 50] };
  const fit = api.checkFit(node, plate);
  assert.deepEqual(fit.exceeds, [false, false, true]);
  assert.equal(fit.outside[0], true);
  assert.equal(fit.floatingMm, 15);
  const center = { ...node, transform: api.placeObject(node, plate, "center") };
  assert.equal(api.checkFit(center, plate).outside[0], false);
  const flat = { ...center, transform: api.placeObject(center, plate, "lay-flat") };
  const ready = api.checkFit(flat, [80, 80, 30]);
  const forSmaller = api.checkFit(flat, plate);
  assert.equal(forSmaller.exceeds.some(Boolean), true);
  assert.equal(ready.floatingMm, 0);
  const trulyFlat = { ...center, transform: api.placeObject(center, [80, 80, 30], "lay-flat") };
  assert.deepEqual(api.checkFit(trulyFlat, [80, 80, 30]).exceeds, [false, false, false]);
  const corner = { ...trulyFlat, transform: api.placeObject(trulyFlat, [80, 80, 30], "center") };
  assert.deepEqual(api.checkFit(corner, [80, 80, 30]).outside, [false, false, false]);
  let history = api.commit(api.initialHistory(p.design), { op: "insert", object: node });
  history = api.commit(history, { op: "plate-size", sizeMm: plate });
  history = api.commit(history, { op: "update", object: flat });
  assert.deepEqual(api.undo(history).current.objects[0], node);
  assert.deepEqual(api.undo(history).current.plateSizeMm, plate);
  assert.equal(api.undo(api.undo(history)).current.plateSizeMm, undefined);
  const huge = { ...node, source: { ...node.source, parameters: { widthMm: 20, depthMm: 100, heightMm: 1000 } },
    transform: { ...neutral, scale: [1, 1, 100] } };
  assert.throws(() => api.placeObject(huge, plate, "drop"), /too large/);
});

test("a repair is undoable and the archive retains both mesh assets from the repair", () => {
  const p = project();
  const input = imported(ids.original);
  const positions = fixture(10, 10, 10, true);
  const repaired = { ...input, source: {
    ...input.source, assetPath: ids.repaired, repairInputs: [ids.original],
  } };
  let history = api.commit(api.initialHistory(p.design), { op: "insert", object: input });
  history = api.commit(history, { op: "update", object: repaired });
  assert.equal(api.undo(history).current.objects[0].source.assetPath, ids.original);
  assert.equal(api.redo(api.undo(history)).current.objects[0].source.assetPath, ids.repaired);

  const original = asStl(positions);
  p.design = history.current;
  p.assets = [
    { path: ids.original, name: "Before", bytes: original },
    { path: ids.repaired, name: "After", bytes: asStl(api.proposeRepair(positions).positions, repaired) },
  ];
  const archive = api.encodeProject(p, "0.2.0");
  const entries = api.readZip(archive);
  const manifest = JSON.parse(new TextDecoder().decode(entries.get("manifest.json")));
  assert.equal(manifest.schemaVersion, 2);
  assert.deepEqual(api.decodeProject(archive).assets[0].bytes, original);
  assert.deepEqual(api.decodeProject(archive).design.objects[0].source.repairInputs, [ids.original]);
  const entriesWithoutOriginal = Object.fromEntries(entries);
  delete entriesWithoutOriginal[ids.original];
  assert.throws(() => api.decodeProject(zipSync(entriesWithoutOriginal)), /integrity/);
});

test("bundled worker verifies Booleans, extended repair, editable archives, and overhangs", async () => {
  let answer;
  globalThis.self = { postMessage(message) { answer = message; } };
  try {
    await import("../dist/geometry-worker.js");
    const positions = fixture(10, 10, 10, true);
    await self.onmessage({ data: { id: 1, op: "inspect", mesh: asMesh(positions) } });
    assert.equal(answer.value.report.boundaryEdges, 4);
    assert.equal(answer.value.issueEdges.opening.length, 24);
    await self.onmessage({ data: { id: 2, op: "repair", object: imported(ids.original), mesh: asMesh(positions) } });
    assert.ifError(answer.error);
    assert.equal(answer.value.after.manifold, "solid");
    assert.equal(answer.value.after.boundaryEdges, 0);
    assert.deepEqual(answer.value.mesh.dimensionsMm, [10, 10, 10]);

    const request = async data => {
      await self.onmessage({ data: { id: 3, ...data } });
      if (answer.error) throw new Error(answer.error);
      return answer.value;
    };
    const first = api.createPrimitive("box", project(), ids.object);
    first.source.parameters = { widthMm: 10, depthMm: 10, heightMm: 10 };
    first.transform.translationMm = [40, 40, 5];
    const toolId = "6323d947-628e-446d-93c8-b680f65383ee";
    const second = { ...first, id: toolId, name: "Cutter",
      transform: { ...first.transform, translationMm: [45, 40, 5] } };
    for (const [mode, volume] of [["union", 1500], ["difference", 500], ["intersection", 500]]) {
      const result = await request({ op: "boolean", mode, objects: [first, second], meshes: {} });
      assert.ok(Math.abs(result.volumeMm3 - volume) < 0.001, mode);
      const inputs = [ids.original, "assets/0ab3a455-6cff-481c-bc7d-4d18322df952.stl"];
      const object = { ...first, source: { kind: "mesh", assetPath: ids.repaired,
        dimensionsMm: result.mesh.dimensionsMm, constructionInputs: inputs },
        transform: { ...neutral, translationMm: result.centerMm } };
      const start = api.initialHistory({ revision: 0, objects: [first, second] });
      const built = api.commit(start, { op: "combine", object, toolId });
      assert.deepEqual(built.current.objects, [object]);
      assert.deepEqual(api.undo(built).current.objects, [first, second]);
      assert.deepEqual(api.redo(api.undo(built)).current.objects, [object]);
      const file = { ...project(), design: built.current, assets: [
        { path: ids.repaired, name: "Result", bytes: result.bytes },
        ...inputs.map((path, index) => ({ path, name: "Operand", bytes: result.operands[index] })),
      ] };
      const reopened = api.decodeProject(api.encodeProject(file, "0.5.4"));
      assert.deepEqual(reopened.design.objects[0], object);
      const loadedMesh = api.parseStl(reopened.assets.find(asset => asset.path === ids.repaired).bytes);
      const stl = api.exportStl(reopened.design.objects, { [ids.repaired]: loadedMesh });
      assert.deepEqual(stl, result.bytes, "world coordinates survive reopen and export");
    }
    const scaledCutter = { ...second, transform: { ...second.transform, translationMm: [45, 40, 5],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [1, 0.4, 1] } };
    const cut = await request({ op: "boolean", mode: "difference", objects: [first, scaledCutter], meshes: {} });
    assert.ok(Math.abs(cut.volumeMm3 - 800) < 0.001);
    const distant = { ...second, transform: { ...second.transform, translationMm: [80, 40, 5] } };
    await assert.rejects(request({ op: "boolean", mode: "intersection", objects: [first, distant], meshes: {} }), /no usable solid/);
    await assert.rejects(request({ op: "boolean", mode: "union", objects: [first, { ...imported(ids.original), id: toolId }],
      meshes: { [ids.original]: asMesh(positions) } }), /closed solid/);

    const sides = fixture(90, 65, 20, true);
    const twoHoles = Float32Array.from(Array.from({ length: sides.length / 9 }, (_, index) =>
      Array.from(sides.subarray(index * 9, index * 9 + 9))).filter(face =>
      ![2, 5, 8].every(axis => face[axis] === -10)).flat());
    const fixtureMesh = asMesh(twoHoles, [90, 65, 20]);
    assert.equal(await request({ op: "repair", object: imported(ids.original), mesh: fixtureMesh }), null);
    const extended = await request({ op: "repair", object: imported(ids.original), mesh: fixtureMesh, extended: true });
    assert.equal(extended.changes.closedHoles, 2);
    assert.equal(extended.after.manifold, "solid");
    assert.deepEqual(extended.mesh.dimensionsMm, [90, 65, 20]);
    const repairedAsset = { path: ids.repaired, name: "Repaired", bytes: extended.bytes };
    const originalBytes = api.exportStl([imported(ids.original)], { [ids.original]: fixtureMesh });
    const repairedNode = { ...imported(ids.original), source: { kind: "mesh", assetPath: ids.repaired,
      dimensionsMm: [90, 65, 20], repairInputs: [ids.original] } };
    const reopened = api.decodeProject(api.encodeProject({ ...project(), design: { revision: 1, objects: [repairedNode] },
      assets: [repairedAsset, { path: ids.original, name: "Original", bytes: originalBytes }] }, "0.5.4"));
    assert.deepEqual(reopened.assets.find(asset => asset.path === ids.original).bytes, originalBytes);

    const cylinder = api.createPrimitive("cylinder", project(), ids.object);
    const round = api.parseStl(api.exportStl([{ ...cylinder, transform: neutral }], {})).positions;
    const openRound = Float32Array.from(Array.from({ length: round.length / 9 }, (_, index) =>
      Array.from(round.subarray(index * 9, index * 9 + 9))).filter(face =>
      ![2, 5, 8].every(axis => Math.abs(face[axis] - 15) < 0.0001)).flat());
    assert.ok(api.topology(openRound).report.boundaryEdges > 48);
    const roundRepair = await request({ op: "repair", object: imported(ids.original), mesh: asMesh(openRound, [30, 30, 30]), extended: true });
    assert.equal(roundRepair.after.manifold, "solid");
    const bent = fixture(10, 10, 10, true);
    for (let i = 0; i < bent.length; i += 3) {
      if (bent[i] === 5 && bent[i + 1] === 5 && bent[i + 2] === 5) bent[i + 2] += 1;
    }
    assert.equal(await request({ op: "repair", object: imported(ids.original),
      mesh: asMesh(bent, [10, 10, 11]), extended: true }), null);

    const onBed = await request({ op: "overhang", object: first, angle: 45 });
    assert.equal(onBed.faces, 0);
    const lifted = { ...first, transform: { ...first.transform, translationMm: [40, 40, 10], scale: [2, 1, 1] } };
    const raised = await request({ op: "overhang", object: lifted, angle: 45 });
    assert.equal(raised.faces, 2);
    assert.equal(raised.areaMm2, 200);
    assert.equal(raised.outlines.length, 36);
  } finally { delete globalThis.self; }
});

test("editable mounting plate groups preserve child geometry, history, and closed export", async () => {
  let answer;
  globalThis.self = { postMessage(message) { answer = message; } };
  try {
    await import("../dist/geometry-worker.js?solid-group");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (answer.error) throw Error(answer.error);
      return answer.value;
    };
    const p = project();
    const buildObject = (primitive, size, translationMm) => {
      const object = api.createPrimitive(primitive, p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, transform: { ...neutral, translationMm },
        source: { ...object.source, parameters: { widthMm, depthMm, heightMm } } };
    };
    const body = buildObject("box", [60, 40, 5], [110, 110, 2.5]);
    const holes = [[90, 100, 2.5], [130, 100, 2.5], [110, 120, 2.5]]
      .map(point => api.setHole(buildObject("cylinder", [6, 6, 12], point), true));
    const members = [body, ...holes];
    const runGroup = objects => request({ op: "solid-group", objects, meshes: {} });
    const original = await runGroup(members);
    assert.deepEqual(original.mesh.dimensionsMm, [60, 40, 5]);
    const polygonArea = radius => 56 * radius ** 2 * Math.sin(2 * Math.PI / 56) / 2;
    assert.ok(Math.abs(original.volumeMm3 - (12000 - 15 * polygonArea(3))) < 0.01);
    assert.equal((await request({ op: "inspect", mesh: original.mesh })).report.manifold, "solid");
    await assert.rejects(() => runGroup(holes), /including at least one solid/);
    const removingEverything = api.setHole(buildObject("box", [80, 80, 20], [110, 110, 2.5]), true);
    await assert.rejects(() => runGroup([body, removingEverything]), /no usable solid/);

    const group = { id: randomUUID(), name: "Mounting plate", plateId: p.plate.id,
      source: { kind: "mesh", assetPath: ids.original, dimensionsMm: original.mesh.dimensionsMm },
      transform: { ...neutral, translationMm: original.centerMm },
      group: { members, centerMm: original.centerMm } };
    let history = api.initialHistory({ revision: 0, objects: members });
    history = api.commit(history, { op: "replace-objects", removeIds: members.map(member => member.id), objects: [group] });
    assert.deepEqual(api.undo(history).current.objects, members);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [group]);

    const turned = { ...group, transform: { translationMm: [132, 100, 5],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [2, 2, 2], mirroredX: true } };
    const world = api.memberOnPlate(turned, holes[0]);
    const roundTrip = api.memberInGroup(turned, world);
    assert.ok(roundTrip.transform.translationMm.every((value, i) => Math.abs(value - holes[0].transform.translationMm[i]) < 1e-8));
    assert.equal(world.transform.mirroredX, true);
    assert.ok(world.transform.scale.every(value => Math.abs(value - 2) < 1e-8));
    const largerHole = { ...holes[0], transform: { ...holes[0].transform, translationMm: [94, 100, 2.5], scale: [1.5, 1.5, 1] } };
    const updatedMembers = [body, largerHole, ...holes.slice(1)];
    const edited = await runGroup(updatedMembers);
    assert.ok(Math.abs(edited.volumeMm3 - (12000 - 5 * (polygonArea(4.5) + 2 * polygonArea(3)))) < 0.01);
    const updated = api.replaceGroupMesh(turned, updatedMembers, edited.centerMm, ids.repaired, edited.mesh.dimensionsMm);
    history = api.commit(history, { op: "update", object: updated });
    assert.deepEqual(api.undo(history).current.objects, [group]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [updated]);
    p.design = history.current;
    p.assets = [{ path: ids.repaired, name: "Mounting plate", bytes: edited.bytes }];
    const archive = api.encodeProject(p, "0.5.28");
    assert.equal(JSON.parse(new TextDecoder().decode(api.readZip(archive).get("manifest.json"))).schemaVersion, 16);
    const reopened = api.decodeProject(archive).design.objects[0];
    assert.deepEqual(reopened, updated);
    const expanded = reopened.group.members.map(member => api.memberOnPlate(reopened, member));
    history = api.commit(history, { op: "replace-objects", removeIds: [reopened.id], objects: expanded });
    assert.equal(api.solidObjects(history.current.objects).length, 1);
    assert.equal(history.current.objects.filter(object => object.role === "hole").length, 3);
    assert.deepEqual(api.undo(history).current.objects, [updated]);

    const exported = await request({ op: "export", objects: api.solidObjects([reopened, holes[0]]),
      meshes: { [ids.repaired]: edited.mesh } });
    const output = api.parseStl(exported);
    assert.deepEqual(output.dimensionsMm.map(Math.round), [80, 120, 10]);
    const report = (await request({ op: "inspect", mesh: output })).report;
    assert.equal(report.manifold, "solid");
    assert.equal(report.boundaryEdges, 0);
    assert.equal(report.shells, 1);
    assert.equal(api.objectAssetPaths(reopened).length, 1);
    for (const broken of [
      { ...updated, role: "hole" },
      { ...updated, group: { ...updated.group, members: [largerHole, ...holes.slice(1)] } },
      { ...updated, group: { ...updated.group, members: [updated, largerHole] } },
      { ...updated, transform: { ...updated.transform, scale: [2, 3, 2] } },
    ]) {
      assert.throws(() => api.encodeProject({ ...p, design: { ...p.design, objects: [broken] } }, "0.5.28"), /invalid design data/);
    }
  } finally { delete globalThis.self; }
});

test("an editable workplane sketch extrudes a bracket with precise cutouts and survives edit, reopen and export", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?sketch");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const sketch = { outline: { kind: "bracket", width: 60, length: 40, legX: 20, legY: 18 }, depth: 5,
      cutouts: [{ kind: "circle", center: [10, 30], diameter: 6 },
        { kind: "rectangle", center: [46, 9], width: 8, length: 5 }] };
    const object = api.placeDesignObject({
      id: randomUUID(), name: "Sketch bracket", plateId: p.plate.id,
      source: { kind: "extrusion", sketch }, transform: neutral,
    }, { kind: "workplane", point: [110, 110, 0] });
    const narrower = { ...sketch, outline: { ...sketch.outline, legX: 15 } };
    const beside = { ...sketch, cutouts: [{ ...sketch.cutouts[0], center: [60, 1] }] };
    assert.equal(api.sketchIssue(narrower), undefined);
    assert.match(api.sketchIssue(beside), /inside/);
    assert.match(api.sketchIssue({ ...sketch, cutouts: [sketch.cutouts[0], sketch.cutouts[0]] }), /apart/);
    assert.match(api.sketchIssue({ ...sketch, outline: { kind: "polygon", points: [[0, 0], [30, 30], [0, 30], [30, 0]] }, cutouts: [] }), /crossing/);
    const polygon = { outline: { kind: "polygon", points: [[0, 0], [0, 15], [10, 24], [30, 20], [25, 0]] }, depth: 5, cutouts: [] };
    assert.equal(api.sketchIssue(polygon), undefined);
    const edited = api.changeExtrudedSketch(object, { ...sketch, outline: { ...sketch.outline, width: 64 }, depth: 7 });
    assert.deepEqual(edited.transform.translationMm, [112, 110, 3.5]);
    assert.deepEqual(api.localDimensions(edited), [64, 40, 7]);
    assert.notEqual(api.resinSourceKey(object.source), api.resinSourceKey(edited.source));
    assert.ok(api.resinSourceKey(edited.source).length < 180);
    let history = api.commit(api.initialHistory(p.design), { op: "insert", object });
    history = api.commit(history, { op: "update", object: edited });
    assert.equal(api.undo(history).current.objects[0].source.sketch.depth, 5);
    assert.equal(api.redo(api.undo(history)).current.objects[0].source.sketch.depth, 7);
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.29");
    const manifest = JSON.parse(new TextDecoder().decode(api.readZip(saved).get("manifest.json")));
    assert.equal(manifest.schemaVersion, 17);
    const reopened = api.decodeProject(saved).design.objects[0];
    assert.deepEqual(reopened, edited);
    assert.throws(() => api.encodeProject({ ...p, design: { ...p.design,
      objects: [{ ...object, source: { kind: "extrusion", sketch: beside } }] } }, "0.5.29"), /invalid design data/);

    const face = api.makeFaceWorkplane([135, 70, 40], [1, 0, 0], [1, 0, 0], [0, 1, 0], 60);
    const vertical = api.placeDesignObject({ ...object, source: { kind: "extrusion", sketch: polygon } },
      { kind: "face-workplane", point: face.origin, outward: face.outward, rotation: face.rotation });
    const next = api.changeExtrudedSketch(vertical, { ...polygon, depth: 8 });
    assert.equal(next.transform.translationMm[0], 139);
    const mirrored = { ...reopened, transform: { ...reopened.transform, mirroredX: true } };
    for (const candidate of [reopened, mirrored, vertical, next]) {
      const stl = await request({ op: "export", objects: [candidate], meshes: {} });
      const mesh = api.parseStl(stl);
      const report = (await request({ op: "inspect", mesh })).report;
      assert.equal(report.manifold, "solid");
      assert.equal(report.shells, 1);
      const file = await request({ op: "export-3mf", objects: [candidate], meshes: {} });
      assert.ok(unzipSync(file)["3D/3dmodel.model"]);
    }
    const fit = api.checkFit(reopened, p.plate.sizeMm);
    assert.deepEqual(fit.min, [80, 90, 0]);
    assert.deepEqual(fit.max, [144, 130, 7]);
  } finally { delete globalThis.self; }
});

test("starter parts retain measured clearances and editable parameters across export and native reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?starter-parts");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const kinds = Object.keys(api.partCatalog);
    const parts = kinds.map((kind, i) => api.placeDesignObject({
      id: randomUUID(), name: api.partCatalog[kind].name, plateId: p.plate.id,
      source: { kind: "part", part: api.defaultPart(kind) }, transform: neutral,
    }, { kind: "workplane", point: [35 + i % 3 * 73, 45 + Math.floor(i / 3) * 65, 0] }));
    const [enclosure, lid, bracket] = parts;
    const copy = { ...enclosure, id: randomUUID(), source: { kind: "part", part: { ...enclosure.source.part,
      values: { ...enclosure.source.part.values, wall: 3, height: 22 } } } };
    assert.equal(enclosure.source.part.values.wall, 2);
    assert.equal(copy.source.part.values.wall, 3);
    assert.equal(api.defaultPart("enclosure").values.wall, 2);
    const invalid = { ...enclosure.source.part, values: { ...enclosure.source.part.values, wall: 23 } };
    assert.equal(api.isPart(invalid), false);
    assert.equal(api.isPart({ kind: "rod", values: { ...api.defaultPart("rod").values, length: 80 } }), false);

    const openedObjects = [...parts, copy];
    p.design = api.applyEdit(p.design, { op: "insert-many", objects: openedObjects });
    const archive = api.encodeProject(p, "0.5.30");
    assert.equal(JSON.parse(new TextDecoder().decode(api.readZip(archive).get("manifest.json"))).schemaVersion, 18);
    assert.deepEqual(api.decodeProject(archive).design.objects, openedObjects);
    for (const part of parts) {
      assert.equal(api.isPart(part.source.part), true);
      const stl = await request({ op: "export", objects: [part], meshes: {} });
      const mesh = api.parseStl(stl);
      const expected = api.localDimensions(part);
      assert.ok(mesh.dimensionsMm.every((dimension, i) => Math.abs(dimension - expected[i]) < 0.001), part.name);
      const { report } = await request({ op: "inspect", mesh });
      assert.equal(report.manifold, "solid", `${part.name} ${JSON.stringify(report)}`);
      assert.equal(report.shells, 1, part.name);
      const fit = api.checkFit(part, p.plate.sizeMm);
      assert.ok(Math.abs(fit.min[2]) < 0.000001, part.name);
    }

    function points(object) {
      const triangles = api.trianglePositions(object);
      return Array.from({ length: triangles.length / 3 }, (_, i) => Array.from(triangles.subarray(i * 3, i * 3 + 3)));
    }
    const bodyRim = points(enclosure).filter(([x, y, z]) => z === 10 && Math.abs(y) === 19);
    assert.ok(bodyRim.length > 0);
    assert.ok(bodyRim.every(([x]) => Math.abs(x) === 28));
    const floor = points(enclosure).filter(([x, y]) => x === 0 && y === 0);
    assert.deepEqual([...new Set(floor.map(v => v[2]))].sort((a, b) => a - b), [-10, -8]);
    const lip = points(lid).filter(([x, y, z]) => z === 2.25 && x && y);
    assert.ok(lip.length > 0);
    assert.ok(lip.every(([x, y]) => Math.abs(x) === 27.75 && Math.abs(y) === 18.75));
    assert.equal(28 - 27.75, lid.source.part.values.clearance);
    assert.equal(api.bracketSketch(bracket.source.part).cutouts.length, 2);
    const output = await request({ op: "export-3mf", objects: parts, meshes: {} });
    const xml = new TextDecoder().decode(unzipSync(output)["3D/3dmodel.model"]);
    assert.equal([...xml.matchAll(/<item /g)].length, parts.length);
  } finally { delete globalThis.self; }
});

test("full and partial revolved profiles retain dimensions, undo, native source and closed exports", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?revolve");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const revolve = api.defaultRevolve();
    const neutralObject = { id: randomUUID(), name: "Stepped bushing", plateId: p.plate.id,
      source: { kind: "revolve", revolve }, transform: neutral };
    const full = api.placeDesignObject(neutralObject, { kind: "workplane", point: [110, 110, 0] });
    const section = api.changeRevolvedProfile(full, { ...revolve, sweep: 90 });
    assert.deepEqual(api.localDimensions(full), [38, 38, 20]);
    assert.deepEqual(api.localDimensions(section), [19, 19, 20]);
    assert.deepEqual(section.transform.translationMm, [119.5, 119.5, 10]);
    const reverseAxis = { profile: [[0, 0], [12, 0], [9, 18], [0, 18]].reverse(), sweep: 240 };
    const solidSector = { ...full, source: { kind: "revolve", revolve: reverseAxis } };
    const solidRound = { ...full, source: { kind: "revolve", revolve: { ...reverseAxis, sweep: 360 } } };
    assert.match(api.revolveIssue({ ...revolve, sweep: 4 }), /angle/);
    assert.match(api.revolveIssue({ ...revolve, profile: [[0, 0], [15, 4], [3, 12]] }), /axis/);
    assert.match(api.revolveIssue({ ...revolve, profile: [[0, 0], [12, 18], [12, 0], [0, 18]] }), /crossing/);

    let history = api.commit(api.initialHistory(p.design), { op: "insert", object: full });
    history = api.commit(history, { op: "update", object: section });
    assert.deepEqual(api.undo(history).current.objects, [full]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [section]);
    p.design = history.current;
    const archive = api.encodeProject(p, "0.5.31");
    assert.equal(JSON.parse(new TextDecoder().decode(api.readZip(archive).get("manifest.json"))).schemaVersion, 19);
    const reopened = api.decodeProject(archive).design.objects[0];
    assert.deepEqual(reopened, section);
    const mirror = { ...reopened, transform: { ...reopened.transform, mirroredX: true } };
    for (const candidate of [full, reopened, mirror, solidSector, solidRound]) {
      const stl = await request({ op: "export", objects: [candidate], meshes: {} });
      const mesh = api.parseStl(stl);
      const { report } = await request({ op: "inspect", mesh });
      assert.equal(report.manifold, "solid", JSON.stringify(report));
      assert.equal(report.shells, 1);
      const bounds = api.localDimensions(candidate);
      assert.ok(mesh.dimensionsMm.every((value, axis) => Math.abs(value - bounds[axis]) < 0.0001));
      const result = await request({ op: "export-3mf", objects: [candidate], meshes: {} });
      assert.ok(unzipSync(result)["3D/3dmodel.model"]);
    }
    const fit = api.checkFit(reopened, p.plate.sizeMm);
    assert.deepEqual(fit.min, [110, 110, 0]);
    assert.deepEqual(fit.max, [129, 129, 20]);
  } finally { delete globalThis.self; }
});

test("sweeps preserve editable paths and generate closed solid and hollow profiles", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?sweep");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const sweep = api.defaultSweep();
    const model = api.placeDesignObject({ id: randomUUID(), name: "Sweep elbow", plateId: p.plate.id,
      source: { kind: "sweep", sweep }, transform: neutral }, { kind: "workplane", point: [110, 110, 0] });
    assert.deepEqual(api.localDimensions(model), [53, 40, 10]);
    const widened = { ...sweep, path: [[0, 0], [60, 0], [60, 35]], width: 12, height: 12, wall: 1.5 };
    const edited = api.changeSweptProfile(model, widened);
    assert.deepEqual(api.localDimensions(edited), [66, 41, 12]);
    assert.deepEqual(edited.transform.translationMm, [116.5, 109.5, 6]);
    const fit = api.checkFit(edited, p.plate.sizeMm);
    assert.deepEqual(fit.min, [83.5, 89, 0]);
    assert.deepEqual(fit.max, [149.5, 130, 12]);
    assert.match(api.sweepIssue({ ...sweep, radius: 4 }), /greater/);
    assert.match(api.sweepIssue({ ...sweep, path: [[0, 0], [8, 0], [8, 48]] }), /longer/);
    assert.match(api.sweepIssue({ ...sweep, path: [[0, 0], [40, 40], [0, 40], [40, 0]], radius: 7 }), /crossing/);
    assert.match(api.sweepIssue({ ...sweep, wall: 5 }), /opening/);
    assert.equal(api.isSweep({ ...sweep, path: [null, [1, 2]] }), false);

    let history = api.commit(api.initialHistory(p.design), { op: "insert", object: model });
    history = api.commit(history, { op: "update", object: edited });
    assert.deepEqual(api.undo(history).current.objects, [model]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [edited]);
    p.design = history.current;
    const archive = api.encodeProject(p, "0.5.32");
    assert.equal(JSON.parse(new TextDecoder().decode(api.readZip(archive).get("manifest.json"))).schemaVersion, 20);
    const reopened = api.decodeProject(archive).design.objects[0];
    assert.deepEqual(reopened, edited);
    const shape = (profile, path, wall) => ({ ...model, source: {
      kind: "sweep", sweep: { ...sweep, profile, height: profile === "circle" ? 10 : 6, wall, path },
    } });
    const twoBends = [[-40, 0], [0, 0], [0, 36], [44, 36]];
    const straight = shape("rectangle", [[0, 0], [40, 0]], 0);
    const rectangularTube = shape("rectangle", twoBends, 1.25);
    const circularBar = shape("circle", [[0, 0], [35, 35]], 0);
    const mirrored = { ...reopened, transform: { ...reopened.transform, mirroredX: true } };
    const face = api.makeFaceWorkplane([130, 90, 30], [1, 0, 0], [1, 0, 0], [0, 1, 0], 60);
    const vertical = api.placeDesignObject(model, { kind: "face-workplane", point: face.origin,
      outward: face.outward, rotation: face.rotation });
    assert.equal(api.checkFit(vertical, p.plate.sizeMm).min[0], 130);
    for (const candidate of [model, reopened, straight, rectangularTube, circularBar, mirrored, vertical]) {
      const bytes = await request({ op: "export", objects: [candidate], meshes: {} });
      const mesh = api.parseStl(bytes);
      const { report } = await request({ op: "inspect", mesh });
      assert.equal(report.manifold, "solid", JSON.stringify(report));
      assert.equal(report.shells, 1);
      const expected = api.checkFit(candidate, p.plate.sizeMm).size;
      assert.ok(mesh.dimensionsMm.every((dimension, i) => Math.abs(dimension - expected[i]) < 0.0001));
      const xml = await request({ op: "export-3mf", objects: [candidate], meshes: {} });
      assert.ok(unzipSync(xml)["3D/3dmodel.model"]);
    }
  } finally { delete globalThis.self; }
});

test("lofts preserve editable sections, shared placement and closed solid and hollow exports", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?loft");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const loft = api.defaultLoft();
    const model = api.placeDesignObject({ id: randomUUID(), name: "Offset transition", plateId: p.plate.id,
      source: { kind: "loft", loft }, transform: neutral }, { kind: "workplane", point: [110, 110, 0] });
    assert.deepEqual(api.localDimensions(model), [50, 38, 36]);
    const changed = { wall: 2, sections: [
      loft.sections[0], { profile: "rectangle", center: [15, 0], z: 18, width: 30, depth: 26 },
      { profile: "circle", center: [30, 0], z: 42, width: 28, depth: 28 },
    ] };
    const edited = api.changeLoftSections(model, changed);
    assert.deepEqual(api.localDimensions(edited), [69, 38, 42]);
    assert.deepEqual(edited.transform.translationMm, [119.5, 110, 21]);
    assert.deepEqual(api.checkFit(edited, p.plate.sizeMm).min, [85, 91, 0]);
    assert.deepEqual(api.checkFit(edited, p.plate.sizeMm).max, [154, 129, 42]);
    assert.match(api.loftIssue({ ...loft, wall: 12 }), /too thick/);
    assert.match(api.loftIssue({ ...loft, sections: [loft.sections[0], { ...loft.sections[1], z: 0.2 }] }), /between/);
    assert.equal(api.isLoft({ ...loft, sections: [null, loft.sections[1]] }), false);
    assert.equal(api.isLoft({ ...loft, sections: [loft.sections[0], { ...loft.sections[1], depth: 12 }] }), false);

    let history = api.commit(api.initialHistory(p.design), { op: "insert", object: model });
    history = api.commit(history, { op: "update", object: edited });
    assert.deepEqual(api.undo(history).current.objects, [model]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [edited]);
    p.design = history.current;
    const archive = api.encodeProject(p, "0.5.33");
    assert.equal(JSON.parse(new TextDecoder().decode(api.readZip(archive).get("manifest.json"))).schemaVersion, 21);
    const reopened = api.decodeProject(archive).design.objects[0];
    assert.deepEqual(reopened, edited);
    const mirror = { ...reopened, transform: { ...reopened.transform, mirroredX: true } };
    const face = api.makeFaceWorkplane([130, 90, 30], [1, 0, 0], [1, 0, 0], [0, 1, 0], 60);
    const vertical = api.placeDesignObject(model, { kind: "face-workplane", point: face.origin,
      outward: face.outward, rotation: face.rotation });
    assert.equal(api.checkFit(vertical, p.plate.sizeMm).min[0], 130);
    for (const candidate of [model, reopened, mirror, vertical]) {
      const stl = await request({ op: "export", objects: [candidate], meshes: {} });
      const mesh = api.parseStl(stl);
      const { report } = await request({ op: "inspect", mesh });
      assert.equal(report.manifold, "solid", JSON.stringify(report));
      assert.equal(report.shells, 1);
      const expected = api.checkFit(candidate, p.plate.sizeMm).size;
      assert.ok(mesh.dimensionsMm.every((dimension, i) => Math.abs(dimension - expected[i]) < 0.0001));
      const threeMf = await request({ op: "export-3mf", objects: [candidate], meshes: {} });
      assert.ok(unzipSync(threeMf)["3D/3dmodel.model"]);
    }
  } finally { delete globalThis.self; }
});

test("selected parallel edges and tube rims retain editable chamfers and fillets", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?edge-treatment");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const stock = api.createPrimitive("box", p, randomUUID());
    const resized = { ...stock, transform: { ...stock.transform, scale: [40 / 34, 24 / 34, 16 / 26] } };
    const box = api.edgeEditableObject(resized, 20000);
    assert.deepEqual(api.localDimensions(box), [40, 24, 16]);
    assert.deepEqual(box.transform.translationMm, stock.transform.translationMm);
    const chamfer = { mode: "chamfer", sizeMm: 3, axis: 2, edges: [0, 2] };
    const fillet = { mode: "fillet", sizeMm: 4, axis: 1, edges: [1, 3] };
    const withEdges = (object, treatment) => ({ ...object, source: { ...object.source, edgeTreatment: treatment } });
    const chamfered = withEdges(box, chamfer);
    const filleted = withEdges(box, fillet);
    assert.deepEqual(api.treatedSection(box.source, chamfer).slice(0, 3), [[0, 3], [3, 0], [40, 0]]);
    const profile = api.treatedSection(box.source, fillet);
    assert.ok(profile.some(([x, y]) => Math.abs(Math.hypot(x - 12, y - 4) - 4) < 1e-9 && x > 12 && y < 4));
    const round = api.edgeEditableObject(api.createPrimitive("tube", p, randomUUID()), 20000);
    const inside = { mode: "fillet", sizeMm: 2, edges: [0, 3] };
    const roundedTube = withEdges(round, inside);
    const radial = api.treatedSection(round.source, inside);
    assert.ok(radial.some(([r, z]) => r === 11 && z === 0));
    assert.ok(radial.some(([r, z]) => r === 9 && z === 2));
    assert.ok(radial.some(([r, z]) => r === 15 && z === 0));
    assert.match(api.edgeTreatmentIssue(round.source, { mode: "fillet", sizeMm: 4, edges: [2, 3] }), /Reduce/);
    assert.match(api.edgeTreatmentIssue(box.source, { ...chamfer, edges: [1, 1] }), /Select/);
    assert.equal(api.edgeEditableObject({ ...round, transform: { ...round.transform, scale: [2, 1, 1] } }, 20000), undefined);
    const cylinder = api.edgeEditableObject(api.createPrimitive("cylinder", p, randomUUID()), 20000);
    const outside = withEdges(cylinder, { mode: "chamfer", sizeMm: 1.5, edges: [2] });
    const mirrored = { ...filleted, transform: { ...filleted.transform, mirroredX: true } };
    for (const candidate of [chamfered, filleted, roundedTube, outside, mirrored]) {
      const stl = await request({ op: "export", objects: [candidate], meshes: {} });
      const mesh = api.parseStl(stl);
      const { report } = await request({ op: "inspect", mesh });
      assert.equal(report.manifold, "solid", JSON.stringify(report));
      assert.equal(report.shells, 1);
      assert.deepEqual(mesh.dimensionsMm, api.localDimensions(candidate));
      const threeMf = await request({ op: "export-3mf", objects: [candidate], meshes: {} });
      assert.ok(unzipSync(threeMf)["3D/3dmodel.model"]);
    }

    let history = api.commit(api.initialHistory(p.design), { op: "insert", object: box });
    history = api.commit(history, { op: "update", object: chamfered });
    assert.deepEqual(api.undo(history).current.objects, [box]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [chamfered]);
    p.design = api.applyEdit(history.current, { op: "insert", object: roundedTube });
    const saved = api.encodeProject(p, "0.5.34");
    const manifest = JSON.parse(new TextDecoder().decode(api.readZip(saved).get("manifest.json")));
    assert.equal(manifest.schemaVersion, 22);
    assert.deepEqual(api.decodeProject(saved).design.objects, [chamfered, roundedTube]);
    assert.throws(() => api.encodeProject({ ...p, design: { ...p.design,
      objects: [withEdges(round, { mode: "chamfer", sizeMm: 20, edges: [3] })] } }, "0.5.34"), /invalid design data/);
  } finally { delete globalThis.self; }
});

test("design inspection measures transformed solids, bore sections and open meshes without changing exports", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?design-inspection");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const closeTo = (actual, expected, tolerance = 0.0001) =>
      assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
    const p = project();
    const box = api.createPrimitive("box", p, randomUUID());
    box.source.parameters = { widthMm: 20, depthMm: 30, heightMm: 40 };
    box.transform = { ...neutral, translationMm: [45, 60, 20] };
    const tube = api.createPrimitive("tube", p, randomUUID());
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 60 };
    tube.transform = { ...neutral, translationMm: [95, 60, 10] };
    p.design.objects = [box, tube];
    const archive = api.encodeProject(p, "0.5.35");
    const { design } = api.decodeProject(archive);
    const stl = { op: "export", objects: design.objects, meshes: {} };
    const threeMf = { ...stl, op: "export-3mf" };
    const modelXml = async () => unzipSync(await request(threeMf))["3D/3dmodel.model"];
    const initialStl = await request(stl), initialXml = await modelXml();
    const measure = (object, mesh) => request({ op: "measure-design", object, mesh });
    const section = (object, axis, offset, mesh) => request({ op: "section-design", object, axis, offset, mesh });
    const boxMetrics = await measure(box);
    assert.deepEqual(boxMetrics, {
      min: [35, 45, 0], max: [55, 75, 40], areaMm2: 5200, volumeMm3: 24000,
      centerOfMassMm: [45, 60, 20], volumeStatus: "verified",
    });
    const transformed = await measure({ ...box, transform: { ...box.transform, scale: [2, 1, 1],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], mirroredX: true } });
    transformed.max.forEach((value, i) => closeTo(value - transformed.min[i], [30, 40, 40][i]));
    closeTo(transformed.volumeMm3, 48000);
    closeTo(transformed.areaMm2, 8000);
    for (const z of [0, 20, 40]) {
      const cut = await section(box, 2, z);
      closeTo(cut.areaMm2, 600);
      closeTo(cut.lengthMm, 100);
      assert.equal(cut.loops, 1);
      for (let i = 2; i < cut.lines.length; i += 3) assert.equal(cut.lines[i], z);
    }
    closeTo((await section(box, 0, 45)).areaMm2, 1200);
    closeTo((await section(box, 1, 60)).areaMm2, 800);
    assert.equal((await section(box, 2, 41)).lines.length, 0);

    const ring = await section(tube, 2, 10);
    const ringArea = 32 * Math.sin(Math.PI / 32) * (15 ** 2 - 9 ** 2);
    assert.equal(ring.loops, 2);
    closeTo(ring.areaMm2, ringArea);
    closeTo(ring.lengthMm, 2 * 64 * Math.sin(Math.PI / 64) * (15 + 9));
    closeTo((await measure(tube)).volumeMm3, ringArea * 20, 0.01);

    const open = imported(ids.original);
    const openMesh = asMesh(fixture(10, 10, 10, true));
    const openMetrics = await measure(open, openMesh);
    assert.equal(openMetrics.volumeStatus, "open-or-invalid");
    assert.equal(openMetrics.volumeMm3, undefined);
    assert.equal(openMetrics.centerOfMassMm, undefined);
    closeTo(openMetrics.areaMm2, 500);
    const openCut = await section(open, 0, 0, openMesh);
    assert.equal(openCut.areaMm2, undefined);
    closeTo(openCut.lengthMm, 30);

    assert.deepEqual(p.design, design);
    assert.deepEqual(await request(stl), initialStl);
    assert.deepEqual(await modelXml(), initialXml);
    if (process.env.STUDIO_INSPECTION_EVIDENCE) {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_INSPECTION_EVIDENCE;
      await mkdir(folder, { recursive: true });
      await writeFile(`${folder}/box-and-bore.3dstudio`, archive);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        box: boxMetrics, tube: await measure(tube), openMesh: openMetrics,
        tubeSection: { areaMm2: ring.areaMm2, lengthMm: ring.lengthMm, loops: ring.loops },
        nativeReopenMatches: true, stlBytesMatch: true, threeMfModelXmlMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("splitting a verified solid caps both halves and preserves position, volume and undo", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?split-solid");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const closeTo = (actual, expected, tolerance = 0.0002) =>
      assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
    const p = project();
    const box = api.createPrimitive("box", p, ids.object);
    box.source.parameters = { widthMm: 20, depthMm: 30, heightMm: 40 };
    box.transform = { ...neutral, translationMm: [60, 60, 20],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [2, 1, 1], mirroredX: true };
    const split = (object, axis, offset, mesh) => request({ op: "split-solid", object, axis, offset, mesh });
    const parts = await split(box, 0, 54);
    assert.equal(parts.length, 2);
    assert.deepEqual(parts.map(part => part.centerMm), [[49.5, 60, 20], [64.5, 60, 20]]);
    assert.deepEqual(parts.map(part => part.mesh.dimensionsMm), [[9, 40, 40], [21, 40, 40]]);
    assert.deepEqual(parts.map(part => part.volumeMm3), [14400, 33600]);
    const tube = api.createPrimitive("tube", p, randomUUID());
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 60 };
    tube.transform = { ...neutral, translationMm: [110, 60, 10] };
    const ringParts = await split(tube, 2, 7);
    const tubeVolume = (await request({ op: "measure-design", object: tube })).volumeMm3;
    closeTo(ringParts[0].volumeMm3, tubeVolume * 7 / 20, 0.005);
    closeTo(ringParts[1].volumeMm3, tubeVolume * 13 / 20, 0.005);
    await assert.rejects(split(box, 0, 45), /material on both sides/);
    await assert.rejects(split(box, 0, 76), /material on both sides/);
    await assert.rejects(split(box, 3, 50), /valid section plane/);
    await assert.rejects(split(box, 0, NaN), /valid section plane/);
    await assert.rejects(split({ ...box, role: "hole" }, 0, 54), /Choose a solid/);
    await assert.rejects(split(imported(ids.original), 0, 0, asMesh(fixture(10, 10, 10, true))), /closed solid/);

    const original = api.applyEdit(p.design, { op: "insert-many", objects: [box, tube] });
    const sources = [box, box, tube, tube];
    const outputs = [...parts, ...ringParts];
    const replacement = outputs.map((part, index) => {
      const assetPath = `assets/${randomUUID()}.stl`;
      const name = `${sources[index].name} ${index % 2 ? "upper" : "lower"}`;
      p.assets.push({ path: assetPath, name: `${name}.stl`, bytes: part.bytes });
      return {
        id: index % 2 ? randomUUID() : sources[index].id, plateId: p.plate.id, name,
        source: { kind: "mesh", assetPath, dimensionsMm: part.mesh.dimensionsMm },
        transform: { ...neutral, translationMm: part.centerMm },
      };
    });
    let history = api.commit(api.initialHistory(original), {
      op: "replace-objects", removeIds: [box.id], objects: replacement.slice(0, 2),
    });
    assert.deepEqual(api.undo(history).current.objects, original.objects);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, history.current.objects);
    history = api.commit(history, { op: "replace-objects", removeIds: [tube.id], objects: replacement.slice(2) });
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.36");
    const reopened = api.decodeProject(saved);
    assert.deepEqual(reopened.design.objects, replacement);
    const meshes = Object.fromEntries(reopened.assets.map(asset => [asset.path, api.parseStl(asset.bytes)]));
    for (const object of reopened.design.objects) {
      const mesh = meshes[object.source.assetPath];
      assert.equal((await request({ op: "inspect", mesh })).report.manifold, "solid");
    }
    const boreCap = await request({ op: "section-design", object: replacement[2], axis: 2, offset: 7,
      mesh: meshes[replacement[2].source.assetPath] });
    assert.equal(boreCap.loops, 2);
    closeTo(boreCap.areaMm2, tubeVolume / 20, 0.002);
    const stl = await request({ op: "export", objects: replacement, meshes });
    const threeMf = await request({ op: "export-3mf", objects: replacement, meshes });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, 4);
    if (process.env.STUDIO_SPLIT_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_SPLIT_EVIDENCE;
      await writeFile(`${folder}/split-examples.3dstudio`, saved);
      await writeFile(`${folder}/split-examples.3mf`, threeMf);
      await writeFile(`${folder}/split-examples.stl`, stl);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        parts: outputs.map(({ centerMm, mesh, volumeMm3 }) => ({ centerMm, dimensionsMm: mesh.dimensionsMm, volumeMm3 })),
        boreCapLoops: boreCap.loops, boreCapAreaMm2: boreCap.areaMm2, nativeReopenMatches: true, allFourPartsClosed: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("separating disconnected solid shells preserves geometry and rejects unsafe shell layouts", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?separate-shells");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const shape = (size, x) => {
      const object = api.createPrimitive("box", p, randomUUID());
      object.source.parameters = { widthMm: size, depthMm: size, heightMm: size };
      object.transform = { ...neutral, translationMm: [x, 0, 0] };
      return object;
    };
    const bytes = api.exportStl([shape(20, 0), shape(10, 30), shape(6, 50)], {});
    const data = api.parseStl(bytes);
    const original = { ...imported(ids.original, data.dimensionsMm), name: "Combined solids",
      transform: { ...neutral, translationMm: [100, 100, 15], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
        scale: [1, 2, 1], mirroredX: true } };
    const separate = (mesh, capacity = 8) => request({ op: "separate-shells", object: original, mesh, capacity });
    const results = await separate(data);
    assert.deepEqual(results.map(item => item.centerMm), [[100, 121.5, 15], [100, 91.5, 15], [100, 71.5, 15]]);
    assert.deepEqual(results.map(item => item.mesh.dimensionsMm), [[40, 20, 20], [20, 10, 10], [12, 6, 6]]);
    results.forEach((item, index) => assert.ok(Math.abs(item.volumeMm3 - [16000, 2000, 432][index]) < 0.000001));
    await assert.rejects(separate(data, 2), /exceed the project’s object limit/);
    await assert.rejects(separate(asMesh(fixture())), /one connected solid/);
    await assert.rejects(separate(asMesh(fixture(10, 10, 10, true))), /must be a closed solid/);
    const interior = fixture(6, 6, 6);
    for (let index = 0; index < interior.length / 9; index++) {
      const offset = index * 9;
      const first = interior.slice(offset, offset + 3);
      interior.copyWithin(offset, offset + 3, offset + 6);
      interior.set(first, offset + 3);
    }
    const cavity = asMesh(Float32Array.from([...fixture(20, 20, 20), ...interior]), [20, 20, 20]);
    await assert.rejects(separate(cavity), /cavity|shells could not be verified/);
    const overlap = api.parseStl(api.exportStl([shape(20, 0), shape(10, 8)], {}));
    await assert.rejects(separate(overlap), /overlapping or nested solids/);

    p.assets = [{ path: ids.original, name: "Combined solids.stl", bytes }];
    p.design = api.applyEdit(p.design, { op: "insert", object: original });
    const before = api.encodeProject(p, "0.5.37");
    const outputs = results.map((part, index) => {
      const path = `assets/${randomUUID()}.stl`, name = `Combined solids · part ${index + 1}`;
      p.assets.push({ path, name: `${name}.stl`, bytes: part.bytes });
      return { ...original, name, id: index ? randomUUID() : original.id,
        source: { kind: "mesh", assetPath: path, dimensionsMm: part.mesh.dimensionsMm },
        transform: { ...neutral, translationMm: part.centerMm } };
    });
    const history = api.commit(api.initialHistory(p.design), { op: "replace-objects", removeIds: [original.id], objects: outputs });
    assert.deepEqual(api.undo(history).current.objects, [original]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, outputs);
    p.design = history.current;
    const after = api.encodeProject(p, "0.5.37");
    const reopened = api.decodeProject(after);
    assert.deepEqual(reopened.design.objects, outputs);
    const meshes = Object.fromEntries(reopened.assets.map(asset => [asset.path, api.parseStl(asset.bytes)]));
    for (const item of outputs) {
      const mesh = meshes[item.source.assetPath];
      const { report } = await request({ op: "inspect", mesh });
      assert.equal(report.manifold, "solid");
      assert.equal(report.shells, 1);
    }
    const stl = await request({ op: "export", objects: outputs, meshes });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 3);
    const threeMf = await request({ op: "export-3mf", objects: outputs, meshes });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, 3);
    if (process.env.STUDIO_SEPARATION_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_SEPARATION_EVIDENCE;
      await writeFile(`${folder}/combined.3dstudio`, before);
      await writeFile(`${folder}/separated.3dstudio`, after);
      await writeFile(`${folder}/separated.3mf`, threeMf);
      await writeFile(`${folder}/separated.stl`, stl);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        parts: results.map(({ centerMm, mesh, volumeMm3 }) => ({ centerMm, dimensionsMm: mesh.dimensionsMm, volumeMm3 })),
        allPartsClosed: true, exportedSTLShells: report.shells, exportedThreeMFItems: 3, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("lattice and perforation patterns keep geometry, placement and editable source across undo and reopen", async () => {
  const { Vector3, Ray } = await import("three");
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?mesh-pattern");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const block = api.createPrimitive("box", p, ids.object);
    block.name = "Lattice stock";
    block.source.parameters = { widthMm: 48, depthMm: 36, heightMm: 12 };
    block.transform = { ...neutral, translationMm: [65, 75, 6], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], mirroredX: true };
    const second = { ...block, id: randomUUID(), name: "Perforation stock",
      transform: { ...neutral, translationMm: [135, 75, 6] } };
    const lattice = api.defaultMeshPattern;
    const round = { ...lattice, kind: "perforation" };
    const payload = { op: "mesh-pattern", object: block };
    const gridded = await request({ ...payload, settings: lattice });
    const perforated = await request({ ...payload, object: second, settings: round });
    const circleArea = 48 / 2 * 4 ** 2 * Math.sin(2 * Math.PI / 48);
    assert.ok(Math.abs(gridded.volumeMm3 - 5376) < 0.001);
    assert.ok(Math.abs(perforated.volumeMm3 - (20736 - 12 * 12 * circleArea)) < 0.01);
    for (const result of [gridded, perforated]) {
      assert.deepEqual(result.mesh.dimensionsMm, [48, 36, 12]);
      const report = api.topology(result.mesh.positions).report;
      assert.equal(report.shells, 1);
      assert.equal(report.boundaryEdges, 0);
    }
    function through(mesh, axis, transverse) {
      const origin = new Vector3(...transverse), direction = new Vector3();
      origin.setComponent(axis, -50);
      direction.setComponent(axis, 1);
      const ray = new Ray(origin, direction);
      const vertices = [new Vector3(), new Vector3(), new Vector3()];
      const hit = new Vector3();
      for (let i = 0; i < mesh.positions.length; i += 9) {
        vertices.forEach((vertex, index) => vertex.fromArray(mesh.positions, i + index * 3));
        if (ray.intersectTriangle(...vertices, false, hit)) return false;
      }
      return true;
    }
    for (const [axis, point] of [[0, [0, 0, 0]], [1, [-6, 0, 0]], [2, [-6, 0, 0]]]) {
      assert.ok(through(gridded.mesh, axis, point));
    }
    assert.ok(!through(gridded.mesh, 2, [0, 6, 0]));
    assert.ok(through(perforated.mesh, 2, [-6, 0, 0]));
    assert.ok(!through(perforated.mesh, 0, [0, 0, 0]));
    const crossDrilled = await request({ ...payload, object: second, settings: { ...round, axis: 1 } });
    assert.ok(through(crossDrilled.mesh, 1, [-6, 0, 0]));
    assert.ok(!through(crossDrilled.mesh, 2, [0, 3, 0]));
    await assert.rejects(request({ ...payload, settings: { ...lattice, openingMm: 12 } }), /material between/);

    const start = api.applyEdit(p.design, { op: "insert-many", objects: [block, second] });
    const source = { path: ids.original, name: "Lattice source.stl", bytes: gridded.sourceBytes };
    const asset = { path: ids.repaired, name: "Lattice mesh.stl", bytes: gridded.bytes };
    const patterned = api.patternedObject(block, asset.path, gridded.mesh.dimensionsMm,
      { sourcePath: source.path, centerMm: gridded.centerMm, settings: lattice }, gridded.sourceCenterMm);
    assert.deepEqual(patterned.transform, block.transform);
    assert.deepEqual(api.objectAssetPaths(patterned), [asset.path, source.path]);
    const edited = api.commit(api.initialHistory(start), { op: "update", object: patterned });
    assert.deepEqual(api.undo(edited).current.objects, [block, second]);
    assert.deepEqual(api.redo(api.undo(edited)).current.objects, [patterned, second]);
    const archive = api.decodeProject(api.encodeProject({ ...p, design: edited.current, assets: [source, asset] }, "0.5.80"));
    assert.deepEqual(archive.design.objects, [patterned, second]);
    const bundle = api.collectPartBundle("Lattice", p.plate, archive.design, [block.id], archive.assets);
    const pasted = api.instantiatePartBundle(bundle, p.plate.id, randomUUID);
    assert.ok(pasted.assets.some(item => item.path === pasted.objects[0].source.meshPattern.sourcePath));
    assert.notEqual(pasted.objects[0].source.meshPattern.sourcePath, source.path);
    const reedited = await request({ ...payload, object: archive.design.objects[0],
      mesh: api.parseStl(archive.assets.find(item => item.path === source.path).bytes), settings: { ...lattice, openingMm: 6 } });
    assert.ok(reedited.volumeMm3 > gridded.volumeMm3);
    assert.equal(reedited.sourceBytes, undefined);
    if (process.env.STUDIO_MESH_PATTERN_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(`${process.env.STUDIO_MESH_PATTERN_EVIDENCE}/pattern-source.3dstudio`,
        api.encodeProject({ ...p, design: start }, "0.5.80"));
    }
  } finally { delete globalThis.self; }
});

test("remeshing retessellates a placed tube while preserving its bore, volume, undo and native archive", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?remesh");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const tube = api.createPrimitive("tube", p, ids.object);
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 60 };
    tube.transform = neutral;
    const bytes = api.exportStl([tube], {});
    const mesh = api.parseStl(bytes);
    const object = { ...imported(ids.original, mesh.dimensionsMm), transform: {
      ...neutral, translationMm: [70, 85, 10], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      scale: [1, 1.3, 1], mirroredX: true, shear: [0.1, 0, 0],
    } };
    const payload = { op: "remesh", object, mesh, targetMm: 4 };
    const before = await request({ op: "measure-design", object, mesh });
    const section = await request({ op: "section-design", object, mesh, axis: 2, offset: 10 });
    const remeshed = await request(payload);
    assert.ok(remeshed.afterTriangles > remeshed.beforeTriangles);
    assert.ok(remeshed.longestEdgeMm < 7, remeshed.longestEdgeMm);
    const revised = {
      ...object, source: { kind: "mesh", assetPath: ids.repaired, dimensionsMm: remeshed.mesh.dimensionsMm },
      transform: { ...object.transform, translationMm: remeshed.translationMm },
    };
    assert.deepEqual(revised.transform.rotation, object.transform.rotation);
    assert.deepEqual(revised.transform.scale, object.transform.scale);
    const result = await request({ op: "measure-design", object: revised, mesh: remeshed.mesh });
    const cut = await request({ op: "section-design", object: revised, mesh: remeshed.mesh, axis: 2, offset: 10 });
    assert.equal(result.volumeStatus, "verified");
    assert.equal(cut.loops, 2);
    assert.ok(Math.abs(cut.areaMm2 - section.areaMm2) < 0.001);
    assert.ok(Math.abs(result.volumeMm3 - before.volumeMm3) < 0.01);
    for (const key of ["min", "max"]) assert.ok(result[key].every((value, axis) => Math.abs(value - before[key][axis]) < 0.00002));
    const coarse = await request({ ...payload, object: revised, mesh: remeshed.mesh, targetMm: 100 });
    assert.ok(coarse.afterTriangles < remeshed.afterTriangles);
    await assert.rejects(request({ ...payload, targetMm: 0.1 }), /too many triangles/);
    await assert.rejects(request({ ...payload, mesh: asMesh(fixture(10, 10, 10, true)) }), /closed solid/);

    const design = api.applyEdit(p.design, { op: "insert", object });
    const applied = api.commit(api.initialHistory(design), { op: "update", object: revised });
    assert.deepEqual(api.undo(applied).current.objects, [object]);
    assert.deepEqual(api.redo(api.undo(applied)).current.objects, [revised]);
    const asset = { path: ids.repaired, name: "Remeshed tube.stl", bytes: remeshed.bytes };
    const reopened = api.decodeProject(api.encodeProject({ ...p, design: applied.current, assets: [asset] }, "0.5.79"));
    assert.deepEqual(reopened.design.objects, [revised]);
    assert.deepEqual(reopened.assets[0].bytes, remeshed.bytes);
  } finally { delete globalThis.self; }
});

test("mesh simplification reduces a thin tube while preserving its bore, placement and editable history", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?mesh-simplify");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const tube = api.createPrimitive("tube", p, ids.object);
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 90 };
    tube.transform = neutral;
    const sourceBytes = api.exportStl([tube], {});
    const mesh = api.parseStl(sourceBytes);
    const original = { ...imported(ids.original, mesh.dimensionsMm), name: "Thin tube",
      transform: { translationMm: [70, 85, 10], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
        scale: [1, 1.3, 1], mirroredX: true } };
    const simplify = (object, mesh, toleranceMm) => request({ op: "simplify-solid", object, mesh, toleranceMm });
    const tolerance = 0.25;
    const beforePositions = mesh.positions.slice();
    const result = await simplify(original, mesh, tolerance);
    assert.ok(result && result.afterTriangles < result.beforeTriangles);
    assert.deepEqual(mesh.positions, beforePositions);
    assert.ok(Math.abs(result.beforeVolumeMm3 - result.volumeMm3) / result.beforeVolumeMm3 < 0.03);
    assert.deepEqual(result.centerMm, [0, 0, 0]);
    const simplified = { ...original, source: { kind: "mesh", assetPath: ids.repaired, dimensionsMm: result.mesh.dimensionsMm } };
    const before = await request({ op: "measure-design", object: original, mesh });
    const after = await request({ op: "measure-design", object: simplified, mesh: result.mesh });
    assert.equal(before.volumeStatus, "verified");
    assert.equal(after.volumeStatus, "verified");
    assert.ok(Math.abs(after.volumeMm3 - result.volumeMm3) < 0.001);
    assert.ok(before.min.every((value, i) => Math.abs(value - after.min[i]) <= tolerance));
    assert.ok(before.max.every((value, i) => Math.abs(value - after.max[i]) <= tolerance));
    const section = await request({ op: "section-design", object: simplified, mesh: result.mesh, axis: 2, offset: 10 });
    assert.equal(section.loops, 2);
    assert.ok(section.areaMm2 > 160 && section.areaMm2 < 190);
    await assert.rejects(simplify({ ...original, transform: neutral }, mesh, 1), /change the mesh’s shells or holes/);
    await assert.rejects(simplify(original, mesh, Infinity), /tolerance from/);
    await assert.rejects(simplify(original, mesh, 1.001), /tolerance from/);
    await assert.rejects(simplify(original, asMesh(fixture(10, 10, 10, true)), tolerance), /requires a closed mesh/);
    assert.equal(await simplify(imported(ids.original), asMesh(fixture()), tolerance), null);

    p.assets = [{ path: ids.original, name: "Thin tube.stl", bytes: sourceBytes }];
    p.design = api.applyEdit(p.design, { op: "insert", object: original });
    const sourceProject = api.encodeProject(p, "0.5.38");
    const history = api.commit(api.initialHistory(p.design), { op: "update", object: simplified });
    assert.deepEqual(api.undo(history).current.objects, [original]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [simplified]);
    p.assets = [{ path: ids.repaired, name: "Thin tube simplified.stl", bytes: result.bytes }];
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.38");
    const reopened = api.decodeProject(saved);
    assert.deepEqual(reopened.design.objects, [simplified]);
    const meshes = { [ids.repaired]: api.parseStl(reopened.assets[0].bytes) };
    const stl = await request({ op: "export", objects: reopened.design.objects, meshes });
    const threeMf = await request({ op: "export-3mf", objects: reopened.design.objects, meshes });
    assert.equal(api.parseStl(stl).positions.length / 9, result.afterTriangles);
    assert.ok(unzipSync(threeMf)["3D/3dmodel.model"]);
    if (process.env.STUDIO_SIMPLIFY_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_SIMPLIFY_EVIDENCE;
      await writeFile(`${folder}/thin-tube-original.3dstudio`, sourceProject);
      await writeFile(`${folder}/thin-tube-simplified.3dstudio`, saved);
      await writeFile(`${folder}/thin-tube-simplified.stl`, stl);
      await writeFile(`${folder}/thin-tube-simplified.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        toleranceMm: tolerance, beforeTriangles: result.beforeTriangles, afterTriangles: result.afterTriangles,
        before, after, sectionAreaMm2: section.areaMm2, closedSectionLoops: section.loops, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("face-selected lay-flat aligns the picked surface and keeps the reversible design transform", async () => {
  const { Quaternion, Vector3 } = await import("three");
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?face-lay-flat");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = api.createPrimitive("box", p, ids.object);
    box.source.parameters = { widthMm: 20, depthMm: 30, heightMm: 40 };
    box.transform = { ...neutral, translationMm: [68, 80, 52], scale: [1.3, 0.8, 1.2], mirroredX: true,
      rotation: new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.67).toArray() };
    const face = (object, mesh, coefficient) => {
      const points = api.trianglePositions(object, mesh);
      const world = api.objectMatrix(object.transform);
      const corners = [];
      for (let i = 0; i < points.length; i += 9) {
        const triangle = [i, i + 3, i + 6].map(offset => new Vector3().fromArray(points, offset));
        if (triangle.every(coefficient)) { corners.push(...triangle.map(point => point.applyMatrix4(world))); break; }
      }
      assert.equal(corners.length, 3, "Expected a matching triangle");
      const [a, b, c] = corners;
      const outward = b.clone().sub(a).cross(c.clone().sub(a)).normalize().toArray();
      const point = a.clone().add(b).add(c).divideScalar(3).toArray();
      return { point, outward };
    };
    const place = (object, pick, mesh) => request({ op: "place-on-face", object, mesh, ...pick });
    const basePick = face(box, undefined, point => point.x === -10);
    const boxResult = { ...box, transform: await place(box, basePick) };
    assert.deepEqual(boxResult.transform.translationMm.slice(0, 2), box.transform.translationMm.slice(0, 2));
    assert.ok(boxResult.transform.mirroredX);
    assert.deepEqual(boxResult.transform.scale, box.transform.scale);
    const boxFit = api.checkFit(boxResult, p.plate.sizeMm);
    assert.ok(Math.abs(boxFit.min[2]) < 0.000001);
    assert.ok(Math.abs(boxFit.size[2] - 26) < 0.000001);
    const placedFace = face(boxResult, undefined, point => point.x === -10);
    assert.ok(Math.abs(placedFace.point[2]) < 0.000001);
    assert.ok(new Vector3(...placedFace.outward).distanceTo(new Vector3(0, 0, -1)) < 0.000001);

    const wedge = api.createPrimitive("wedge", p, randomUUID());
    wedge.source.parameters = { widthMm: 24, depthMm: 32, heightMm: 18 };
    wedge.transform = neutral;
    const wedgeBytes = api.exportStl([wedge], {});
    const mesh = api.parseStl(wedgeBytes);
    const importedWedge = { ...imported(ids.original, mesh.dimensionsMm), id: randomUUID(), name: "Imported wedge",
      transform: { ...box.transform, translationMm: [140, 125, 48] } };
    const rampCorners = new Set();
    for (let i = 0; i < mesh.positions.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map(delta => new Vector3().fromArray(mesh.positions, i + delta));
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (Math.abs(normal.z) > 0.05 && Math.abs(normal.z) < 0.95) {
        for (const point of [a, b, c]) rampCorners.add(point.toArray().join(","));
      }
    }
    const onRamp = point => rampCorners.has([-point.x, point.y, point.z].join(","));
    const rampPick = face(importedWedge, mesh, onRamp);
    const placedWedge = { ...importedWedge, transform: await place(importedWedge, rampPick, mesh) };
    const bottomRamp = face(placedWedge, mesh, onRamp);
    assert.ok(Math.abs(bottomRamp.point[2]) < 0.000001);
    assert.ok(new Vector3(...bottomRamp.outward).distanceTo(new Vector3(0, 0, -1)) < 0.000001);
    assert.equal(api.checkFit(placedWedge, p.plate.sizeMm, mesh).floatingMm, 0);

    const raised = [{ ...box, transform: neutral }, { ...box, transform: { ...neutral, translationMm: [35, 0, 8] } }];
    const shelf = api.parseStl(api.exportStl(raised, {}));
    const unsupported = imported(ids.original, shelf.dimensionsMm);
    await assert.rejects(place(unsupported, { point: [17.5, 0, -16], outward: [0, 0, -1] }, shelf), /cannot rest on the plate/);
    await assert.rejects(place(box, { point: basePick.point, outward: [0, 0, 0] }), /visible face/);
    await assert.rejects(place({ ...box, role: "hole" }, basePick), /solid object/);

    p.assets = [{ path: ids.original, name: "Imported wedge.stl", bytes: wedgeBytes }];
    p.design = api.applyEdit(p.design, { op: "insert-many", objects: [box, importedWedge] });
    const prior = api.encodeProject(p, "0.5.39");
    let history = api.commit(api.initialHistory(p.design), { op: "update", object: boxResult });
    assert.deepEqual(api.undo(history).current.objects, [box, importedWedge]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [boxResult, importedWedge]);
    history = api.commit(history, { op: "update", object: placedWedge });
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.39");
    const reopened = api.decodeProject(saved);
    assert.deepEqual(reopened.design.objects, [boxResult, placedWedge]);
    const meshes = { [ids.original]: mesh };
    const stl = await request({ op: "export", objects: reopened.design.objects, meshes });
    const threeMf = await request({ op: "export-3mf", objects: reopened.design.objects, meshes });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, 2);
    if (process.env.STUDIO_FACE_LAY_FLAT_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_FACE_LAY_FLAT_EVIDENCE;
      await writeFile(`${folder}/before-placement.3dstudio`, prior);
      await writeFile(`${folder}/after-placement.3dstudio`, saved);
      await writeFile(`${folder}/after-placement.stl`, stl);
      await writeFile(`${folder}/after-placement.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        boxFit, placedFace, bottomRamp, wedgeFit: api.checkFit(placedWedge, p.plate.sizeMm, mesh),
        stlSolid: true, threeMfItems: 2, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("sculpt strokes raise and lower a closed surface, undo as one edit, and retain the mesh on reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?sculpt-stroke");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = api.createPrimitive("box", p, ids.object);
    box.source.parameters = { widthMm: 20, depthMm: 20, heightMm: 20 };
    box.transform = { ...neutral, translationMm: [60, 75, 10], mirroredX: true, scale: [1.2, 1, 1] };
    const samples = [
      { point: [58, 75, 20], outward: [0, 0, 1] },
      { point: [62, 75, 20], outward: [0, 0, 1] },
    ];
    const payload = { op: "sculpt-solid", object: box, brush: { mode: "raise", radiusMm: 6, strength: 50 }, samples };
    const raised = await request(payload);
    const lowered = await request({ ...payload, brush: { ...payload.brush, mode: "lower" } });
    assert.ok(raised.volumeMm3 > 8000);
    assert.ok(lowered.volumeMm3 < 8000);
    assert.ok(raised.mesh.dimensionsMm[2] > 20);
    for (const result of [raised, lowered]) {
      assert.equal(api.topology(result.mesh.positions).report.boundaryEdges, 0);
    }
    const thin = { ...box, transform: { ...box.transform, scale: [1.2, 1, 0.02] } };
    await assert.rejects(request({
      ...payload, object: thin, brush: { ...payload.brush, mode: "lower" },
      samples: [{ point: [60, 75, 10.2], outward: [0, 0, 1] }],
    }), /another surface/);
    const opened = asMesh(fixture(10, 10, 10, true));
    await assert.rejects(request({ ...payload, object: imported(ids.original), mesh: opened }), /closed solid/);

    const asset = { path: ids.repaired, name: "Sculpted box.stl", bytes: raised.bytes };
    const sculpted = api.sculptedObject(box, asset.path, raised.mesh.dimensionsMm, raised.translationMm);
    const start = api.applyEdit(p.design, { op: "insert", object: box });
    const edited = api.commit(api.initialHistory(start), { op: "update", object: sculpted });
    assert.deepEqual(api.undo(edited).current.objects, [box]);
    assert.deepEqual(api.redo(api.undo(edited)).current.objects, [sculpted]);
    const reopened = api.decodeProject(api.encodeProject({ ...p, design: edited.current, assets: [asset] }, "0.5.78"));
    assert.deepEqual(reopened.design.objects, [sculpted]);
    assert.deepEqual(reopened.assets[0].bytes, asset.bytes);
    const loaded = api.parseStl(reopened.assets[0].bytes);
    const measured = await request({ op: "measure-design", object: reopened.design.objects[0], mesh: loaded });
    assert.equal(measured.volumeStatus, "verified");
    assert.ok(measured.volumeMm3 > 9600);
    assert.ok(Math.abs(measured.min[2]) < 0.000001);

    const top = [60, 83, 20];
    const second = await request({
      ...payload, object: sculpted, mesh: loaded, brush: { ...payload.brush, mode: "lower", strength: 20 },
      samples: [{ point: top, outward: [0, 0, 1] }],
    });
    const secondAsset = { path: `assets/${randomUUID()}.stl`, name: "Second stroke.stl", bytes: second.bytes };
    const afterSecond = api.sculptedObject(sculpted, secondAsset.path, second.mesh.dimensionsMm, second.translationMm);
    const editedAgain = api.commit(edited, { op: "update", object: afterSecond });
    assert.deepEqual(api.undo(editedAgain).current.objects, [sculpted]);
    const reopenedAgain = api.decodeProject(api.encodeProject({ ...p, design: editedAgain.current, assets: [secondAsset] }, "0.5.78"));
    assert.deepEqual(reopenedAgain.design.objects, [afterSecond]);
  } finally { delete globalThis.self; }
});

test("wall probe follows the picked face normal and stops at the first exit through solid material", async () => {
  const { Quaternion, Vector3 } = await import("three");
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?wall-thickness");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const closeTo = (actual, expected, epsilon = 0.00001) =>
      assert.ok(Math.abs(actual - expected) < epsilon, `Expected ${expected}, received ${actual}`);
    const probe = (object, entry, outward, mesh) => request({ op: "measure-wall", object, entry, outward, mesh });
    const p = project();
    const box = api.createPrimitive("box", p, ids.object);
    box.source.parameters = { widthMm: 20, depthMm: 30, heightMm: 40 };
    box.transform = { ...neutral, translationMm: [65, 60, 32], scale: [1.3, 0.8, 1.2], mirroredX: true,
      rotation: new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.64).toArray() };
    const boxMatrix = api.objectMatrix(box.transform);
    const boxEntry = new Vector3(-10, 3, 2).applyMatrix4(boxMatrix).toArray();
    const boxNormal = new Vector3(-1, 0, 0).applyQuaternion(new Quaternion(...box.transform.rotation)).toArray();
    const block = await probe(box, boxEntry, boxNormal);
    closeTo(block.distanceMm, 26);
    new Vector3(10, 3, 2).applyMatrix4(boxMatrix).toArray().forEach((value, i) => closeTo(block.exit[i], value));

    const tube = api.createPrimitive("tube", p, randomUUID());
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 60 };
    tube.transform = { ...neutral, translationMm: [115, 60, 10] };
    const angle = Math.PI / 64, cos = Math.cos(angle);
    const normal = [cos, Math.sin(angle), 0];
    const ringEntry = [115 + 15 * cos * normal[0], 60 + 15 * cos * normal[1], 11];
    const wall = await probe(tube, ringEntry, normal);
    closeTo(wall.distanceMm, 6 * cos);
    closeTo(Math.hypot(wall.exit[0] - 115, wall.exit[1] - 60), 9 * cos);
    const rim = await probe(tube, [127, 60, 20], [0, 0, 1]);
    closeTo(rim.distanceMm, 20);

    const two = api.parseStl(api.exportStl([
      { ...box, transform: neutral }, { ...box, transform: { ...neutral, translationMm: [35, 0, 0] } },
    ], {}));
    const multi = imported(ids.original, two.dimensionsMm);
    closeTo((await probe(multi, [-27.5, 2, 3], [-1, 0, 0], two)).distanceMm, 20);
    await assert.rejects(probe(multi, [0, 0, 0], [-1, 0, 0], two), /No clear wall thickness/);
    await assert.rejects(probe(box, boxEntry, boxNormal.map(value => -value)), /No clear wall thickness/);
    await assert.rejects(probe(box, boxEntry, [0, 0, 0]), /visible face/);
    await assert.rejects(probe(imported(ids.original), [0, 0, -5], [0, 0, -1], asMesh(fixture(10, 10, 10, true))),
      /verified closed mesh/);

    p.design = api.applyEdit(p.design, { op: "insert-many", objects: [box, tube] });
    const saved = api.encodeProject(p, "0.5.40");
    const reopened = api.decodeProject(saved);
    const exportStl = { op: "export", objects: reopened.design.objects, meshes: {} };
    const export3mf = { ...exportStl, op: "export-3mf" };
    const stl = await request(exportStl), threeMf = await request(export3mf);
    closeTo((await probe(reopened.design.objects[1], ringEntry, normal)).distanceMm, wall.distanceMm);
    assert.deepEqual(p.design, reopened.design);
    assert.deepEqual(await request(exportStl), stl);
    assert.deepEqual(unzipSync(await request(export3mf))["3D/3dmodel.model"], unzipSync(threeMf)["3D/3dmodel.model"]);
    if (process.env.STUDIO_WALL_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_WALL_EVIDENCE;
      await writeFile(`${folder}/wall-thickness-examples.3dstudio`, saved);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        mirroredScaledBox: block, tubeWall: wall, tubeRim: rim,
        firstExitOnDisconnectedMeshMm: 20, nativeReopenMatches: true, exportsMatch: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("exploded views separate grouped and loose solids on each axis and restore the original assembly", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?exploded-assembly");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const make = (kind, name, color, size, translationMm) => {
      const object = api.createPrimitive(kind, p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, name, color, source: { ...object.source, parameters: { widthMm, depthMm, heightMm } },
        transform: { ...neutral, translationMm } };
    };
    const base = make("box", "Red assembly base", "#c83d4c", [40, 28, 6], [90, 110, 3]);
    const post = make("box", "Blue assembly post", "#2465c5", [18, 22, 16], [90, 110, 14]);
    const hole = { ...make("cylinder", "Through bore", "#939393", [8, 8, 24], [90, 110, 11]), role: "hole" };
    const members = [base, post, hole];
    const union = await request({ op: "solid-group", objects: members, meshes: {} });
    const groupAsset = { path: `assets/${randomUUID()}.stl`, name: "Assembled bracket.stl", bytes: union.bytes };
    const group = { ...make("box", "Assembled bracket", "#68696f", [40, 28, 22], union.centerMm),
      source: { kind: "mesh", assetPath: groupAsset.path, dimensionsMm: union.mesh.dimensionsMm },
      group: { members, centerMm: union.centerMm } };
    group.transform.rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const spacer = make("cylinder", "Gold spacer", "#e9af25", [24, 24, 12], [139, 114, 6]);
    const hidden = { ...make("box", "Hidden reference", "#888888", [5, 5, 5], [70, 70, 2.5]), hidden: true };
    const assembled = [group, spacer, hidden];
    const snapshots = structuredClone(assembled);
    const parts = api.explodedSources(assembled);
    assert.equal(api.explodedPartCount(assembled), 3);
    assert.deepEqual(parts.map(part => part.name), [base.name, post.name, spacer.name]);
    assert.deepEqual(parts[0].transform, api.memberOnPlate(group, base).transform);
    assert.deepEqual(parts[1].transform, api.memberOnPlate(group, post).transform);
    assert.equal(parts[2], spacer);
    const bounds = parts.map(part => api.checkFit(part, p.plate.sizeMm));
    const axisChecks = [];
    for (const axis of [0, 1, 2]) {
      const layout = api.explosionLayout(bounds, axis);
      const full = api.explodeObjects(assembled, parts, layout.offsets, axis, 100);
      const half = api.explodeObjects(assembled, parts, layout.offsets, axis, 50);
      const reset = api.explodeObjects(assembled, parts, layout.offsets, axis, 0);
      assert.equal(reset, assembled);
      assert.deepEqual(reset, snapshots);
      full.forEach((object, i) => {
        const original = parts[i].transform;
        assert.deepEqual(object.transform.rotation, original.rotation);
        assert.deepEqual(object.transform.scale, original.scale);
        const displacement = object.transform.translationMm[axis] - original.translationMm[axis];
        assert.ok(Math.abs(displacement) > 0.001 || full.some((part, j) =>
          Math.abs(part.transform.translationMm[axis] - parts[j].transform.translationMm[axis]) > 0.001));
        assert.ok(Math.abs(half[i].transform.translationMm[axis] - original.translationMm[axis] - displacement / 2) < 1e-8);
        for (const index of [0, 1, 2].filter(index => index !== axis)) {
          assert.equal(object.transform.translationMm[index], original.translationMm[index]);
        }
      });
      const separated = full.map(part => api.checkFit(part, p.plate.sizeMm)).sort((a, b) => a.min[axis] - b.min[axis]);
      const gap = Math.min(...separated.slice(1).map((part, i) => part.min[axis] - separated[i].max[axis]));
      assert.ok(gap >= 3 - 1e-8);
      const originalMin = Math.min(...bounds.map(part => part.min[axis]));
      const originalMax = Math.max(...bounds.map(part => part.max[axis]));
      assert.ok(Math.abs((separated[0].min[axis] + separated.at(-1).max[axis]) - originalMin - originalMax) < 1e-8);
      axisChecks.push({ axis: "XYZ"[axis], gapMm: gap, offsets: parts.map(part => ({ part: part.name, mm: layout.offsets.get(part.id) })) });
    }
    assert.deepEqual(assembled, snapshots);
    p.design = api.applyEdit(p.design, { op: "insert-many", objects: assembled.slice(0, 2) });
    p.assets = [groupAsset];
    const bytes = api.encodeProject(p, "0.5.87");
    const reopened = api.decodeProject(bytes);
    assert.deepEqual(reopened.design, p.design);
    if (process.env.STUDIO_EXPLODED_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const dir = process.env.STUDIO_EXPLODED_EVIDENCE;
      await writeFile(`${dir}/assembly-fixture.3dstudio`, bytes);
      await writeFile(`${dir}/geometry-checks.json`, JSON.stringify({
        assembledPositions: assembled.slice(0, 2).map(part => ({ name: part.name, translationMm: part.transform.translationMm })),
        sourcePositions: parts.map(part => ({ name: part.name, translationMm: part.transform.translationMm })),
        axisChecks, zeroSpreadRestoresExactAssembly: true, sourceGeometryUnchanged: true, reopenedDesignMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("turntable schedules one full orbit and canvas scrollers can reach both ends of oversized content", async () => {
  assert.deepEqual(api.turntableFrame(0, 4), { angle: 0, timeMs: 0 });
  assert.deepEqual(api.turntableFrame(25, 4), { angle: 90, timeMs: 1000 });
  assert.deepEqual(api.turntableFrame(50, 4), { angle: 180, timeMs: 2000 });
  assert.deepEqual(api.turntableFrame(75, 4), { angle: 270, timeMs: 3000 });
  assert.deepEqual(api.turntableFrame(99, 4), { angle: 356.4, timeMs: 3960 });
  assert.deepEqual(api.turntableFrame(100, 4), { angle: 360, timeMs: 4000 });
  const packets = Array.from({ length: 100 }, (_, index) => ({
    ...api.turntableFrame(index, 4), key: index % 25 === 0, data: Uint8Array.of(1, 2, 3),
  }));
  const container = api.muxTurntable(packets, 4);
  assert.equal(api.isTurntableWebM(container), true);
  assert.equal(api.isTurntableWebM(container.subarray(1)), false);
  assert.throws(() => api.muxTurntable(packets.slice(1), 4), /complete turntable rotation/);
  assert.deepEqual(api.scrollRange(0, 220, 110, 260), { start: -20, width: 260, offset: 0 });
  assert.deepEqual(api.scrollRange(0, 220, 110, 60), { start: 0, width: 220, offset: 80 });
  assert.deepEqual(api.scrollRange(0, 220, 190, 60), { start: 0, width: 220, offset: 160 });
  assert.deepEqual(api.scrollRange(0, 220, 30, 60), { start: 0, width: 220, offset: 0 });

  if (process.env.STUDIO_TURNTABLE_EVIDENCE) {
    const p = project();
    const make = (kind, name, color, size, translationMm) => {
      const object = api.createPrimitive(kind, p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, name, color, source: { ...object.source, parameters: { widthMm, depthMm, heightMm } },
        transform: { ...neutral, translationMm } };
    };
    p.design = api.applyEdit(p.design, { op: "insert-many", objects: [
      make("box", "Tall red index", "#d13744", [18, 22, 32], [86, 114, 16]),
      make("wedge", "Blue ramp", "#2862bf", [28, 20, 15], [117, 97, 7.5]),
      make("cylinder", "Gold marker", "#e3b238", [15, 15, 12], [133, 127, 6]),
    ] });
    const { writeFile } = await import("node:fs/promises");
    const path = `${process.env.STUDIO_TURNTABLE_EVIDENCE}/turntable-fixture.3dstudio`;
    await writeFile(path, api.encodeProject(p, "0.5.86"));
  }
});

test("automatic packing respects spacing, locked parts and bundles and reopens with one editable layout", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?pack-design");
    const p = project();
    const makePart = (kind, name, size, position, extra = {}) => {
      const object = api.createPrimitive(kind, p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, name, source: { ...object.source, parameters: { widthMm, depthMm, heightMm } },
        transform: { ...neutral, translationMm: position }, ...extra };
    };
    const locked = makePart("box", "Locked stock", [36, 38, 10], [23, 24, 5], { locked: true });
    const box = makePart("box", "Beam stock", [40, 24, 12], [110, 110, 6]);
    const wedge = makePart("wedge", "Ramp", [32, 24, 16], [110, 110, 8]);
    wedge.transform.rotation = [0, 0, Math.sin(Math.PI / 12), Math.cos(Math.PI / 12)];
    const cylinder = makePart("cylinder", "Spacer", [32, 32, 10], [110, 110, 5]);
    const left = makePart("box", "Bundle left", [16, 18, 8], [98, 110, 4]);
    const right = makePart("box", "Bundle right", [16, 18, 8], [122, 110, 4]);
    const bundle = { id: randomUUID(), memberIds: [left.id, right.id] };
    const objects = [locked, box, wedge, cylinder, left, right];
    const settings = { spacingMm: 5, marginMm: 5, quarterTurns: true };
    const pack = async (input, bundles = [], selected, plate = p.plate.sizeMm, options = settings, diameter) => {
      await self.onmessage({ data: { id: 1, op: "pack-design", objects: input, bundles, selected, plate, settings: options, meshes: {}, diameter } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const placements = await pack(objects, [bundle]);
    assert.equal(placements.length, 5);
    assert.equal(placements.some(({ id }) => id === locked.id), false);
    const transformed = new Map(placements.map(item => [item.id, item.transform]));
    const updated = objects.map(object => ({
      ...object, transform: transformed.get(object.id) ?? object.transform,
    }));
    const packed = updated.filter((object, i) => object.transform !== objects[i].transform);
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.000001);
    const separation = (a, b) => Math.hypot(...[0, 1].map(axis =>
      Math.max(0, a.min[axis] - b.max[axis], b.min[axis] - a.max[axis])));
    assert.deepEqual(updated[0], locked);
    assert.deepEqual(updated.map(object => object.transform.translationMm[2]), objects.map(object => object.transform.translationMm[2]));
    const measured = updated.map(object => api.checkFit(object, p.plate.sizeMm));
    const minGap = Math.min(...measured.flatMap((a, i) => measured.slice(i + 1).map(b => separation(a, b))));
    assert.ok(minGap >= settings.spacingMm - 0.000001);
    assert.ok(measured.slice(1).every(report => [0, 1].every(axis =>
      report.min[axis] >= 5 - 0.000001 && report.max[axis] <= p.plate.sizeMm[axis] - 5 + 0.000001)));
    const [a, b] = updated.slice(-2);
    near(Math.hypot(...a.transform.translationMm.map((value, i) => value - b.transform.translationMm[i])), 24);
    assert.deepEqual(a.transform.rotation, b.transform.rotation);
    assert.deepEqual(await pack(objects, [bundle]), placements);
    const selected = await pack(objects, [bundle], [box.id]);
    assert.deepEqual(selected.map(item => item.id), [box.id]);
    const selectedBox = api.checkFit({ ...box, transform: selected[0].transform }, p.plate.sizeMm);
    assert.ok(objects.filter(other => other !== box).every(other => separation(selectedBox, api.checkFit(other, p.plate.sizeMm)) >= 5 - 0.000001));
    await assert.rejects(pack(objects, [bundle], [left.id]), /visible, unlocked/);

    const long = makePart("box", "Rotation required", [50, 25, 8], [70, 70, 4]);
    await assert.rejects(pack([long], [], undefined, [40, 65, 100], { ...settings, quarterTurns: false }), /No layout found/);
    const [turned] = await pack([long], [], undefined, [40, 65, 100]);
    const bounds = api.checkFit({ ...long, transform: turned.transform }, [40, 65, 100]);
    near(bounds.size[0], 25);
    near(bounds.size[1], 50);
    const [round] = await pack([long], [], undefined, [100, 100, 100], settings, 100);
    const roundBounds = api.checkFit({ ...long, transform: round.transform }, [100, 100, 100], undefined, 100);
    for (const x of [roundBounds.min[0], roundBounds.max[0]]) {
      for (const y of [roundBounds.min[1], roundBounds.max[1]]) assert.ok(Math.hypot(x - 50, y - 50) <= 45.000001);
    }
    await assert.rejects(pack(objects, [bundle], undefined, [10, 10, 100]), /edge margin leaves no room/);

    p.design = { ...api.applyEdit(p.design, { op: "insert-many", objects }), bundles: [bundle] };
    const source = api.encodeProject(p, "0.5.85");
    const history = api.commit(api.initialHistory(p.design), { op: "update-many", objects: packed });
    assert.deepEqual(api.undo(history).current.objects, p.design.objects);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, history.current.objects);
    const reopen = api.decodeProject(api.encodeProject({ ...p, design: history.current }, "0.5.85"));
    assert.deepEqual(reopen.design, history.current);
    if (process.env.STUDIO_PACKING_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_PACKING_EVIDENCE;
      await writeFile(`${folder}/packing-fixture.3dstudio`, source);
      await writeFile(`${folder}/geometry-checks.json`, JSON.stringify({
        minGap, settings, placements: updated.map((object, i) => ({
          name: object.name, transform: object.transform, footprint: measured[i],
        })),
        lockedUnchanged: true, roundMarginVerified: true, nativeArchiveReopenMatches: true, undoRedoMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("rectangular cantilever diagnostics match the known tip-load case on both transverse axes", async () => {
  const p = project();
  const stock = api.createPrimitive("box", p, ids.object);
  const beam = { ...stock, name: "Reference cantilever", source: { ...stock.source,
    parameters: { widthMm: 100, depthMm: 20, heightMm: 10 } },
    transform: { ...neutral, translationMm: [110, 110, 5] } };
  const stockSize = api.rectangularBeamDimensions(beam);
  assert.deepEqual(stockSize, [100, 20, 10]);
  const load = { forceN: 100, modulusMPa: 200000, yieldMPa: 250 };
  const section = api.cantileverSection(stockSize, 0, 2);
  const result = api.analyzeCantilever(section, load);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.000000001,
    `Expected ${expected}, received ${actual}`);
  assert.deepEqual(section, { spanMm: 100, widthMm: 20, depthMm: 10 });
  near(result.inertiaMm4, 5000 / 3);
  near(result.fixedMomentNmm, 10000);
  near(result.bendingMPa, 30);
  near(result.shearMPa, 0.75);
  near(result.tipDeflectionMm, 0.1);
  near(result.bendingYieldRatio, 25 / 3);

  const alternate = api.analyzeCantilever(api.cantileverSection(stockSize, 0, 1), load);
  near(alternate.bendingMPa, 15);
  near(alternate.shearMPa, 0.75);
  near(alternate.tipDeflectionMm, 0.025);
  near(alternate.bendingYieldRatio, 50 / 3);
  assert.ok(api.analyzeCantilever(section, { ...load, yieldMPa: 20 }).bendingYieldRatio < 1);
  assert.equal(api.analyzeCantilever(section, { ...load, yieldMPa: undefined }).bendingYieldRatio, undefined);
  assert.equal(api.analyzeCantilever(section, { ...load, forceN: 0 }), undefined);
  assert.equal(api.analyzeCantilever(section, { ...load, modulusMPa: Infinity }), undefined);
  assert.equal(api.analyzeCantilever(section, { ...load, yieldMPa: -1 }), undefined);
  assert.equal(api.analyzeCantilever(api.cantileverSection(stockSize, 0, 0), load), undefined);

  const posed = { ...beam, transform: { ...beam.transform, mirroredX: true, scale: [2, 0.5, 1.5],
    rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] } };
  const posedSize = api.rectangularBeamDimensions(posed);
  assert.deepEqual(posedSize, [200, 10, 15]);
  const scaled = api.analyzeCantilever(api.cantileverSection(posedSize, 0, 2), load);
  near(scaled.bendingMPa, 160 / 3);
  near(scaled.tipDeflectionMm, 64 / 135);
  assert.equal(api.rectangularBeamDimensions({ ...beam, role: "hole" }), undefined);
  assert.equal(api.rectangularBeamDimensions({ ...beam, transform: { ...beam.transform, shear: [0.1, 0, 0] } }), undefined);
  assert.equal(api.rectangularBeamDimensions({ ...beam, source: { ...beam.source, rounding: { radiusMm: 1, segments: 4 } } }), undefined);
  assert.equal(api.rectangularBeamDimensions(api.createPrimitive("wedge", p, randomUUID())), undefined);

  p.design = api.applyEdit(p.design, { op: "insert-many", objects: [beam] });
  const bytes = api.encodeProject(p, "0.5.84");
  const reopened = api.decodeProject(bytes);
  assert.deepEqual(reopened.design, p.design);
  assert.deepEqual(api.rectangularBeamDimensions(reopened.design.objects[0]), stockSize);
  if (process.env.STUDIO_STRENGTH_EVIDENCE) {
    const { writeFile } = await import("node:fs/promises");
    const folder = process.env.STUDIO_STRENGTH_EVIDENCE;
    await writeFile(`${folder}/cantilever-fixture.3dstudio`, bytes);
    await writeFile(`${folder}/load-case.json`, JSON.stringify({
      section, load, loadAlongZ: result, loadAlongY: alternate, scaledSection: posedSize, scaled,
      rejectsUnsupportedShapesAndInvalidInputs: true, reopenedGeometryMatches: true,
    }, null, 2) + "\n");
  }
});

test("center of mass follows symmetric and asymmetric solid volumes through mirroring, placement and reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?center-of-mass");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const near = (actual, expected, tolerance = 0.00001) =>
      assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
    const p = project();
    const primitive = (kind, name, dimensions, translationMm) => {
      const object = api.createPrimitive(kind, p, randomUUID());
      const [widthMm, depthMm, heightMm] = dimensions;
      return { ...object, name, source: { ...object.source, parameters: { widthMm, depthMm, heightMm } },
        transform: { ...neutral, translationMm } };
    };
    async function measure(object, expected, volume, mesh) {
      const result = await request({ op: "measure-design", object, mesh });
      assert.equal(result.volumeStatus, "verified");
      expected.forEach((value, i) => near(result.centerOfMassMm[i], value));
      near(result.volumeMm3, volume);
      return result;
    }

    const box = primitive("box", "Symmetric reference block", [20, 30, 40], [45, 60, 20]);
    const block = await measure(box, [45, 60, 20], 24000);

    const wedge = primitive("wedge", "Asymmetric reference wedge", [24, 32, 18], [130, 90, 9]);
    // The wedge cross-section has vertices (-12,-9), (12,-9), (12,9) in X/Z.
    const triangle = await measure(wedge, [134, 90, 6], 6912);
    const posed = { ...wedge, transform: { ...wedge.transform, mirroredX: true, translationMm: [5000, 6000, 18],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [1.5, 0.5, 2] } };
    const posedReading = await measure(posed, [5000, 5994, 12], 10368);

    const stock = primitive("box", "Plate", [40, 30, 20], [65, 130, 10]);
    const hole = { ...primitive("box", "Off-center through-cut", [10, 10, 24], [75, 134, 10]), role: "hole" };
    const cut = await request({ op: "solid-group", objects: [stock, hole], meshes: {} });
    const aperture = { ...imported(ids.original, cut.mesh.dimensionsMm),
      transform: { ...neutral, translationMm: cut.centerMm } };
    const boredReading = await measure(aperture, [(24000 * 65 - 2000 * 75) / 22000,
      (24000 * 130 - 2000 * 134) / 22000, 10], 22000, cut.mesh);

    const invalid = await request({ op: "measure-design", object: imported(ids.original),
      mesh: asMesh(fixture(10, 10, 10, true)) });
    assert.equal(invalid.volumeStatus, "open-or-invalid");
    assert.equal(invalid.centerOfMassMm, undefined);

    p.design = api.applyEdit(p.design, { op: "insert-many", objects: [box, wedge] });
    const bytes = api.encodeProject(p, "0.5.83");
    const reopened = api.decodeProject(bytes);
    assert.deepEqual(reopened.design, p.design);
    assert.deepEqual(await measure(reopened.design.objects[0], [45, 60, 20], 24000), block);
    assert.deepEqual(await measure(reopened.design.objects[1], [134, 90, 6], 6912), triangle);
    if (process.env.STUDIO_CENTER_OF_MASS_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_CENTER_OF_MASS_EVIDENCE;
      await writeFile(`${folder}/center-of-mass-fixture.3dstudio`, bytes);
      await writeFile(`${folder}/geometry-checks.json`, JSON.stringify({
        block, wedge: triangle, mirroredRotatedScaled: posedReading, offCenterThroughCut: boredReading,
        openMeshSuppressesCenterOfMass: true, reopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("clearance distinguishes known gaps, face and edge contact, and positive shared volume", async () => {
  const { Quaternion, Vector3 } = await import("three");
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?measure-clearance");
    const measure = async (objects, meshes = {}) => {
      await self.onmessage({ data: { id: 1, op: "measure-clearance", objects, meshes } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const makeBox = (name, x, y) => {
      const box = api.createPrimitive("box", p, randomUUID());
      return { ...box, name, source: { ...box.source, parameters: { widthMm: 20, depthMm: 20, heightMm: 20 } },
        transform: { ...neutral, translationMm: [x, y, 10] } };
    };
    const pairs = [
      [makeBox("Gap A", 35, 45), makeBox("Gap B", 56.25, 45)],
      [makeBox("Touch A", 35, 100), makeBox("Touch B", 55, 100)],
      [makeBox("Overlap A", 35, 155), makeBox("Overlap B", 53, 155)],
      [makeBox("Diagonal A", 125, 45), makeBox("Diagonal B", 148, 69)],
    ];
    const expected = [
      { kind: "separated", gapMm: 1.25 },
      { kind: "touching", gapMm: 0 },
      { kind: "overlapping", gapMm: 0, volumeMm3: 800 },
      { kind: "separated", gapMm: 5 },
    ];
    const near = (actual, value, tolerance = 0.00001) =>
      assert.ok(Math.abs(actual - value) < tolerance, `Expected ${value}, received ${actual}`);
    const actual = [];
    for (const [i, pair] of pairs.entries()) {
      const result = await measure(pair);
      actual.push(result);
      assert.equal(result.kind, expected[i].kind);
      near(result.gapMm, expected[i].gapMm);
      if (result.kind === "overlapping") near(result.volumeMm3, expected[i].volumeMm3);
    }
    const edge = await measure([makeBox("Edge A", 0, 0), makeBox("Edge B", 20, 20)]);
    const corner = makeBox("Corner B", 20, 20);
    corner.transform.translationMm[2] += 20;
    assert.deepEqual(edge, expected[1]);
    assert.deepEqual(await measure([makeBox("Corner A", 0, 0), corner]), expected[1]);
    const contained = makeBox("Contained", 35, 45);
    contained.transform.scale = [0.5, 0.5, 0.5];
    const containedReading = await measure([pairs[0][0], contained]);
    assert.equal(containedReading.kind, "overlapping");
    near(containedReading.volumeMm3, 1000);
    const closeGap = await measure([makeBox("Close A", 5000, 100), makeBox("Close B", 5020.0005, 100)]);
    assert.equal(closeGap.kind, "separated");
    near(closeGap.gapMm, 0.0005);

    const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.64);
    const turned = pairs[0].map((object, i) => ({
      ...object, transform: { ...object.transform, rotation: rotation.toArray(), mirroredX: i === 0,
        translationMm: new Vector3(i * 21.25, 0, 0).applyQuaternion(rotation).add(new Vector3(60, 60, 30)).toArray() },
    }));
    const turnedReading = await measure(turned);
    assert.equal(turnedReading.kind, "separated");
    near(turnedReading.gapMm, 1.25);
    const turnedContact = { ...turned[1], transform: { ...turned[1].transform,
      translationMm: new Vector3(20, 0, 0).applyQuaternion(rotation).add(new Vector3(60, 60, 30)).toArray() } };
    assert.deepEqual(await measure([turned[0], turnedContact]), expected[1]);


    const tube = api.createPrimitive("tube", p, randomUUID());
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 60 };
    tube.transform = { ...neutral, translationMm: [100, 100, 10] };
    const insert = api.createPrimitive("cylinder", p, randomUUID());
    insert.source.parameters = { widthMm: 14, depthMm: 14, heightMm: 20 };
    insert.transform = { ...neutral, translationMm: [100, 100, 10] };
    const bore = await measure([tube, insert]);
    assert.equal(bore.kind, "separated");
    near(bore.gapMm, 2 * Math.cos(Math.PI / 64), 0.012);

    const invalid = imported(ids.original);
    await assert.rejects(measure([pairs[0][0], invalid], { [ids.original]: asMesh(fixture(10, 10, 10, true)) }), /closed solid/);
    await assert.rejects(measure([pairs[0][0], { ...pairs[0][1], role: "hole" }]), /visible solids/);
    await assert.rejects(measure([pairs[0][0], pairs[0][0]]), /different visible solids/);

    p.design = api.applyEdit(p.design, { op: "insert-many", objects: pairs.flat() });
    const bytes = api.encodeProject(p, "0.5.82");
    const reopen = api.decodeProject(bytes);
    assert.deepEqual(reopen.design, p.design);
    for (const i of pairs.keys()) assert.deepEqual(await measure(reopen.design.objects.slice(i * 2, i * 2 + 2)), actual[i]);
    if (process.env.STUDIO_CLEARANCE_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_CLEARANCE_EVIDENCE;
      await writeFile(`${folder}/clearance-fixture.3dstudio`, bytes);
      await writeFile(`${folder}/geometry-checks.json`, JSON.stringify({
        measuredPairs: Object.fromEntries(pairs.map(([object], i) => [object.name, actual[i]])),
        edge, corner: expected[1], contained: containedReading, closeGap, rotatedMirrored: turnedReading, insideBore: bore,
        rejectsOpenMeshAndHoles: true, reopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("wall thickness maps measure the tube wall and rim and the three axes of a mirrored scaled box", async () => {
  const { Quaternion, Vector3 } = await import("three");
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?wall-thickness-map");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const map = (object, mesh) => request({ op: "wall-thickness-map", object, mesh });
    const closeTo = (actual, expected, epsilon = 0.00005) =>
      assert.ok(Math.abs(actual - expected) < epsilon, `Expected ${expected}, received ${actual}`);
    const p = project();
    const box = api.createPrimitive("box", p, ids.object);
    box.name = "Mirrored calibration block";
    box.source.parameters = { widthMm: 20, depthMm: 30, heightMm: 40 };
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.3);
    box.transform = { ...neutral, translationMm: [65, 60, 32], scale: [1.3, 0.8, 1.2], mirroredX: true,
      rotation: rotation.toArray() };
    const block = await map(box);
    assert.equal(block.unmeasured, 0);
    const positions = block.positions;
    const blockCounts = [0, 0, 0], blockSizes = [26, 24, 48];
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    const invRotation = rotation.clone().invert();
    block.distancesMm.forEach((distance, i) => {
      a.fromArray(positions, i * 9);
      b.fromArray(positions, i * 9 + 3).sub(a);
      c.fromArray(positions, i * 9 + 6).sub(a);
      const normal = b.cross(c).normalize().applyQuaternion(invRotation);
      const axis = normal.toArray().findIndex(component => Math.abs(component) > 0.9999);
      closeTo(distance, blockSizes[axis]);
      blockCounts[axis]++;
    });
    assert.ok(blockCounts.every(Boolean));
    closeTo(block.minMm, 24);
    closeTo(block.maxMm, 48);

    const tube = api.createPrimitive("tube", p, randomUUID());
    tube.name = "Calibration tube";
    tube.source.parameters = { widthMm: 30, depthMm: 30, heightMm: 20, borePercent: 60 };
    tube.transform = { ...neutral, translationMm: [115, 60, 10] };
    const ring = await map(tube);
    const wallMm = 6 * Math.cos(Math.PI / 64);
    let wallPatches = 0, rimPatches = 0;
    let maxWallMm = 0;
    assert.equal(ring.unmeasured, 0);
    ring.distancesMm.forEach((distance, i) => {
      const z = i * 9 + 2;
      if (ring.positions[z] === ring.positions[z + 3] && ring.positions[z] === ring.positions[z + 6]) {
        closeTo(distance, 20);
        rimPatches++;
      } else {
        // Oblique rays from the inner facets can reach a neighboring outer facet.
        closeTo(distance, wallMm, 0.03);
        wallPatches++;
        maxWallMm = Math.max(maxWallMm, distance);
      }
    });
    assert.ok(wallPatches > 0 && rimPatches > 0);
    closeTo(ring.minMm, wallMm, 0.006);
    closeTo(ring.maxMm, 20);
    const disconnected = api.parseStl(api.exportStl([
      { ...box, transform: neutral }, { ...box, transform: { ...neutral, translationMm: [35, 0, 0] } },
    ], {}));
    const multi = await map(imported(ids.original, disconnected.dimensionsMm), disconnected);
    const readings = new Set(Array.from(multi.distancesMm, value => Math.round(value)));
    assert.deepEqual(readings, new Set([20, 30, 40]));
    assert.equal(multi.unmeasured, 0);
    await assert.rejects(map(imported(ids.original), asMesh(fixture(10, 10, 10, true))), /verified closed mesh/);
    await assert.rejects(map({ ...box, role: "hole" }), /Choose a visible solid/);

    p.design = api.applyEdit(p.design, { op: "insert-many", objects: [box, tube] });
    const saved = api.encodeProject(p, "0.5.81");
    const reopened = api.decodeProject(saved);
    assert.deepEqual(await map(reopened.design.objects[0]), block);
    assert.deepEqual(await map(reopened.design.objects[1]), ring);
    if (process.env.STUDIO_WALL_MAP_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_WALL_MAP_EVIDENCE;
      await writeFile(`${folder}/wall-map-fixture.3dstudio`, saved);
      await writeFile(`${folder}/geometry-checks.json`, JSON.stringify({
        block: { expectedAxesMm: blockSizes, patchCountsByAxis: blockCounts, minMm: block.minMm, maxMm: block.maxMm },
        tube: { midFacetWallMm: wallMm, maxWallMm, wallPatches, rimMm: 20, rimPatches, minMm: ring.minMm, maxMm: ring.maxMm },
        firstExitAcrossDisconnectedShells: [...readings].sort((a, b) => a - b),
        rejectedOpenMesh: true, rejectedHole: true, reopenPatchPositionsAndValuesMatch: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("every catalog preset builds closed geometry and reopens with editable parameters", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?shape-catalog");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const verified = [], problems = [];
    const all = api.shapePresets.map(preset => api.createShapePreset(preset, p, randomUUID()));
    for (const [index, object] of all.entries()) {
      const preset = api.shapePresets[index];
      const measure = await request({ op: "measure-design", object });
      if (measure.volumeStatus !== "verified" || measure.volumeMm3 <= 0) {
        problems.push(`${preset.id} (${measure.volumeStatus})`);
        continue;
      }
      for (const axis of [0, 1, 2]) {
        assert.ok(Math.abs(measure.max[axis] - measure.min[axis] - api.localDimensions(object)[axis]) < 0.001,
          `${preset.id} has unexpected extent along axis ${axis}`);
      }
      verified.push({ id: preset.id, category: preset.category, volumeMm3: measure.volumeMm3 });
    }
    assert.deepEqual(problems, []);
    assert.equal(new Set(api.shapePresets.map(preset => preset.id)).size, all.length);
    assert.deepEqual(all.filter(part => part.role === "hole").map(part => part.name), ["Box Hole", "Cylinder Hole", "Sphere Hole"]);
    assert.equal(all.filter((_, i) => api.shapePresets[i].category === "Letters & numbers").length, 36);
    p.design = api.applyEdit(p.design, { op: "insert-many", objects: all });
    const saved = api.encodeProject(p, "0.5.41");
    assert.deepEqual(api.decodeProject(saved).design.objects, all);
    const text = all.find(object => object.source.primitive === "text");
    assert.throws(() => api.encodeProject({ ...p, design: { ...p.design, objects: [{ ...text,
      source: { ...text.source, parameters: { ...text.source.parameters, text: "   " } } }] } }, "0.5.41"), /invalid design data/i);
    const starters = [];
    const starterAssets = [];
    const starterMeshes = {};
    for (const [index, preset] of api.starterPresets.entries()) {
      const members = api.instantiateStarter(preset, p, randomUUID);
      const dx = (index % 3 - 1) * 58, dy = (Math.floor(index / 3) - 1) * 55;
      for (const member of members) {
        member.transform.translationMm[0] += dx;
        member.transform.translationMm[1] += dy;
      }
      let result;
      try {
        result = await request({ op: "solid-group", objects: members, meshes: {} });
      } catch (error) {
        throw new Error(`${preset.name}: ${error.message}`);
      }
      const path = `assets/${randomUUID()}.stl`;
      starterAssets.push({ path, name: `${preset.name}.stl`, bytes: result.bytes });
      starterMeshes[path] = result.mesh;
      starters.push({ id: randomUUID(), name: preset.name, plateId: p.plate.id,
        source: { kind: "mesh", assetPath: path, dimensionsMm: result.mesh.dimensionsMm },
        transform: { ...neutral, translationMm: result.centerMm },
        group: { members, centerMm: result.centerMm },
      });
      const { report } = await request({ op: "inspect", mesh: result.mesh });
      assert.equal(report.manifold, "solid", preset.name);
      assert.equal(report.shells, 1, `${preset.name} should form one connected solid`);
    }
    const generatorParts = ["standoff", "knob", "countersink", "counterbore", "honeycomb", "cableClip"];
    const generated = generatorParts.map((kind, index) => {
      const part = api.defaultPart(kind);
      return { id: randomUUID(), name: kind, plateId: p.plate.id,
        source: { kind: "part", part },
        transform: { ...neutral, translationMm: [50 + (index % 3) * 55, 55 + Math.floor(index / 3) * 60, api.partDimensions(part)[2] / 2] },
      };
    });
    for (const object of generated) {
      const measure = await request({ op: "measure-design", object });
      assert.equal(measure.volumeStatus, "verified", object.name);
      assert.ok(measure.max.every((max, i) => Math.abs(max - measure.min[i] - api.localDimensions(object)[i]) < 0.001), object.name);
    }
    const cutter = { ...generated[2], role: "hole", transform: { ...neutral, translationMm: [60, 60, 4] } };
    const stock = api.createPrimitive("box", p, randomUUID());
    stock.source.parameters = { widthMm: 20, depthMm: 20, heightMm: 8 };
    stock.transform = { ...neutral, translationMm: [60, 60, 4] };
    const fastenerCut = await request({ op: "solid-group", objects: [stock, cutter], meshes: {} });
    assert.ok(fastenerCut.volumeMm3 < 3200);
    assert.equal((await request({ op: "inspect", mesh: fastenerCut.mesh })).report.manifold, "solid");
    const generatedArchive = api.encodeProject({ ...p, title: "Hardware generators", design: { ...p.design, objects: generated } }, "0.5.41");
    assert.deepEqual(api.decodeProject(generatedArchive).design.objects, generated);
    const starterDemo = { ...p, title: "Starter assemblies", design: { ...p.design, objects: starters }, assets: starterAssets };
    const startersArchive = api.encodeProject(starterDemo, "0.5.41");
    const reopenedStarters = api.decodeProject(startersArchive).design.objects;
    assert.deepEqual(reopenedStarters, starters);
    const starterExport = await request({ op: "export-3mf", objects: reopenedStarters, meshes: starterMeshes });
    assert.equal(Array.from(new TextDecoder().decode(unzipSync(starterExport)["3D/3dmodel.model"]).matchAll(/<item /g)).length, 9);
    const examples = ["Box Shell", "Round Roof", "Torus Knot", "Washer", "A", "8"].map((name, index) => {
      const object = all.find(item => item.name === name);
      return { ...object, transform: { ...object.transform,
        translationMm: [55 + (index % 3) * 50, 75 + Math.floor(index / 3) * 50, object.transform.translationMm[2]] } };
    });
    const demo = { ...p, title: "Shape catalog examples", design: { ...p.design, objects: examples } };
    const demoArchive = api.encodeProject(demo, "0.5.41");
    const objects = api.decodeProject(demoArchive).design.objects;
    const stl = await request({ op: "export", objects, meshes: {} });
    const threeMf = await request({ op: "export-3mf", objects, meshes: {} });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, examples.length);
    if (process.env.STUDIO_CATALOG_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_CATALOG_EVIDENCE;
      await writeFile(`${folder}/verified-presets.json`, JSON.stringify({ shapes: verified,
        starterAssemblies: starters.map(group => ({ name: group.name, members: group.group.members.length })),
        generatorParts }, null, 2) + "\n");
      await writeFile(`${folder}/hardware-generators.3dstudio`, generatedArchive);
      await writeFile(`${folder}/starter-assemblies.3dstudio`, startersArchive);
      await writeFile(`${folder}/starter-assemblies.3mf`, starterExport);
      await writeFile(`${folder}/shape-catalog-examples.3dstudio`, demoArchive);
      await writeFile(`${folder}/shape-catalog-examples.3mf`, threeMf);
      await writeFile(`${folder}/shape-catalog-examples.stl`, stl);
    }
  } finally { delete globalThis.self; }
});

test("threaded bolts and matching nuts stay clear along verified screw paths and reopen as editable parts", async () => {
  const { default: loadManifold } = await import("manifold-3d");
  const { Vector3 } = await import("three");
  const kernel = await loadManifold();
  kernel.setup();
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?threaded-fasteners");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const make = (part, x, y) => api.placeDesignObject({
      id: randomUUID(), name: api.partCatalog[part.kind].name, plateId: p.plate.id,
      source: { kind: "part", part }, transform: neutral,
    }, { kind: "workplane", point: [x, y, 0] });
    const toKernel = object => {
      const triangles = api.trianglePositions(object);
      const matrix = api.objectMatrix(object.transform);
      const cursor = new Vector3();
      for (let index = 0; index < triangles.length; index += 3) {
        cursor.fromArray(triangles, index).applyMatrix4(matrix).toArray(triangles, index);
      }
      const topo = api.topology(triangles);
      assert.equal(topo.report.boundaryEdges, 0);
      assert.equal(topo.report.nonManifoldEdges, 0);
      const solid = kernel.Manifold.ofMesh(new kernel.Mesh({
        numProp: 3, vertProperties: topo.points, triVerts: Uint32Array.from(topo.faces.flat()),
      }));
      assert.equal(solid.status(), "NoError");
      return solid;
    };
    const clearanceChecks = [];
    const samples = [];
    for (const [index, settings] of [
      { values: api.defaultPart("bolt").values, mirror: false },
      { values: { diameter: 8, depth: 0.65, pitch: 1.4, length: 15, flats: 13, headHeight: 4 }, mirror: true },
    ].entries()) {
      const boltPart = { kind: "bolt", values: settings.values };
      const nutPart = api.matchingNut(settings.values);
      assert.ok(api.isPart(boltPart) && api.isPart(nutPart));
      assert.deepEqual(["diameter", "depth", "pitch"].map(key => nutPart.values[key]),
        ["diameter", "depth", "pitch"].map(key => settings.values[key]));
      assert.equal(nutPart.values.clearance, 0.25);
      const bolt = make(boltPart, 66, 62 + index * 65);
      const nut = make(nutPart, 115, 62 + index * 65);
      if (settings.mirror) {
        bolt.transform.mirroredX = true;
        nut.transform.mirroredX = true;
      }
      samples.push(bolt, nut);
      const fixed = toKernel(bolt);
      try {
        for (const [i, fraction] of [0, 0.35, 0.82, 1.45, 2.25].entries()) {
          const { pitch, headHeight } = settings.values;
          const shift = fraction * pitch;
          const angle = (settings.mirror ? -1 : 1) * fraction * 2 * Math.PI + (i === 0 ? Math.PI : 0);
          const moved = { ...nut, transform: { ...nut.transform,
            rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)],
            translationMm: [bolt.transform.translationMm[0], bolt.transform.translationMm[1], headHeight + shift + nutPart.values.length / 2],
          } };
          const insert = toKernel(moved);
          try {
            const contact = fixed.intersect(insert);
            try {
              assert.equal(contact.status(), "NoError");
              if (i === 0) assert.ok(contact.volume() > 0.01, "The deliberately misphased nut should intersect");
              else assert.ok(contact.isEmpty(), `Thread overlap at ${fraction} turns: ${contact.volume()}`);
              clearanceChecks.push({ mirrored: settings.mirror, threadPitchMm: pitch, turns: fraction,
                misphased: i === 0, overlapMm3: contact.volume() });
            } finally { contact.delete(); }
          } finally { insert.delete(); }
        }
      } finally { fixed.delete(); }
    }
    const smallNut = api.matchingNut({ ...api.defaultPart("bolt").values, diameter: 5, depth: 0.6, flats: 6, pitch: 1.2, length: 4 });
    assert.ok(api.isPart(smallNut));
    assert.equal(smallNut.values.length, 4);
    assert.equal(api.isPart({ ...smallNut, values: { ...smallNut.values, flats: 5 } }), false);
    assert.equal(api.isPart({ ...smallNut, values: { ...smallNut.values, clearance: 1.7 } }), false);
    const setup = api.applyEdit(p.design, { op: "insert-many", objects: samples });
    const edit = { ...samples[0], source: { kind: "part", part: { kind: "bolt",
      values: { ...samples[0].source.part.values, flats: 20 },
    } } };
    const history = api.commit(api.initialHistory(setup), { op: "update", object: edit });
    assert.deepEqual(api.undo(history).current.objects, samples);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, history.current.objects);
    p.design = setup;
    p.title = "Threaded fastener examples";
    const archive = api.encodeProject(p, "0.5.42");
    const objects = api.decodeProject(archive).design.objects;
    assert.deepEqual(objects, samples);
    const stl = await request({ op: "export", objects, meshes: {} });
    const threeMf = await request({ op: "export-3mf", objects, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, samples.length);
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, samples.length);
    if (process.env.STUDIO_FASTENER_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_FASTENER_EVIDENCE;
      await writeFile(`${folder}/threaded-fasteners.3dstudio`, archive);
      await writeFile(`${folder}/threaded-fasteners.stl`, stl);
      await writeFile(`${folder}/threaded-fasteners.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        fits: samples.map(object => api.checkFit(object, p.plate.sizeMm)), clearanceChecks,
        stlShells: report.shells, threeMfItems: samples.length, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("wall hooks and snap clips regenerate editable profiles with through-holes and closed exports", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?hook-clip");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const closeTo = (actual, expected, tolerance = 0.001) =>
      assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
    const p = project();
    const create = (kind, values, x, y) => {
      const defaults = api.defaultPart(kind);
      const part = { ...defaults, values: { ...defaults.values, ...values } };
      assert.ok(api.isPart(part), JSON.stringify(part));
      return api.placeDesignObject({ id: randomUUID(), plateId: p.plate.id, name: api.partCatalog[kind].name,
        source: { kind: "part", part }, transform: neutral,
      }, { kind: "workplane", point: [x, y, 0] });
    };
    const hook = create("wallHook", {}, 55, 62);
    const threeHoleHook = create("wallHook", { width: 22, reach: 20, height: 65, tip: 0, holes: 3, hole: 5 }, 104, 62);
    const blankHook = create("wallHook", { hole: 0 }, 155, 62);
    const clip = create("snapClip", {}, 63, 144);
    const flatClip = create("snapClip", { base: 0, length: 23, ramp: 4, hook: 2 }, 127, 144);
    const parts = [hook, threeHoleHook, blankHook, clip, flatClip];
    assert.deepEqual(api.localDimensions(hook), [18, 55, 24]);
    assert.deepEqual(api.localDimensions(threeHoleHook), [22, 65, 28]);
    assert.deepEqual(api.localDimensions(clip), [24, 6, 4.6]);
    assert.equal(api.isPart({ ...hook.source.part, values: { ...hook.source.part.values, width: 6, hole: 8 } }), false);
    assert.equal(api.isPart({ ...clip.source.part, values: { ...clip.source.part.values, ramp: 18 } }), false);
    const sections = [];
    for (const [object, count] of [[hook, 2], [threeHoleHook, 3], [blankHook, 0]]) {
      const { thickness } = object.source.part.values;
      for (const offset of [0.5, thickness - 0.5]) {
        const slice = await request({ op: "section-design", object, axis: 2, offset });
        assert.equal(slice.loops, count + 1);
        sections.push({ objectId: object.id, offsetMm: offset, holeContours: slice.loops - 1, areaMm2: slice.areaMm2 });
      }
    }
    assert.ok(sections[0].areaMm2 < sections[4].areaMm2);
    const clipChecks = [];
    for (const object of [clip, flatClip]) {
      const v = object.source.part.values;
      const expectedArea = v.length * v.thickness + v.base * (v.thickness + v.rise) + v.hook * (v.land + v.ramp / 2);
      const section = await request({ op: "section-design", object, axis: 1, offset: object.transform.translationMm[1] });
      closeTo(section.areaMm2, expectedArea);
      assert.equal(section.loops, 1);
      const measures = await request({ op: "measure-design", object });
      closeTo(measures.volumeMm3, expectedArea * v.width);
      clipChecks.push({ objectId: object.id, sectionAreaMm2: section.areaMm2, volumeMm3: measures.volumeMm3 });
    }
    for (const object of parts) {
      const fit = api.checkFit(object, p.plate.sizeMm);
      closeTo(fit.min[2], 0);
      assert.equal(fit.outside.some(Boolean), false);
      fit.size.forEach((actual, index) => closeTo(actual, api.localDimensions(object)[index]));
      const measure = await request({ op: "measure-design", object });
      assert.equal(measure.volumeStatus, "verified", object.name);
    }
    const original = api.applyEdit(p.design, { op: "insert-many", objects: parts });
    const adjusted = { ...hook, source: { ...hook.source, part: { ...hook.source.part,
      values: { ...hook.source.part.values, holes: 3, hole: 5 },
    } } };
    const history = api.commit(api.initialHistory(original), { op: "update", object: adjusted });
    assert.equal((await request({ op: "section-design", object: adjusted, axis: 2, offset: 2 })).loops, 4);
    assert.deepEqual(api.undo(history).current.objects, parts);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, history.current.objects);
    p.design = original;
    p.title = "Wall hook and snap clip examples";
    const archive = api.encodeProject(p, "0.5.43");
    const objects = api.decodeProject(archive).design.objects;
    assert.deepEqual(objects, parts);
    const stl = await request({ op: "export", objects, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, parts.length);
    const threeMf = await request({ op: "export-3mf", objects, meshes: {} });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, parts.length);
    if (process.env.STUDIO_HOOK_CLIP_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_HOOK_CLIP_EVIDENCE;
      await writeFile(`${folder}/hook-and-clip-examples.3dstudio`, archive);
      await writeFile(`${folder}/hook-and-clip-examples.stl`, stl);
      await writeFile(`${folder}/hook-and-clip-examples.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        dimensions: parts.map(object => ({ id: object.id, name: object.name, dimensionsMm: api.localDimensions(object) })),
        sections, clipChecks, stlShells: report.shells, threeMfItems: parts.length, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("hinge generator lays out two alternating leaves and a pin with closed, editable meshes", async () => {
  const { default: loadManifold } = await import("manifold-3d");
  const { Vector3 } = await import("three");
  const kernel = await loadManifold();
  kernel.setup();
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?hinge-generator");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const leaf = api.defaultPart("hingeLeafA");
    const toKernel = object => {
      const triangles = api.trianglePositions(object);
      const matrix = api.objectMatrix(object.transform);
      const cursor = new Vector3();
      for (let i = 0; i < triangles.length; i += 3) cursor.fromArray(triangles, i).applyMatrix4(matrix).toArray(triangles, i);
      const data = api.topology(triangles);
      assert.equal(data.report.boundaryEdges, 0, object.name);
      assert.equal(data.report.nonManifoldEdges, 0, object.name);
      const solid = kernel.Manifold.ofMesh(new kernel.Mesh({
        numProp: 3, vertProperties: data.points, triVerts: Uint32Array.from(data.faces.flat()),
      }));
      assert.equal(solid.status(), "NoError");
      return solid;
    };
    const overlap = (a, b) => {
      const result = a.intersect(b);
      try {
        assert.equal(result.status(), "NoError");
        return result.volume();
      } finally { result.delete(); }
    };
    const coverage = [];
    for (const settings of [leaf, {
      ...leaf, values: { ...leaf.values, span: 34.5, pin: 3, gap: 0.45, knuckles: 7, leaf: 17, thickness: 2.3, clearance: 0.2 },
    }]) {
      const objects = api.createHingeSet(settings, p, randomUUID);
      assert.deepEqual(objects.map(object => object.source.part.kind), ["hingeLeafA", "hingeLeafB", "hingePin"]);
      assert.notEqual(objects[0].source.part.values, objects[1].source.part.values);
      const [left, right, pin] = objects;
      const fits = objects.map(object => api.checkFit(object, p.plate.sizeMm));
      assert.ok(fits.every(fit => Math.abs(fit.min[2]) < 0.000001 && !fit.outside.some(Boolean)));
      assert.ok(fits[1].min[1] - fits[0].max[1] > 4.9999 && fits[2].min[1] - fits[1].max[1] > 4.9999);
      for (const object of objects) {
        const measured = await request({ op: "measure-design", object });
        assert.equal(measured.volumeStatus, "verified", object.name);
        api.localDimensions(object).forEach((value, axis) =>
          assert.ok(Math.abs(value - (measured.max[axis] - measured.min[axis])) < 0.00001, object.name));
      }
      const { span, knuckles, gap, thickness } = settings.values;
      const pitch = (span + gap) / knuckles;
      const bands = [];
      for (let i = 0; i < knuckles; i++) {
        const offset = i * pitch + (pitch - gap) / 2;
        const loops = [];
        for (const object of [left, right]) {
          const section = await request({ op: "section-design", object, axis: 2, offset });
          loops.push(section.loops);
        }
        assert.deepEqual(loops, i % 2 ? [1, 2] : [2, 1]);
        bands.push({ zMm: offset, loops });
      }

      const center = settings.values.leaf / 2 + thickness / 4;
      const aligned = (object, angle) => ({ ...object, transform: {
        translationMm: [100 + center * Math.cos(angle), 100 + center * Math.sin(angle), span / 2],
        rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)], scale: [1, 1, 1],
      } });
      const leftSolid = toKernel(aligned(left, 0));
      const pinSolid = toKernel({ ...pin, transform: { ...pin.transform,
        translationMm: [100, 100, pin.transform.translationMm[2]] } });
      const positions = [];
      try {
        assert.ok(Math.abs(overlap(leftSolid, pinSolid)) < 0.000001);
        for (const degrees of [0, 90, 135, 180, 225, 270]) {
          const rightSolid = toKernel(aligned(right, degrees * Math.PI / 180));
          try {
            const leaves = overlap(leftSolid, rightSolid), pinOverlap = overlap(rightSolid, pinSolid);
            if (degrees === 0) assert.ok(leaves > 0.01, "A deliberately overlapping pose should intersect");
            else assert.ok(Math.abs(leaves) < 0.000001, `Leaf overlap at ${degrees}°: ${leaves}`);
            assert.ok(Math.abs(pinOverlap) < 0.000001, `Pin overlap at ${degrees}°: ${pinOverlap}`);
            positions.push({ degrees, leafIntersectionMm3: leaves, pinIntersectionMm3: pinOverlap });
          } finally { rightSolid.delete(); }
        }
      } finally {
        pinSolid.delete();
        leftSolid.delete();
      }
      coverage.push({ settings: settings.values, bands, positions });
    }
    assert.equal(api.isPart({ ...leaf, values: { ...leaf.values, knuckles: 4 } }), false);
    assert.equal(api.isPart({ ...leaf, values: { ...leaf.values, knuckles: 9, span: 15, gap: 2 } }), false);
    const parts = api.createHingeSet(leaf, p, randomUUID);
    const history = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: parts });
    assert.deepEqual(api.undo(history).current.objects, []);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, parts);
    const edited = { ...parts[0], source: { ...parts[0].source, part: { kind: "hingeLeafA",
      values: { ...leaf.values, leaf: leaf.values.leaf + 5 },
    } } };
    const altered = api.commit(history, { op: "update", object: edited });
    assert.notDeepEqual(api.localDimensions(edited), api.localDimensions(parts[0]));
    assert.deepEqual(altered.current.objects.slice(1), parts.slice(1));
    assert.deepEqual(api.undo(altered).current.objects, parts);
    p.design = history.current;
    p.title = "Three-piece hinge example";
    const saved = api.encodeProject(p, "0.5.44");
    const reopened = api.decodeProject(saved).design.objects;
    assert.deepEqual(reopened, parts);
    const stl = await request({ op: "export", objects: reopened, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 3);
    const threeMf = await request({ op: "export-3mf", objects: reopened, meshes: {} });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal(Array.from(xml.matchAll(/<item /g)).length, parts.length);
    if (process.env.STUDIO_HINGE_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_HINGE_EVIDENCE;
      await writeFile(`${folder}/hinge-example.3dstudio`, saved);
      await writeFile(`${folder}/hinge-example.stl`, stl);
      await writeFile(`${folder}/hinge-example.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        dimensionsMm: parts.map(part => api.localDimensions(part)), coverage,
        stlShells: report.shells, threeMfItems: parts.length, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("grid storage sockets match the bin foot and both parts reopen and export", async () => {
  const { default: loadManifold } = await import("manifold-3d");
  const kernel = await loadManifold();
  kernel.setup();
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?grid-storage");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const binPart = api.defaultPart("gridBin");
    const basePart = api.defaultPart("gridBase");
    const make = (part, point) => api.placeDesignObject({
      id: randomUUID(), name: api.partCatalog[part.kind].name, plateId: p.plate.id,
      source: { kind: "part", part }, transform: neutral,
    }, { kind: "workplane", point });

    const toSolid = object => {
      const { points, faces, report } = api.topology(api.trianglePositions(object));
      assert.equal(report.boundaryEdges, 0, object.name);
      assert.equal(report.nonManifoldEdges, 0, object.name);
      assert.equal(report.shells, 1, object.name);
      const solid = kernel.Manifold.ofMesh(new kernel.Mesh({
        numProp: 3, vertProperties: points, triVerts: Uint32Array.from(faces.flat()),
      }));
      assert.equal(solid.status(), "NoError");
      return solid;
    };
    const bin = make(binPart, [35, 140, 0]);
    const binSolid = toSolid(bin);
    const overlap = (base, shift) => {
      const placed = binSolid.translate(...shift);
      const clip = base.intersect(placed);
      try {
        assert.equal(clip.status(), "NoError");
        return clip.volume();
      } finally { clip.delete(); placed.delete(); }
    };
    const coverage = [];
    try {
      for (const [columns, rows, clearance] of [[1, 1, 0.05], [2, 2, 0.15], [3, 2, 0.2], [6, 6, 0.2]]) {
        const part = { ...basePart, values: { columns, rows, clearance } };
        const plate = make(part, [132, 53, 0]);
        assert.deepEqual(api.localDimensions(plate), [columns * 42, rows * 42, 4.75]);
        const section = await request({ op: "section-design", object: plate, axis: 2, offset: 3 });
        assert.equal(section.loops, columns * rows + 1);
        const solid = toSolid(plate);
        try {
          const seatedZ = (21 - 4.75) / 2;
          let largestIntersection = 0;
          for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
              const x = (column - (columns - 1) / 2) * 42;
              const y = (row - (rows - 1) / 2) * 42;
              // Evaluate the straight insertion at each slope change and the seated position.
              for (const lift of [0, 0.8, 2.6, 4.75]) {
                const intersection = overlap(solid, [x, y, seatedZ + lift]);
                assert.ok(Math.abs(intersection) < 0.000001, `Overlapping bin at cell ${column}, ${row}`);
                largestIntersection = Math.max(largestIntersection, Math.abs(intersection));
              }
            }
          }
          const shiftedIntersection = overlap(solid, [(1 - columns) * 21 + 0.5, (1 - rows) * 21, seatedZ]);
          assert.ok(shiftedIntersection > 0.01, "A 0.5 mm offset should hit the socket wall");
          coverage.push({ columns, rows, clearanceMmPerSide: clearance, sectionLoops: section.loops,
            largestIntersectionMm3: largestIntersection, shiftedIntersectionMm3: shiftedIntersection });
        } finally { solid.delete(); }
      }
    } finally { binSolid.delete(); }

    const deepBin = { ...binPart, values: { units: 7, wall: 4, floor: 8 } };
    const deepBinSolid = toSolid(make(deepBin, [44, 90, 0]));
    deepBinSolid.delete();
    assert.equal(api.isPart({ ...binPart, values: { units: 2, wall: 1.4, floor: 9 } }), false);
    assert.equal(api.isPart({ ...basePart, values: { columns: 2.5, rows: 2, clearance: 0.15 } }), false);
    assert.equal(api.isPart({ ...basePart, values: { columns: 2, rows: 2, clearance: 0.25 } }), false);
    const base = make({ ...basePart, values: { columns: 3, rows: 2, clearance: 0.15 } }, [132, 53, 0]);
    const parts = [bin, base];
    for (const object of parts) {
      const fit = api.checkFit(object, p.plate.sizeMm);
      assert.ok(!fit.outside.some(Boolean));
      assert.ok(Math.abs(fit.min[2]) < 0.000001);
      const measurement = await request({ op: "measure-design", object });
      assert.equal(measurement.volumeStatus, "verified");
    }
    const history = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: parts });
    const edited = make(deepBin, [35, 140, 0]);
    const changed = api.commit(history, { op: "update", object: { ...edited, id: bin.id } });
    assert.deepEqual(api.undo(changed).current.objects, parts);
    assert.equal(api.redo(api.undo(changed)).current.objects[0].source.part.values.units, 7);

    p.title = "42 mm grid storage example";
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.45");
    const reopened = api.decodeProject(saved).design.objects;
    assert.deepEqual(reopened, parts);
    const stl = await request({ op: "export", objects: reopened, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 2);
    const threeMf = await request({ op: "export-3mf", objects: reopened, meshes: {} });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal([...xml.matchAll(/<item /g)].length, parts.length);
    if (process.env.STUDIO_GRID_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_GRID_EVIDENCE;
      await writeFile(`${folder}/grid-storage-example.3dstudio`, saved);
      await writeFile(`${folder}/grid-storage-example.stl`, stl);
      await writeFile(`${folder}/grid-storage-example.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        dimensionsMm: parts.map(part => api.localDimensions(part)), coverage,
        stlShells: report.shells, threeMfItems: parts.length, nativeReopenMatches: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("multi-cell grid bins have one foot per socket and preserve legacy single-cell projects", async () => {
  const { default: loadManifold } = await import("manifold-3d");
  const kernel = await loadManifold();
  kernel.setup();
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?multi-cell-grid-bins");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const defaultBin = api.defaultPart("gridBin");
    const defaultBase = api.defaultPart("gridBase");
    const make = (part, point = [110, 110, 0]) => api.placeDesignObject({
      id: randomUUID(), name: api.partCatalog[part.kind].name, plateId: p.plate.id,
      source: { kind: "part", part }, transform: neutral,
    }, { kind: "workplane", point });
    const withCells = (part, columns, rows, values = {}) =>
      ({ ...part, values: { ...part.values, ...values, columns, rows } });
    const toSolid = object => {
      const { points, faces, report } = api.topology(api.trianglePositions(object));
      assert.equal(report.boundaryEdges, 0, JSON.stringify(object.source.part));
      assert.equal(report.nonManifoldEdges, 0);
      assert.equal(report.shells, 1);
      const solid = kernel.Manifold.ofMesh(new kernel.Mesh({
        numProp: 3, vertProperties: points, triVerts: Uint32Array.from(faces.flat()),
      }));
      assert.equal(solid.status(), "NoError");
      return solid;
    };

    const legacyPart = { kind: "gridBin", values: { units: 3, wall: 1.4, floor: 2.25 } };
    const legacyBin = make(legacyPart);
    const modernBin = make(defaultBin);
    assert.ok(api.isPart(legacyPart));
    assert.deepEqual(api.localDimensions(legacyBin), api.localDimensions(modernBin));
    assert.deepEqual(api.trianglePositions(legacyBin), api.trianglePositions(modernBin));
    const folder = process.env.STUDIO_MULTI_GRID_EVIDENCE;
    if (folder) {
      const { readFile } = await import("node:fs/promises");
      const archive = await readFile(`${folder}/../design-grid-storage-v0.5.45/grid-storage-example.3dstudio`);
      const [oldBin, oldBase] = api.decodeProject(archive).design.objects;
      assert.deepEqual(oldBin.source.part, legacyPart);
      assert.deepEqual(api.trianglePositions(oldBin), api.trianglePositions(modernBin));
      assert.equal(oldBase.source.part.kind, "gridBase");
    }
    assert.ok(api.isPart({ ...legacyPart, values: { ...legacyPart.values, columns: 3 } }));
    for (const invalid of [{ columns: 0 }, { rows: 1.5 }, { rows: 7 }, { columns: null }, { extra: 2 }]) {
      assert.equal(api.isPart({ ...defaultBin, values: { ...defaultBin.values, ...invalid } }), false);
    }

    const configurations = [];
    for (let rows = 1; rows <= 6; rows++) {
      for (let columns = 1; columns <= 6; columns++) {
        const bin = make(withCells(defaultBin, columns, rows));
        const [width, depth, height] = api.localDimensions(bin);
        assert.deepEqual([width, depth, height], [columns * 42 - 0.5, rows * 42 - 0.5, 21]);
        const feet = await request({ op: "section-design", object: bin, axis: 2, offset: 3 });
        const cavity = await request({ op: "section-design", object: bin, axis: 2, offset: 10 });
        assert.equal(feet.loops, columns * rows);
        assert.equal(cavity.loops, 2);
        const solid = toSolid(bin);
        solid.delete();
        configurations.push({ columns, rows, footLoops: feet.loops, cavityLoops: cavity.loops });
      }
    }

    const bin = make(withCells(defaultBin, 3, 2), [68, 63, 0]);
    const base = make(withCells(defaultBase, 3, 2, { clearance: 0.05 }), [145, 171, 0]);
    const poses = [];
    for (const [columns, rows, baseColumns, baseRows, degrees, x, y] of [
      [3, 2, 3, 2, 0, 0, 0], [2, 3, 3, 2, 90, 0, 0], [2, 2, 3, 2, 0, 21, 0], [6, 6, 6, 6, 0, 0, 0],
    ]) {
      const binSolid = toSolid(make(withCells(defaultBin, columns, rows)));
      const baseSolid = toSolid(make(withCells(defaultBase, baseColumns, baseRows, { clearance: 0.05 })));
      const oriented = binSolid.rotate(0, 0, degrees);
      try {
        for (const [lift, xShift] of [[4.75, 0], [2.6, 0], [0.8, 0], [0, 0], [0, 0.5]]) {
          const placed = oriented.translate(x + xShift, y, (21 - 4.75) / 2 + lift);
          const intersection = baseSolid.intersect(placed);
          try {
            assert.equal(intersection.status(), "NoError");
            const overlapMm3 = intersection.volume();
            assert.ok(xShift ? overlapMm3 > 0.01 : Math.abs(overlapMm3) < 0.000001);
            poses.push({ columns, rows, baseColumns, baseRows, degrees, liftMm: lift, offsetMm: [x + xShift, y], overlapMm3 });
          } finally { intersection.delete(); placed.delete(); }
        }
      } finally { oriented.delete(); binSolid.delete(); baseSolid.delete(); }
    }

    const objects = [bin, base];
    for (const object of objects) {
      assert.ok(!api.checkFit(object, p.plate.sizeMm).outside.some(Boolean));
      assert.equal((await request({ op: "measure-design", object })).volumeStatus, "verified");
    }
    const history = api.commit(api.initialHistory(p.design), { op: "insert-many", objects });
    const edit = { ...bin, source: { ...bin.source, part: withCells(defaultBin, 2, 1, { wall: 3.5 }) } };
    const updated = api.commit(history, { op: "update", object: edit });
    assert.deepEqual(api.undo(updated).current.objects, objects);
    assert.deepEqual(api.redo(api.undo(updated)).current.objects, [edit, base]);
    p.title = "Multi-cell grid bin example";
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.46");
    const reopened = api.decodeProject(saved).design.objects;
    assert.deepEqual(reopened, objects);
    const stl = await request({ op: "export", objects: reopened, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 2);
    const threeMf = await request({ op: "export-3mf", objects: reopened, meshes: {} });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal([...xml.matchAll(/<item /g)].length, objects.length);
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(`${folder}/multi-cell-example.3dstudio`, saved);
      await writeFile(`${folder}/multi-cell-example.stl`, stl);
      await writeFile(`${folder}/multi-cell-example.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        legacyV0545Reopened: true, configurations, poses, dimensionsMm: objects.map(api.localDimensions),
        stlShells: report.shells, threeMfItems: objects.length,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("grid bin stacking lips and blind magnet recesses fit, persist, and export", async () => {
  const { default: loadManifold } = await import("manifold-3d");
  const { readFile, writeFile } = await import("node:fs/promises");
  const { Worker } = await import("node:worker_threads");
  const kernel = await loadManifold();
  kernel.setup();
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?grid-bin-stacking");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const defaults = api.defaultPart("gridBin");
    const make = (values, point = [110, 110, 0]) => api.placeDesignObject({
      id: randomUUID(), name: "Grid Bin", plateId: p.plate.id,
      source: { kind: "part", part: { ...defaults, values: { ...defaults.values, ...values } } }, transform: neutral,
    }, { kind: "workplane", point });
    const toSolid = object => {
      const { points, faces, report } = api.topology(api.trianglePositions(object));
      assert.equal(report.boundaryEdges, 0, JSON.stringify(object.source.part));
      assert.equal(report.nonManifoldEdges, 0);
      assert.equal(report.shells, 1);
      const solid = kernel.Manifold.ofMesh(new kernel.Mesh({
        numProp: 3, vertProperties: points, triVerts: Uint32Array.from(faces.flat()),
      }));
      assert.equal(solid.status(), "NoError");
      return solid;
    };
    const intersectionVolume = (fixed, moving, xyz) => {
      const translated = moving.translate(...xyz);
      const clipped = fixed.intersect(translated);
      try {
        assert.equal(clipped.status(), "NoError");
        return clipped.volume();
      } finally { clipped.delete(); translated.delete(); }
    };
    const folder = process.env.STUDIO_GRID_STACKING_EVIDENCE;
    if (folder) {
      const older = await readFile(`${folder}/../design-grid-bins-v0.5.46/multi-cell-example.3dstudio`);
      const [oldBin] = api.decodeProject(older).design.objects;
      assert.deepEqual(api.trianglePositions(oldBin), api.trianglePositions(make({ columns: 3, rows: 2 })));
    }
    const legacyValues = { units: 3, wall: 1.4, floor: 2.25 };
    assert.ok(api.isPart({ kind: "gridBin", values: legacyValues }));
    assert.equal(api.isPart(make({ stackingLip: 2 }).source.part), false);
    assert.equal(api.isPart(make({ magnetRecesses: 0.5 }).source.part), false);

    const coverage = [];
    const magnet = kernel.Manifold.cylinder(2, 3, 3, 128);
    try {
      for (const [columns, rows, units, wall, floor] of [[1, 1, 2, 0.8, 8.25], [2, 1, 3, 4, 2.25], [3, 2, 3, 1.4, 2.25], [6, 6, 4, 2.8, 4]]) {
        const lower = make({ columns, rows, units, wall, floor, stackingLip: 1, magnetRecesses: 1 });
        const upper = make({ columns, rows, units: 2, stackingLip: 0, magnetRecesses: 1 });
        const height = units * 7 + 4;
        assert.deepEqual(api.localDimensions(lower), [columns * 42 - 0.5, rows * 42 - 0.5, height]);
        const lowerSolid = toSolid(lower), upperSolid = toSolid(upper);
        const belowPocketCeiling = lowerSolid.slice(2.1 - height / 2);
        const abovePocketCeiling = lowerSolid.slice(2.3 - height / 2);
        try {
          assert.equal(belowPocketCeiling.numContour(), 5 * columns * rows);
          assert.equal(abovePocketCeiling.numContour(), columns * rows);
        } finally { belowPocketCeiling.delete(); abovePocketCeiling.delete(); }
        const seatZ = units * 7 - height / 2 + api.localDimensions(upper)[2] / 2;
        const stack = [];
        try {
          for (const [lift, x] of [[4, 0], [2.6, 0], [0.8, 0], [0, 0], [0, 0.5], [-0.5, 0]]) {
            const overlap = intersectionVolume(lowerSolid, upperSolid, [x, 0, seatZ + lift]);
            assert.ok(!x && lift >= 0 ? Math.abs(overlap) < 0.000001 : overlap > 0.01,
              `Bin ${columns}×${rows}, lift ${lift}, offset ${x}, overlap ${overlap}`);
            stack.push({ liftMm: lift, xOffsetMm: x, intersectionMm3: overlap });
          }
          const bottom = -height / 2;
          let maxMagnetIntersection = 0;
          for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
              for (const dx of [-13, 13]) for (const dy of [-13, 13]) {
                const x = (column - (columns - 1) / 2) * 42 + dx;
                const y = (row - (rows - 1) / 2) * 42 + dy;
                const overlap = intersectionVolume(lowerSolid, magnet, [x, y, bottom + 0.2]);
                assert.ok(Math.abs(overlap) < 0.000001);
                maxMagnetIntersection = Math.max(maxMagnetIntersection, Math.abs(overlap));
              }
            }
          }
          const x = (1 - columns) * 21 - 13, y = (1 - rows) * 21 - 13;
          const shiftedMagnetOverlap = intersectionVolume(lowerSolid, magnet, [x + 0.5, y, bottom + 0.2]);
          const tooDeepMagnetOverlap = intersectionVolume(lowerSolid, magnet, [x, y, bottom + 0.6]);
          assert.ok(shiftedMagnetOverlap > 0.01 && tooDeepMagnetOverlap > 0.01);
          coverage.push({ columns, rows, units, wallMm: wall, floorMm: floor, stack, recesses: 4 * columns * rows,
            maxMagnetIntersectionMm3: maxMagnetIntersection, shiftedMagnetOverlapMm3: shiftedMagnetOverlap,
            tooDeepMagnetOverlapMm3: tooDeepMagnetOverlap });
        } finally { lowerSolid.delete(); upperSolid.delete(); }
      }
    } finally { magnet.delete(); }

    const plain = make({ columns: 2, rows: 1 }, [59, 62, 0]);
    const both = make({ columns: 2, rows: 1, stackingLip: 1, magnetRecesses: 1 }, [59, 152, 0]);
    // Independent toggles each produce a valid solid.
    for (const settings of [{ stackingLip: 1 }, { magnetRecesses: 1 }]) toSolid(make(settings)).delete();
    const objects = [plain, both];
    const history = api.commit(api.initialHistory(p.design), { op: "insert-many", objects });
    const edited = { ...both, source: { ...both.source, part: { ...both.source.part,
      values: { ...both.source.part.values, magnetRecesses: 0 },
    } } };
    const changed = api.commit(history, { op: "update", object: edited });
    assert.deepEqual(api.undo(changed).current.objects, objects);
    assert.deepEqual(api.redo(api.undo(changed)).current.objects, [plain, edited]);
    p.title = "Grid Bin stacking and magnet example";
    p.design = history.current;
    const saved = api.encodeProject(p, "0.5.47");
    const reopened = api.decodeProject(saved).design.objects;
    assert.deepEqual(reopened, objects);
    const stl = await request({ op: "export", objects: reopened, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 2);
    const threeMf = await request({ op: "export-3mf", objects: reopened, meshes: {} });
    const imported = await new Promise((resolve, reject) => {
      const worker = new Worker(new URL("../dist/archive-worker.cjs", import.meta.url), {
        workerData: { kind: "import-three-mf", bytes: threeMf },
      });
      worker.once("message", ({ value, error }) => error ? reject(new Error(error)) : resolve(value));
      worker.once("error", reject);
      worker.once("exit", () => reject(new Error("Archive worker exited before importing 3MF.")));
    });
    assert.deepEqual(imported.warnings, []);
    assert.equal(imported.parts.length, objects.length);
    for (const [i, part] of imported.parts.entries()) {
      assert.deepEqual(part.mesh.dimensionsMm, api.localDimensions(objects[i]));
      const meshReport = api.topology(part.mesh.positions).report;
      assert.equal(meshReport.shells, 1);
      assert.equal(meshReport.boundaryEdges, 0);
      assert.equal(meshReport.nonManifoldEdges, 0);
    }
    if (folder) {
      await writeFile(`${folder}/stacking-magnets-example.3dstudio`, saved);
      await writeFile(`${folder}/stacking-magnets-example.stl`, stl);
      await writeFile(`${folder}/stacking-magnets-example.3mf`, threeMf);
      await writeFile(`${folder}/artifact-checks.json`, JSON.stringify({
        coverage, legacyV0546Reopened: true, nativeProjectRoundtrip: true,
        stlShells: report.shells, threeMfDimensionsMm: imported.parts.map(part => part.mesh.dimensionsMm),
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Design clipboard preserves editable groups and asset-backed objects across plates", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?design-clipboard");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const body = api.createPrimitive("box", p, randomUUID());
    const cutter = api.setHole(api.createPrimitive("cylinder", p, randomUUID()), true);
    const members = [body, { ...cutter, source: { ...cutter.source,
      parameters: { widthMm: 4, depthMm: 4, heightMm: 60 } } }];
    const solid = await request({ op: "solid-group", objects: members, meshes: {} });
    const group = { id: randomUUID(), name: "Editable mounting block", plateId: p.plate.id,
      source: { kind: "mesh", assetPath: ids.original, dimensionsMm: solid.mesh.dimensionsMm },
      transform: { ...neutral, translationMm: solid.centerMm }, group: { members, centerMm: solid.centerMm } };
    const other = { ...api.createPrimitive("sphere", p, randomUUID()),
      transform: { ...neutral, translationMm: [42, 52, 10] } };
    const selected = [group, other];
    const history = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: selected });
    const remove = { op: "replace-objects", removeIds: selected.map(object => object.id), objects: [] };
    const cut = api.commit(history, remove);
    assert.deepEqual(cut.current.objects, []);
    assert.equal(cut.current.revision, history.current.revision + 1);
    assert.deepEqual(api.undo(cut).current.objects, selected);
    assert.deepEqual(api.redo(api.undo(cut)).current.objects, []);
    assert.equal(api.commit(cut, remove), cut);

    const plateId = randomUUID();
    const offset = [5, 0, 0];
    const copies = api.pasteDesignObjects(selected, plateId, offset, randomUUID);
    const allIds = [...selected, ...copies].flatMap(object => [object.id, ...(object.group?.members ?? []).map(member => member.id)]);
    assert.equal(new Set(allIds).size, allIds.length);
    assert.ok(copies[0].group.members.every(member => member.plateId === plateId));
    assert.ok(copies.every(object => object.plateId === plateId));
    for (const [i, original] of selected.entries()) {
      assert.deepEqual(copies[i].transform.translationMm, original.transform.translationMm.map((value, axis) => value + offset[axis]));
    }
    assert.equal(copies[0].source.assetPath, group.source.assetPath);
    assert.notEqual(copies[0].group.members[0].source, group.group.members[0].source);
    assert.deepEqual(copies[0].group.members[1].transform, group.group.members[1].transform);
    assert.equal(copies[0].group.members[1].role, "hole");
    assert.throws(() => api.pasteDesignObjects(selected, plateId, [99999999, 0, 0], randomUUID), /coordinate range/);

    const destination = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: copies });
    assert.deepEqual(api.undo(destination).current.objects, []);
    assert.deepEqual(api.redo(api.undo(destination)).current.objects, copies);
    const archive = api.encodeProject({ ...p, title: "Design clipboard transfer", design: cut.current,
      assets: [{ path: ids.original, name: group.name, bytes: solid.bytes }],
      otherPlates: [{ plate: { ...p.plate, id: plateId, title: "Plate 2" }, design: destination.current }],
    }, "0.5.48");
    const reopened = api.activatePlate(api.decodeProject(archive), plateId);
    assert.deepEqual(reopened.design.objects, copies);
    const meshes = { [ids.original]: solid.mesh };
    const stl = await request({ op: "export", objects: copies, meshes });
    assert.equal((await request({ op: "inspect", mesh: api.parseStl(stl) })).report.manifold, "solid");
    const threeMf = await request({ op: "export-3mf", objects: copies, meshes });
    const model = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal([...model.matchAll(/<item /g)].length, 2);

    if (process.env.STUDIO_DESIGN_EDIT_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_DESIGN_EDIT_EVIDENCE;
      await writeFile(`${folder}/clipboard-transfer.3dstudio`, archive);
      await writeFile(`${folder}/clipboard-transfer.stl`, stl);
      await writeFile(`${folder}/clipboard-transfer.3mf`, threeMf);
    }
  } finally { delete globalThis.self; }
});

test("Design object visibility and locks preserve geometry, history, export, and slice input", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?object-state");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = api.createPrimitive("box", p, randomUUID());
    const cylinder = { ...api.createPrimitive("cylinder", p, randomUUID()),
      transform: { ...neutral, translationMm: [60, 65, 10] } };
    const base = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: [box, cylinder] });
    const ids = [box.id, cylinder.id];
    const visibility = { op: "object-state", field: "hidden", ids, enabled: true };
    const hidden = api.commit(base, visibility);
    assert.deepEqual(api.visibleDesignObjects(hidden.current.objects), []);
    assert.equal(api.commit(hidden, visibility), hidden);
    assert.deepEqual(api.undo(hidden).current.objects, [box, cylinder]);
    assert.deepEqual(api.redo(api.undo(hidden)).current.objects, hidden.current.objects);
    const shown = api.commit(hidden, { ...visibility, ids: [cylinder.id], enabled: false });
    assert.deepEqual(api.visibleDesignObjects(shown.current.objects), [cylinder]);
    const locks = { op: "object-state", field: "locked", ids: [box.id], enabled: true };
    const locked = api.commit(shown, locks);
    const [protectedBox, other] = locked.current.objects;
    assert.equal(protectedBox.hidden, true);
    assert.equal(protectedBox.locked, true);
    for (const edit of [
      { op: "update", object: { ...protectedBox, name: "Changed" } },
      { op: "remove", id: box.id },
      { op: "replace-objects", removeIds: ids, objects: [] },
      { op: "update-many", objects: [{ ...protectedBox, name: "Changed" }, { ...other, name: "Also changed" }] },
      { op: "combine", object: other, toolId: box.id },
    ]) assert.equal(api.commit(locked, edit), locked, edit.op);

    const revealLocked = api.commit(locked, { ...visibility, ids: [box.id], enabled: false });
    assert.equal(api.visibleDesignObjects(revealLocked.current.objects).length, 2);
    assert.equal(revealLocked.current.objects[0].locked, true);
    const unlocked = api.commit(locked, { ...locks, enabled: false });
    assert.equal(unlocked.current.objects[0].hidden, true);
    assert.equal(unlocked.current.objects[0].locked, undefined);
    assert.equal(api.commit(unlocked, { op: "remove", id: box.id }).current.objects.length, 1);
    assert.equal(api.undo(unlocked).current.objects[0].locked, true);

    const [pasted] = api.pasteDesignObjects([protectedBox], p.plate.id, [5, 0, 0], randomUUID);
    assert.equal(pasted.locked, undefined);
    assert.equal(pasted.hidden, undefined);
    const old = api.encodeProject({ ...p, design: base.current }, "0.5.49");
    assert.deepEqual(api.decodeProject(old).design.objects, [box, cylinder]);
    const archive = api.encodeProject({ ...p, title: "Object visibility and lock example", design: locked.current }, "0.5.50");
    const manifest = JSON.parse(new TextDecoder().decode(api.readZip(archive).get("manifest.json")));
    assert.equal(manifest.schemaVersion, 23);
    const reopened = api.decodeProject(archive);
    assert.deepEqual(reopened.design.objects, locked.current.objects);
    assert.deepEqual(api.visibleDesignObjects(reopened.design.objects).map(object => object.id), [cylinder.id]);
    assert.throws(() => api.encodeProject({ ...p, design: { ...p.design, objects: [{ ...box, locked: "yes" }] } }, "0.5.50"));

    for (const op of ["export", "export-3mf", "slice-parts"]) {
      const before = await request({ op, objects: api.solidObjects(base.current.objects), meshes: {} });
      const after = await request({ op, objects: api.solidObjects(reopened.design.objects), meshes: {} });
      if (op === "export-3mf") assert.deepEqual(unzipSync(after), unzipSync(before), op);
      else assert.deepEqual(after, before, op);
      if (op === "slice-parts") assert.equal(after.length, 2);
      const folder = process.env.STUDIO_OBJECT_STATE_EVIDENCE;
      if (folder && op !== "slice-parts") {
        const { writeFile } = await import("node:fs/promises");
        await writeFile(`${folder}/object-state-example.${op === "export" ? "stl" : "3mf"}`, after);
      }
    }
    if (process.env.STUDIO_OBJECT_STATE_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(`${process.env.STUDIO_OBJECT_STATE_EVIDENCE}/object-state-example.3dstudio`, archive);
    }
  } finally { delete globalThis.self; }
});

test("repeat duplicate compounds transforms and restores the sequence through history", async () => {
  const { Quaternion, Vector3 } = await import("three");
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?repeat-duplicate");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const source = { ...api.createPrimitive("box", p, randomUUID()), transform: {
      translationMm: [30, 32, 15], scale: [0.5, 0.5, 0.5],
      rotation: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 12).toArray(),
    } };
    const base = api.commit(api.initialHistory(p.design), { op: "insert", object: source });
    const copy = (object, transform = object.transform) => ({
      ...api.pasteDesignObjects([object], object.plateId, [0, 0, 0], randomUUID)[0], transform,
    });
    const seed = copy(source);
    const inserted = api.commitDuplicate(base, source, seed);
    assert.equal(inserted.duplicate.copyId, seed.id);
    assert.equal(api.repeatedDuplicateTransform(source.transform, seed.transform), undefined);
    const oppositeQuaternion = source.transform.rotation.map(value => -value);
    assert.equal(api.repeatedDuplicateTransform(source.transform, { ...source.transform, rotation: oppositeQuaternion }), undefined);

    const rotationStep = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 6);
    const moved = { ...seed, transform: { translationMm: [76, 45, 15], scale: [0.75, 0.6, 0.5],
      rotation: rotationStep.clone().multiply(new Quaternion(...source.transform.rotation)).toArray() } };
    const configured = api.commit(inserted, { op: "update", object: moved });
    const second = copy(moved, api.repeatedDuplicateTransform(configured.duplicate.reference, moved.transform));
    const repeated = api.commitDuplicate(configured, moved, second);
    const third = copy(second, api.repeatedDuplicateTransform(repeated.duplicate.reference, second.transform));
    const complete = api.commitDuplicate(repeated, second, third);
    const precise = (actual, expected) => actual.forEach((value, axis) => assert.ok(Math.abs(value - expected[axis]) < 1e-9));
    precise(second.transform.translationMm, [122, 58, 15]);
    precise(third.transform.translationMm, [168, 71, 15]);
    precise(second.transform.scale, [1.125, 0.72, 0.5]);
    precise(third.transform.scale, [1.6875, 0.864, 0.5]);
    const expectedRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
      .multiply(new Quaternion(...source.transform.rotation));
    assert.ok(Math.abs(new Quaternion(...third.transform.rotation).dot(expectedRotation)) > 1 - 1e-9);
    const previous = api.undo(complete);
    assert.equal(previous.duplicate.copyId, second.id);
    assert.deepEqual(previous.current.objects, repeated.current.objects);
    assert.deepEqual(api.redo(previous).duplicate, complete.duplicate);
    assert.equal(api.undo(repeated).duplicate.copyId, seed.id);
    const branch = api.commit(previous, { op: "update", object: {
      ...second, transform: { ...second.transform, translationMm: [121, 58, 15] },
    } });
    assert.equal(branch.future.length, 0);
    assert.equal(branch.duplicate.copyId, second.id);
    assert.equal(api.commit(branch, { op: "remove", id: second.id }).duplicate, undefined);

    const locked = api.commit(configured, { op: "object-state", ids: [moved.id], field: "locked", enabled: true });
    assert.equal(api.commitDuplicate(locked, locked.current.objects[1], second), locked);
    const hidden = api.commit(configured, { op: "object-state", ids: [moved.id], field: "hidden", enabled: true });
    assert.equal(api.commitDuplicate(hidden, hidden.current.objects[1], second), hidden);
    assert.throws(() => api.repeatedDuplicateTransform(source.transform, {
      ...source.transform, scale: [99, 1, 1],
    }), /scale range/);
    const sideCopy = api.duplicateObject(source, randomUUID(), p.plate.sizeMm, [api.checkFit(source, p.plate.sizeMm)]);
    const beside = api.commitDuplicate(base, source, sideCopy);
    const nextSide = api.repeatedDuplicateTransform(beside.duplicate.reference, sideCopy.transform);
    const sideStep = sideCopy.transform.translationMm[0] - source.transform.translationMm[0];
    assert.equal(nextSide.translationMm[0] - sideCopy.transform.translationMm[0], sideStep);

    p.title = "Repeated duplicate transforms";
    p.design = complete.current;
    const archive = api.encodeProject(p, "0.5.51");
    const reopened = api.decodeProject(archive);
    assert.deepEqual(reopened.design.objects, p.design.objects);
    assert.equal(api.initialHistory(reopened.design).duplicate, undefined);
    const stl = await request({ op: "export", objects: reopened.design.objects, meshes: {} });
    const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 4);
    const threeMf = await request({ op: "export-3mf", objects: reopened.design.objects, meshes: {} });
    const contents = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal([...contents.matchAll(/<item /g)].length, 4);
    if (process.env.STUDIO_REPEAT_DUPLICATE_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_REPEAT_DUPLICATE_EVIDENCE;
      await writeFile(`${folder}/repeat-duplicate-example.3dstudio`, archive);
      await writeFile(`${folder}/repeat-duplicate-example.stl`, stl);
      await writeFile(`${folder}/repeat-duplicate-example.3mf`, threeMf);
      await writeFile(`${folder}/transform-checks.json`, JSON.stringify({
        transforms: reopened.design.objects.map(object => object.transform), stlShells: report.shells, threeMfItems: 4,
        geometryReopened: true, sequenceRestoredByUndo: true, sequenceRestoredByRedo: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Design selection operations align with one reference and preserve Boolean regions", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?selection-operations");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = (name, translationMm, size = [20, 20, 10]) => {
      const object = api.createPrimitive("box", p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, name, transform: { ...neutral, translationMm },
        source: { ...object.source, parameters: { widthMm, depthMm, heightMm } } };
    };
    const first = box("Left block", [80, 80, 5]);
    const middle = box("Middle block", [90, 80, 5]);
    const last = box("Right block", [100, 80, 5]);
    const original = [first, middle, last];
    const base = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: original });
    const alignInput = [first, box("Other", [90, 60, 8]), box("Reference", [110, 75, 11], [26, 14, 12])];
    const reports = await request({ op: "check-plate", objects: alignInput, meshes: {}, plate: p.plate.sizeMm });
    const aligned = api.alignDesignSelection(alignInput, alignInput[2].id, reports, ["unchanged", "center", "min"]);
    assert.equal(aligned[2], alignInput[2]);
    assert.deepEqual(aligned[0].transform.translationMm, [80, 75, 10]);
    assert.deepEqual(aligned[1].transform.translationMm, [90, 75, 10]);
    assert.throws(() => api.alignDesignSelection([{ ...first, locked: true }, ...alignInput.slice(1)],
      alignInput[2].id, reports, ["min", "min", "min"]), /unlock/);
    const beforeAlign = api.commit(api.initialHistory(p.design), { op: "insert-many", objects: alignInput });
    const alignedHistory = api.commit(beforeAlign, { op: "update-many", objects: aligned });
    assert.deepEqual(api.undo(alignedHistory).current.objects, alignInput);

    const union = await request({ op: "solid-group", objects: original, meshes: {} });
    assert.ok(Math.abs(union.volumeMm3 - 8000) < 0.00001);
    const shared = await request({ op: "boolean", mode: "intersection", objects: [first, middle], meshes: {} });
    assert.ok(Math.abs(shared.volumeMm3 - 2000) < 0.00001);
    const divide = objects => request({ op: "divide-solids", objects, meshes: {} });
    const regions = await divide([first, middle]);
    assert.deepEqual(regions.map(part => part.region), ["first", "shared", "second"]);
    assert.deepEqual(regions.map(part => Math.round(part.volumeMm3)), [2000, 2000, 2000]);
    assert.deepEqual(regions.map(part => part.centerMm[0]), [75, 85, 95]);
    const nested = await divide([first, box("Inner", [80, 80, 5], [8, 8, 4])]);
    assert.deepEqual(nested.map(part => part.region), ["first", "shared"]);
    assert.ok(Math.abs(nested.reduce((sum, part) => sum + part.volumeMm3, 0) - 4000) < 0.00001);
    await assert.rejects(() => divide([first, last]), /shared volume/);
    await assert.rejects(() => divide([first, box("Coincident", [80, 80, 5])]), /coincide/);
    await assert.rejects(() => divide([first, api.setHole(middle, true)]), /two different solids/);

    const assets = [];
    const meshes = {};
    const replacement = regions.map((part, i) => {
      const path = `assets/${randomUUID()}.stl`;
      assets.push({ path, name: part.region, bytes: part.bytes });
      meshes[path] = part.mesh;
      return { id: i === 0 ? first.id : randomUUID(), plateId: p.plate.id, name: part.region,
        source: { kind: "mesh", assetPath: path, dimensionsMm: part.mesh.dimensionsMm },
        transform: { ...neutral, translationMm: part.centerMm } };
    });
    const after = api.commit(base, { op: "replace-objects", removeIds: [first.id, middle.id], objects: replacement });
    assert.deepEqual(api.undo(after).current.objects, original);
    assert.deepEqual(api.redo(api.undo(after)).current.objects, [last, ...replacement]);
    p.design = { ...after.current, objects: replacement };
    p.assets = assets;
    p.title = "Design Divide example";
    const archive = api.encodeProject(p, "0.5.52");
    const reopened = api.decodeProject(archive);
    assert.deepEqual(reopened.design.objects, replacement);
    const threeMf = await request({ op: "export-3mf", objects: replacement, meshes });
    const xml = new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]);
    assert.equal([...xml.matchAll(/<item /g)].length, 3);
    const parts = await request({ op: "slice-parts", objects: replacement, meshes });
    for (const stl of parts) {
      const { report } = await request({ op: "inspect", mesh: api.parseStl(stl) });
      assert.equal(report.manifold, "solid");
      assert.equal(report.shells, 1);
    }
    if (process.env.STUDIO_SELECTION_OPS_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_SELECTION_OPS_EVIDENCE;
      await writeFile(`${folder}/selection-input.3dstudio`, api.encodeProject({ ...p,
        title: "Design selection inputs", design: { ...base.current, objects: [first, middle] }, assets: [],
      }, "0.5.52"));
      await writeFile(`${folder}/divide-example.3dstudio`, archive);
      await writeFile(`${folder}/divided-regions.3mf`, threeMf);
      for (const [index, part] of parts.entries()) await writeFile(`${folder}/${regions[index].region}.stl`, part);
      await writeFile(`${folder}/geometry-checks.json`, JSON.stringify({
        unionMm3: union.volumeMm3, intersectionMm3: shared.volumeMm3,
        division: regions.map(({ region, centerMm, volumeMm3 }) => ({ region, centerMm, volumeMm3 })),
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Design bundles preserve parts, transform as a selection, and reopen", async () => {
  const p = project();
  const sameSnapshot = (actual, expected) => {
    assert.equal(actual.objects, expected.objects);
    assert.deepEqual(actual.bundles, expected.bundles);
  };
  const box = { ...api.createPrimitive("box", p, randomUUID()), name: "Bundle box",
    transform: { ...neutral, translationMm: [85, 85, 10] } };
  const cylinder = { ...api.createPrimitive("cylinder", p, randomUUID()), name: "Bundle cylinder",
    transform: { ...neutral, translationMm: [135, 85, 10] } };
  const spare = api.createPrimitive("sphere", p, randomUUID());
  const objects = [box, cylinder];
  const memberIds = objects.map(object => object.id);
  const bundle = { id: randomUUID(), memberIds };
  const base = api.initialHistory({ ...p.design, objects });
  const grouped = api.commit(base, { op: "bundle", bundle });
  assert.equal(grouped.current.objects, objects);
  sameSnapshot(api.undo(grouped).current, base.current);
  sameSnapshot(api.redo(api.undo(grouped)).current, grouped.current);
  assert.equal(api.commit(grouped, { op: "bundle", bundle }), grouped);
  assert.equal(api.commit(base, { op: "bundle", bundle: { ...bundle, memberIds: [box.id, box.id] } }), base);
  assert.equal(api.commit(base, { op: "bundle", bundle: { ...bundle, memberIds: [box.id, spare.id] } }), base);

  const index = new Map(memberIds.map(id => [id, bundle]));
  assert.deepEqual(api.expandBundleSelection([cylinder.id, box.id], index), memberIds);
  assert.deepEqual(api.updateSelection([...memberIds, spare.id], api.expandBundleSelection([cylinder.id], index), "toggle"), [spare.id]);
  const pivot = [110, 85, 10];
  const cases = [
    ["translate", { ...neutral, translationMm: [120, 100, 10] }, [[95, 100, 10], [145, 100, 10]]],
    ["rotate", { ...neutral, translationMm: pivot, rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }, [[110, 60, 10], [110, 110, 10]]],
    ["scale", { ...neutral, translationMm: pivot, scale: [1.4, 1.4, 1.4] }, [[75, 85, 10], [145, 85, 10]]],
  ];
  for (const [tool, candidate, expected] of cases) {
    const edited = api.groupViewportTransform(objects, pivot, candidate, tool);
    assert.deepEqual(edited.objects.map(object => object.transform.translationMm.map(Math.round)), expected);
    const transformed = api.commit(grouped, { op: "update-many", objects: edited.objects });
    assert.deepEqual(transformed.current.bundles, [bundle]);
    sameSnapshot(api.undo(transformed).current, grouped.current);
  }

  const unbundle = { op: "unbundle", ids: [bundle.id] };
  const released = api.commit(grouped, unbundle);
  assert.equal(released.current.bundles, undefined);
  assert.equal(released.current.objects, objects);
  sameSnapshot(api.undo(released).current, grouped.current);
  sameSnapshot(api.redo(api.undo(released)).current, released.current);
  const locked = api.commit(grouped, { op: "object-state", ids: [box.id], field: "locked", enabled: true });
  assert.equal(api.commit(locked, unbundle), locked);
  const removed = api.commit(grouped, { op: "remove", id: cylinder.id });
  assert.equal(removed.current.bundles, undefined);
  sameSnapshot(api.undo(removed).current, grouped.current);
  const copies = api.pasteDesignObjects(objects, p.plate.id, [0, 50, 0], randomUUID);
  const pastedBundle = { id: randomUUID(), memberIds: copies.map(object => object.id) };
  const pasted = api.commit(grouped, { op: "insert-many", objects: copies, bundles: [pastedBundle] });
  assert.deepEqual(pasted.current.bundles, [bundle, pastedBundle]);
  sameSnapshot(api.undo(pasted).current, grouped.current);

  const input = { ...p, title: "Bundle input", design: base.current,
    filamentPlan: { colors: { [box.id]: 0, [cylinder.id]: 1 }, profiles: {} } };
  const output = { ...input, title: "Design Bundle example", design: grouped.current };
  const initialArchive = api.encodeProject(input, "0.5.53");
  const archive = api.encodeProject(output, "0.5.53");
  const version = bytes => JSON.parse(new TextDecoder().decode(api.readZip(bytes).get("manifest.json"))).schemaVersion;
  assert.equal(version(initialArchive), 5);
  assert.equal(version(archive), 24);
  const reopened = api.decodeProject(archive);
  assert.deepEqual(reopened.design.objects, objects);
  assert.deepEqual(reopened.design.bundles, [bundle]);
  assert.deepEqual(reopened.filamentPlan, input.filamentPlan);
  const otherPlate = api.newProject(randomUUID(), randomUUID(), p.createdAt);
  const multiPlate = api.encodeProject({ ...otherPlate, otherPlates: [{
    plate: reopened.plate, design: reopened.design, filamentPlan: reopened.filamentPlan,
  }] }, "0.5.53");
  assert.equal(version(multiPlate), 24);
  assert.deepEqual(api.decodeProject(multiPlate).otherPlates[0].design.bundles, [bundle]);
  for (const bundles of [[{ ...bundle, memberIds: [box.id, spare.id] }], [bundle, pastedBundle], [], null]) {
    assert.throws(() => api.encodeProject({ ...output, design: { ...output.design, bundles } }, "0.5.53"));
  }

  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?design-bundle");
    const request = async (op, objects) => {
      await self.onmessage({ data: { id: 1, op, objects, meshes: {} } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const stl = await request("export", reopened.design.objects);
    assert.deepEqual(stl, await request("export", api.decodeProject(initialArchive).design.objects));
    const threeMf = await request("export-3mf", reopened.design.objects);
    const xml = bytes => new TextDecoder().decode(unzipSync(bytes)["3D/3dmodel.model"]);
    assert.equal(xml(threeMf), xml(await request("export-3mf", api.decodeProject(initialArchive).design.objects)));
    assert.equal([...xml(threeMf).matchAll(/<item /g)].length, 2);
    const sliceParts = await request("slice-parts", reopened.design.objects);
    assert.equal(sliceParts.length, 2);
    assert.deepEqual(sliceParts, await request("slice-parts", api.decodeProject(initialArchive).design.objects));
    if (process.env.STUDIO_BUNDLE_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_BUNDLE_EVIDENCE;
      await writeFile(`${folder}/bundle-input.3dstudio`, initialArchive);
      await writeFile(`${folder}/bundle-example.3dstudio`, archive);
      await writeFile(`${folder}/bundle-example.stl`, stl);
      await writeFile(`${folder}/bundle-example.3mf`, threeMf);
      await writeFile(`${folder}/bundle-checks.json`, JSON.stringify({
        memberIds, bundleId: bundle.id, transforms: cases.map(([tool, , positionsMm]) => ({ tool, positionsMm })),
        threeMfBuildItems: 2, unchangedStl: true, unchangedSliceParts: 2, retainedFilamentAssignments: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Design colors survive native archives and follow the exposed Boolean faces", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?design-colors");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = (name, x, size, color) => {
      const object = api.createPrimitive("box", p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, name, transform: { ...neutral, translationMm: [x, 85, heightMm / 2] },
        source: { ...object.source, parameters: { widthMm, depthMm, heightMm } }, color };
    };
    const red = box("Left block", 80, [20, 20, 10], "#cf423b");
    const blue = box("Right block", 95, [20, 20, 10], "#4279c7");
    const cutter = { ...box("Through cut", 75, [4, 4, 14], "#eacf47"), role: "hole",
      transform: { ...neutral, translationMm: [75, 85, 5] } };
    const members = [red, blue, cutter];
    const result = await request({ op: "solid-group", objects: members, meshes: {} });
    assert.ok(Math.abs(result.volumeMm3 - 6840) < 1e-6);
    const { positions, groupFaceMembers } = api.parseStl(result.bytes);
    assert.deepEqual(groupFaceMembers, result.mesh.groupFaceMembers);
    assert.equal(groupFaceMembers.length, positions.length / 9);
    assert.deepEqual([...new Set(groupFaceMembers)].sort(), [0, 1, 2]);
    const verifyPlane = (worldX, expected) => {
      const matchingFaces = groupFaceMembers.filter((_, face) =>
        [0, 3, 6].every(offset => Math.abs(positions[face * 9 + offset] + result.centerMm[0] - worldX) < 1e-6));
      assert.ok(matchingFaces.length >= 2);
      assert.ok(matchingFaces.every(member => member === expected));
    };
    verifyPlane(70, 1);
    verifyPlane(105, 2);
    verifyPlane(73, 0);
    verifyPlane(77, 0);

    const assetPath = `assets/${randomUUID()}.stl`;
    const group = { id: randomUUID(), name: "Color group", plateId: p.plate.id, color: "#786e62",
      colorMode: "members", source: { kind: "mesh", assetPath, dimensionsMm: result.mesh.dimensionsMm },
      transform: { ...neutral, translationMm: result.centerMm }, group: { members, centerMm: result.centerMm } };
    const separate = box("Separate sample", 145, [15, 15, 10], "#339966");
    const objectList = [group, separate];
    const meshes = { [assetPath]: result.mesh };
    const input = { ...p, title: "Multicolor group example", design: { ...p.design, objects: objectList },
      assets: [{ path: assetPath, name: "Color group.stl", bytes: result.bytes }],
      filamentPlan: { colors: { [group.id]: 1, [separate.id]: 0 }, profiles: {} } };
    const bytes = api.encodeProject(input, "0.5.54");
    const schema = data => JSON.parse(new TextDecoder().decode(api.readZip(data).get("manifest.json"))).schemaVersion;
    assert.equal(schema(bytes), 25);
    const reopened = api.decodeProject(bytes);
    assert.deepEqual(reopened.design.objects, objectList);
    assert.deepEqual(reopened.filamentPlan, input.filamentPlan);
    assert.deepEqual(api.parseStl(reopened.assets[0].bytes).groupFaceMembers, groupFaceMembers);
    assert.deepEqual(api.designFacePalette(reopened.design.objects[0], "#808080"),
      ["#786e62", "#cf423b", "#4279c7", "#786e62"]);
    const { colorMode, ...single } = group;
    assert.equal(api.designFacePalette(single, "#808080"), undefined);
    const base = api.initialHistory(input.design);
    const recolored = { ...group, group: { ...group.group, members: [{ ...red, color: "#3f995f" }, blue, cutter] } };
    const edited = api.commit(base, { op: "update", object: recolored });
    assert.equal(api.designFacePalette(edited.current.objects[0], "#808080")[1], "#3f995f");
    assert.deepEqual(api.undo(edited).current.objects, objectList);
    assert.deepEqual(api.pasteDesignObjects(objectList, p.plate.id, [0, 0, 0], randomUUID)[0].group.members.map(m => m.color),
      members.map(m => m.color));
    assert.deepEqual(members.map(member => api.memberOnPlate(group, member).color), members.map(member => member.color));

    for (const item of [{ ...group, color: "red" }, { ...separate, colorMode: "members" }, { ...group, colorMode: "swatches" }]) {
      assert.throws(() => api.encodeProject({ ...input, design: { ...p.design, objects: item.id === group.id ? [item, separate] : [group, item] } }, "0.5.54"));
    }
    const stl = await request({ op: "export", objects: objectList, meshes });
    assert.deepEqual(stl, await request({ op: "export", objects: [single, separate], meshes }));
    assert.equal(api.parseStl(stl).groupFaceMembers, undefined);
    const parts = await request({ op: "slice-parts", objects: [group, separate], meshes });
    assert.deepEqual(parts, await request({ op: "slice-parts", objects: [single, separate], meshes }));

    if (process.env.STUDIO_COLOR_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_COLOR_EVIDENCE;
      const uncolored = members.map(({ color, ...object }) => object);
      const oldBytes = api.exportStl([{ ...single, transform: neutral }], meshes);
      const { color, ...oldGroup } = single;
      const legacy = api.encodeProject({ ...p, title: "Legacy group example",
        design: { ...p.design, objects: [{ ...oldGroup, group: { ...oldGroup.group, members: uncolored } }] },
        assets: [{ path: assetPath, name: "Legacy group.stl", bytes: oldBytes }] }, "0.5.53");
      assert.equal(schema(legacy), 16);
      assert.equal(api.parseStl(api.decodeProject(legacy).assets[0].bytes).groupFaceMembers, undefined);
      await writeFile(`${folder}/legacy-group.3dstudio`, legacy);
      await writeFile(`${folder}/color-input.3dstudio`, api.encodeProject({ ...p, title: "Color inputs",
        design: { ...p.design, objects: [...uncolored, { ...separate, color: undefined }] } }, "0.5.54"));
      await writeFile(`${folder}/multicolor-example.3dstudio`, bytes);
      await writeFile(`${folder}/multicolor-example.stl`, stl);
      await writeFile(`${folder}/group-face-checks.json`, JSON.stringify({
        schema: schema(bytes), volumeMm3: result.volumeMm3,
        faces: Object.fromEntries([0, 1, 2].map(member => [member, groupFaceMembers.filter(value => value === member).length])),
        verifiedFacePlanes: { "70": "Left block", "105": "Right block", "73": "Cut", "77": "Cut" },
        unchangedSliceInputs: true, originalFilamentAssignments: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Design transparency survives project reopen without changing the solids or slice inputs", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?design-transparency");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = (name, translationMm, size, color) => {
      const object = api.createPrimitive("box", p, randomUUID());
      const [widthMm, depthMm, heightMm] = size;
      return { ...object, name, transform: { ...neutral, translationMm },
        source: { ...object.source, parameters: { widthMm, depthMm, heightMm } }, color };
    };
    const cover = box("Blue cover", [125, 75, 16], [34, 26, 4], "#4279c7");
    const witness = box("Orange block beneath cover", [125, 75, 7], [19, 13, 14], "#e68c3a");
    const left = api.setDesignOpacity(box("Red member", [75, 75, 5], [20, 20, 10], "#cf423b"), 65);
    const right = box("Green member", [90, 75, 5], [20, 20, 10], "#3f995f");
    const members = [left, right];
    const result = await request({ op: "solid-group", objects: members, meshes: {} });
    const assetPath = `assets/${randomUUID()}.stl`;
    const meshes = { [assetPath]: result.mesh };
    const group = { id: randomUUID(), name: "Member color group", plateId: p.plate.id, colorMode: "members",
      source: { kind: "mesh", assetPath, dimensionsMm: result.mesh.dimensionsMm },
      transform: { ...neutral, translationMm: result.centerMm }, group: { members, centerMm: result.centerMm } };
    const original = [cover, witness, group];
    assert.equal(api.setDesignOpacity(cover, 100), cover);
    assert.equal(api.setDesignOpacity({ ...cover, role: "hole" }, 35).opacityPercent, undefined);
    assert.equal(api.setDesignOpacity({ ...cover, locked: true }, 35).opacityPercent, undefined);
    assert.equal(api.setDesignOpacity({ ...cover, hidden: true }, 35).opacityPercent, undefined);
    for (const opacity of [0, 9, 100.1, 110, 33.5, NaN, "40"]) assert.equal(api.setDesignOpacity(cover, opacity), cover);
    const clearCover = api.setDesignOpacity(cover, 25);
    const clearGroup = api.setDesignOpacity(group, 55);
    const base = api.initialHistory({ ...p.design, objects: original });
    const translucent = api.commit(base, { op: "update-many", objects: [clearCover, clearGroup] });
    assert.deepEqual(api.undo(translucent).current.objects, original);
    assert.deepEqual(api.redo(api.undo(translucent)).current.objects, [clearCover, witness, clearGroup]);
    assert.deepEqual(api.setDesignOpacity(clearCover, 100), cover);
    const assets = [{ path: assetPath, name: "Member color group.stl", bytes: result.bytes }];
    const filamentPlan = { colors: { [cover.id]: 1, [witness.id]: 2, [group.id]: 0 }, profiles: {} };
    const input = { ...p, title: "Transparency inputs", assets, filamentPlan,
      design: { ...base.current, objects: [cover, witness, { ...group, group: { ...group.group, members: [
        api.setDesignOpacity(left, 100), right,
      ] } }] } };
    const schema = bytes => JSON.parse(new TextDecoder().decode(api.readZip(bytes).get("manifest.json"))).schemaVersion;
    const opaqueArchive = api.encodeProject(input, "0.5.54");
    assert.equal(schema(opaqueArchive), 25);
    const archive = api.encodeProject({ ...input, title: "Transparency example", design: translucent.current }, "0.5.55");
    assert.equal(schema(archive), 26);
    const reopened = api.decodeProject(archive);
    const reopenedObjects = reopened.design.objects;
    assert.deepEqual(reopenedObjects, [clearCover, witness, clearGroup]);
    assert.deepEqual(reopened.filamentPlan, filamentPlan);
    assert.equal(api.memberOnPlate(reopenedObjects[2], reopenedObjects[2].group.members[0]).opacityPercent, 65);
    assert.equal(api.pasteDesignObjects(reopenedObjects, p.plate.id, [0, 0, 0], randomUUID)[2].opacityPercent, 55);
    assert.deepEqual(api.designFacePalette(reopenedObjects[2], "#707070"), ["#707070", "#cf423b", "#3f995f"]);
    for (const opacityPercent of [0, 9, 100, 29.5, "35", null]) {
      const objects = [{ ...cover, opacityPercent }, witness, group];
      assert.throws(() => api.encodeProject({ ...input, design: { ...p.design, objects } }, "0.5.55"));
    }
    const disguised = unzipSync(archive);
    const manifest = JSON.parse(new TextDecoder().decode(disguised["manifest.json"]));
    disguised["manifest.json"] = new TextEncoder().encode(JSON.stringify({ ...manifest, schemaVersion: 25 }));
    assert.throws(() => api.decodeProject(zipSync(disguised)));
    for (const operation of ["export", "export-3mf", "slice-parts"]) {
      const appearance = await request({ op: operation, objects: reopenedObjects, meshes });
      const opaque = await request({ op: operation, objects: original, meshes });
      const compare = bytes => operation === "export-3mf" ? unzipSync(bytes)["3D/3dmodel.model"] : bytes;
      assert.deepEqual(compare(appearance), compare(opaque), operation);
    }
    if (process.env.STUDIO_TRANSPARENCY_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_TRANSPARENCY_EVIDENCE;
      await writeFile(`${folder}/transparency-input.3dstudio`, opaqueArchive);
      await writeFile(`${folder}/transparency-example.3dstudio`, archive);
      await writeFile(`${folder}/transparency-checks.json`, JSON.stringify({
        schema: schema(archive), coverOpacityPercent: 25, groupOpacityPercent: 55, memberOpacityOnUngroup: 65,
        retainedMemberColors: [left.color, right.color], unchangedStlAndThreeMf: true, unchangedSliceInputs: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Nested groups preserve hole scope, deep edits, hierarchy and placement through reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?nested-groups");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = (name, x, widthMm, depthMm = 20, heightMm = 10) => {
      const object = api.createPrimitive("box", p, randomUUID());
      return { ...object, name, transform: { ...neutral, translationMm: [x, 85, 5] },
        source: { ...object.source, parameters: { widthMm, depthMm, heightMm } } };
    };
    const stock = { ...box("Stock", 80, 20), color: "#cf423b", opacityPercent: 65 };
    const hole = api.setHole(box("Scoped hole", 75, 4, 4, 14), true);
    const side = box("Side block", 95, 20);
    const filler = box("Filler", 78, 12);
    const assets = new Map();
    const meshes = {};
    const volumes = [];
    const build = async (name, members) => {
      const result = await request({ op: "solid-group", objects: members, meshes });
      const path = `assets/${randomUUID()}.stl`;
      assets.set(path, { path, name: `${name}.stl`, bytes: result.bytes });
      meshes[path] = result.mesh;
      volumes.push(Math.round(result.volumeMm3));
      return { id: randomUUID(), plateId: p.plate.id, name,
        source: { kind: "mesh", assetPath: path, dimensionsMm: result.mesh.dimensionsMm },
        transform: { ...neutral, translationMm: result.centerMm }, group: { members, centerMm: result.centerMm } };
    };
    const inner = { ...await build("Inner group", [stock, hole]), colorMode: "members" };
    const middle = await build("Middle group", [inner, side]);
    const root = { ...await build("Outer group", [middle, filler]), colorMode: "members", opacityPercent: 55 };
    assert.deepEqual(volumes, [3840, 6840, 7000]);
    assert.equal(api.groupDepth(root), 3);
    assert.equal(api.designObjectCount([root]), 4);
    assert.equal([...api.designTree([root])].length, 7);
    assert.deepEqual(api.resolveGroupPath(root, [middle.id, inner.id, stock.id]), [root, middle, inner, stock]);
    assert.deepEqual(api.resolveGroupPath(root, [inner.id]), [root]);
    assert.equal(api.objectAssetPaths(root).length, 3);

    const turned = { ...root, transform: { ...root.transform, translationMm: [120, 100, 10],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [2, 2, 2], mirroredX: true } };
    const path = api.resolveGroupPath(turned, [middle.id, inner.id, stock.id]);
    const placed = api.groupPathOnPlate(path);
    assert.deepEqual(placed[3].transform.translationMm.map(Math.round), [120, 115, 10]);
    assert.ok(placed[3].transform.scale.every(value => Math.abs(value - 2) < 1e-7));
    assert.equal(placed[3].transform.mirroredX, true);
    assert.deepEqual(api.memberInGroup(placed[2], placed[3]).transform.translationMm.map(Math.round), stock.transform.translationMm);

    const replacement = { ...stock, source: { ...stock.source, parameters: { ...stock.source.parameters, widthMm: 24 } } };
    const rebuilt = await api.rebuildGroupPath(api.resolveGroupPath(root, [middle.id, inner.id, stock.id]), replacement,
      async group => {
        const result = await build(group.name, group.group.members);
        return api.replaceGroupMesh(group, group.group.members, result.group.centerMm, result.source.assetPath, result.source.dimensionsMm);
      });
    assert.deepEqual(volumes.slice(3), [4640, 7240, 7400]);
    const updated = api.resolveGroupPath(rebuilt, [middle.id, inner.id, stock.id]);
    assert.equal(updated[3], replacement);
    assert.ok(updated.slice(0, 3).every((node, i) => node.source.assetPath !== [root, middle, inner][i].source.assetPath));
    const release = rebuilt.group.members.map(member => api.memberOnPlate(rebuilt, member));
    assert.equal(api.groupDepth(release[0]), 2);
    assert.equal(api.resolveGroupPath(release[0], [inner.id, stock.id]).at(-1).source.parameters.widthMm, 24);

    const initial = api.initialHistory({ ...p.design, objects: [root] });
    const edited = api.commit(initial, { op: "update", object: rebuilt });
    assert.deepEqual(api.undo(edited).current.objects, [root]);
    assert.deepEqual(api.redo(api.undo(edited)).current.objects, [rebuilt]);
    const encoded = (objects, title) => api.encodeProject({ ...p, title, design: { ...p.design, objects },
      assets: [...new Set(objects.flatMap(api.objectAssetPaths))].map(path => assets.get(path)),
    }, "0.5.56");
    const archive = encoded([rebuilt], "Nested groups example");
    const manifest = bytes => JSON.parse(new TextDecoder().decode(api.readZip(bytes).get("manifest.json")));
    assert.equal(manifest(archive).schemaVersion, 27);
    assert.equal(manifest(encoded([inner], "Existing one-level group")).schemaVersion, 26);
    const reopened = api.decodeProject(archive);
    assert.deepEqual(reopened.design.objects[0], rebuilt);
    assert.equal(reopened.assets.length, 3);
    const targetPlate = randomUUID();
    const [copy] = api.pasteDesignObjects(reopened.design.objects, targetPlate, [0, 10, 0], randomUUID);
    const originalIds = new Set([...api.designTree([rebuilt])].map(object => object.id));
    assert.ok([...api.designTree([copy])].every(object => object.plateId === targetPlate && !originalIds.has(object.id)));
    assert.deepEqual(copy.group.members[0].transform, rebuilt.group.members[0].transform);
    assert.deepEqual(copy.transform.translationMm, rebuilt.transform.translationMm.map((value, axis) => value + (axis === 1 ? 10 : 0)));

    const badVersion = unzipSync(archive);
    badVersion["manifest.json"] = new TextEncoder().encode(JSON.stringify({ ...manifest(archive), schemaVersion: 26 }));
    assert.throws(() => api.decodeProject(zipSync(badVersion)));
    let tooDeep = rebuilt;
    for (let depth = 3; depth < 9; depth++) {
      tooDeep = { ...tooDeep, id: randomUUID(), group: { ...tooDeep.group, members: [tooDeep, side] } };
    }
    assert.throws(() => encoded([tooDeep], "Over-depth group"));
    const stl = await request({ op: "export", objects: reopened.design.objects, meshes });
    const inspection = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(inspection.report.manifold, "solid");
    assert.equal(inspection.report.shells, 1);
    const parts = await request({ op: "slice-parts", objects: reopened.design.objects, meshes });
    assert.equal(parts.length, 1);
    const threeMf = await request({ op: "export-3mf", objects: reopened.design.objects, meshes });
    assert.equal([...new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]).matchAll(/<item /g)].length, 1);

    if (process.env.STUDIO_NESTED_GROUP_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_NESTED_GROUP_EVIDENCE;
      await writeFile(`${folder}/nested-input.3dstudio`, encoded([inner, side, filler], "Nested group inputs"));
      await writeFile(`${folder}/nested-example.3dstudio`, archive);
      await writeFile(`${folder}/nested-example.stl`, stl);
      await writeFile(`${folder}/nested-example.3mf`, threeMf);
      await writeFile(`${folder}/nested-geometry-checks.json`, JSON.stringify({
        schema: 27, levels: api.groupDepth(rebuilt), initialVolumesMm3: volumes.slice(0, 3),
        editedVolumesMm3: volumes.slice(3), closedShells: inspection.report.shells, sliceParts: parts.length,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Editable Intersect groups recompute overlap and retain members through reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?editable-intersect");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const box = (name, x, color, widthMm = 20) => {
      const object = api.createPrimitive("box", p, randomUUID());
      return { ...object, name, color, transform: { ...neutral, translationMm: [x, 85, 5] },
        source: { ...object.source, parameters: { widthMm, depthMm: 20, heightMm: 10 } } };
    };
    const stock = { ...box("Stock", 80, "#cf423b"), opacityPercent: 65 };
    const tool = box("Tool", 90, "#4279c7");
    const meshes = {};
    const assets = new Map();
    const build = async (name, objects, operation) => {
      const result = await request({ op: "solid-group", operation, objects, meshes });
      const path = `assets/${randomUUID()}.stl`;
      assets.set(path, { path, name: `${name}.stl`, bytes: result.bytes });
      meshes[path] = result.mesh;
      return { result, path, object: {
        id: randomUUID(), name, plateId: p.plate.id,
        source: { kind: "mesh", assetPath: path, dimensionsMm: result.mesh.dimensionsMm },
        transform: { ...neutral, translationMm: result.centerMm },
        group: { members: objects, centerMm: result.centerMm, ...(operation === "intersection" ? { operation } : {}) },
      } };
    };
    const begun = await build("Intersect group", [stock, tool], "intersection");
    const intersection = { ...begun.object, colorMode: "members", opacityPercent: 55 };
    assert.equal(Math.round(begun.result.volumeMm3), 2000);
    assert.deepEqual(begun.result.mesh.dimensionsMm, [10, 20, 10]);
    assert.deepEqual([...new Set(begun.result.mesh.groupFaceMembers)].sort(), [1, 2]);
    const rootHistory = api.initialHistory({ ...p.design, objects: [stock, tool] });
    const created = api.commit(rootHistory, { op: "replace-objects", removeIds: [stock.id, tool.id], objects: [intersection] });
    assert.deepEqual(api.undo(created).current.objects, [stock, tool]);

    const moveTo = (object, x) => ({ ...object, transform: { ...object.transform, translationMm: [x, 85, 5] } });
    const tryIntersection = objects => request({ op: "solid-group", operation: "intersection", objects, meshes });
    for (const x of [100, 110]) await assert.rejects(tryIntersection([stock, moveTo(tool, x)]), /shared volume/);
    await assert.rejects(tryIntersection([stock, api.setHole(tool, true)]), /two solids/);
    await assert.rejects(tryIntersection([stock]), /two solids/);
    const smaller = box("Contained member", 80, "#4279c7", 10);
    assert.equal(Math.round((await tryIntersection([stock, smaller])).volumeMm3), 2000);

    const moved = moveTo(tool, 95);
    const changedMesh = await build("Edited Intersect group", [stock, moved], "intersection");
    const edited = api.replaceGroupMesh(intersection, [stock, moved], changedMesh.result.centerMm, changedMesh.path,
      changedMesh.result.mesh.dimensionsMm);
    assert.equal(edited.id, intersection.id);
    assert.equal(edited.group.operation, "intersection");
    assert.equal(edited.colorMode, "members");
    assert.equal(edited.opacityPercent, 55);
    assert.equal(Math.round(changedMesh.result.volumeMm3), 1000);
    assert.deepEqual(edited.source.dimensionsMm, [5, 20, 10]);
    const updated = api.commit(created, { op: "update", object: edited });
    assert.deepEqual(api.undo(updated).current.objects, [intersection]);
    assert.deepEqual(api.redo(api.undo(updated)).current.objects, [edited]);

    const cap = box("Next solid", 95, "#3f995f", 12);
    const union = await build("Parent union", [intersection, cap], "union");
    const grandparent = await build("Outer intersection", [union.object, tool], "intersection");
    const path = api.resolveGroupPath(grandparent.object, [union.object.id, intersection.id, tool.id]);
    assert.equal(path.length, 4);
    const operationOrder = [];
    const rebuilt = await api.rebuildGroupPath(path, moved, async group => {
      const { operation, members } = group.group;
      operationOrder.push(operation ?? "union");
      const { result, path } = await build(group.name, members, operation);
      return api.replaceGroupMesh(group, members, result.centerMm, path, result.mesh.dimensionsMm);
    });
    assert.deepEqual(operationOrder, ["intersection", "union", "intersection"]);
    const rebuiltPath = api.resolveGroupPath(rebuilt, [union.object.id, intersection.id, tool.id]);
    assert.deepEqual(rebuiltPath.map(object => object.group?.operation ?? null), ["intersection", null, "intersection", null]);
    assert.equal(rebuiltPath[2].source.dimensionsMm[0], 5);

    const encode = (objects, title) => api.encodeProject({ ...p, title, design: { ...p.design, objects },
      assets: [...new Set(objects.flatMap(api.objectAssetPaths))].map(path => assets.get(path)),
    }, "0.5.57");
    const archive = encode([edited], "Editable Intersect group");
    const schema = bytes => JSON.parse(new TextDecoder().decode(api.readZip(bytes).get("manifest.json"))).schemaVersion;
    assert.equal(schema(archive), 28);
    const reopened = api.decodeProject(archive);
    assert.deepEqual(reopened.design.objects, [edited]);
    const nestedOnly = encode([union.object], "Intersection nested under union");
    assert.equal(schema(nestedOnly), 28);
    assert.equal(api.decodeProject(nestedOnly).design.objects[0].group.members[0].group.operation, "intersection");
    const legacy = zipSync({ ...unzipSync(archive), "manifest.json": new TextEncoder().encode(JSON.stringify({
      ...JSON.parse(new TextDecoder().decode(unzipSync(archive)["manifest.json"])), schemaVersion: 27,
    })) });
    assert.throws(() => api.decodeProject(legacy));
    for (const group of [
      { ...edited.group, operation: "difference" },
      { ...edited.group, members: [stock, api.setHole(tool, true)] },
      { ...edited.group, members: [stock, tool, cap] },
    ]) assert.throws(() => encode([{ ...edited, group }], "Invalid intersection"));
    assert.deepEqual(edited.group.members.map(member => api.memberOnPlate(edited, member)), [stock, moved]);

    const stl = await request({ op: "export", objects: reopened.design.objects, meshes });
    const inspection = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(inspection.report.manifold, "solid");
    assert.equal(inspection.report.shells, 1);
    const outputs = await request({ op: "slice-parts", objects: reopened.design.objects, meshes });
    assert.equal(outputs.length, 1);
    const threeMf = await request({ op: "export-3mf", objects: reopened.design.objects, meshes });
    assert.equal([...new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]).matchAll(/<item /g)].length, 1);

    if (process.env.STUDIO_INTERSECT_GROUP_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_INTERSECT_GROUP_EVIDENCE;
      await writeFile(`${folder}/intersect-input.3dstudio`, encode([stock, tool], "Intersect group inputs"));
      await writeFile(`${folder}/intersect-example.3dstudio`, archive);
      await writeFile(`${folder}/intersect-example.stl`, stl);
      await writeFile(`${folder}/intersect-example.3mf`, threeMf);
      await writeFile(`${folder}/intersection-geometry-checks.json`, JSON.stringify({
        schema: 28, beforeMm3: 2000, afterMm3: 1000, nestedRebuild: operationOrder,
        touchingAndDisjointRejected: true, closedShells: 1, sliceParts: 1,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Freehand sketch contours retain editable points and depth through native reopen", async () => {
  const p = project();
  const dense = Array.from({ length: 361 }, (_, i) => {
    const angle = i * Math.PI / 180;
    return [25 + 18 * Math.cos(angle), 22 + 15 * Math.sin(angle)];
  });
  const curve = api.freehandOutline(dense, 0.115);
  assert.equal(curve.kind, "freehand");
  assert.ok(curve.points.length > api.maxSketchPoints);
  assert.ok(curve.points.length <= api.maxFreehandPoints);
  assert.notDeepEqual(curve.points[0], curve.points.at(-1));
  const contour = api.freehandOutline([[0, 0], [9, 0], [24, 0], [24, 8], [14, 8], [14, 20], [0, 20], [0, 0]], 0.1);
  assert.deepEqual(contour.points, [[0, 0], [24, 0], [24, 8], [14, 8], [14, 20], [0, 20]]);
  assert.throws(() => api.freehandOutline([[1, 1], [3, 3], [4, 4]], 0.1));
  assert.throws(() => api.freehandOutline([[1, 1], [15, 15], [1, 15], [15, 1]], 0.1), /crossing/);
  assert.throws(() => api.freehandOutline([[NaN, 8], [12, 12], [1, 5]], 0.1));
  const sketch = { outline: curve, cutouts: [{ kind: "circle", center: [25, 22], diameter: 6 }], depth: 5 };
  assert.equal(api.sketchIssue(sketch), undefined);

  const area = Math.abs(api.signedSketchArea(curve.points)) - Math.abs(api.signedSketchArea(api.cutoutPoints(sketch.cutouts[0])));
  const object = { ...api.createPrimitive("box", p, randomUUID()), name: "Freehand extrusion",
    source: { kind: "extrusion", sketch }, transform: { ...neutral, translationMm: [100, 90, 2.5] } };
  const inserted = api.commit(api.initialHistory(p.design), { op: "insert", object });
  assert.deepEqual(api.undo(inserted).current.objects, []);
  assert.deepEqual(api.redo(api.undo(inserted)).current.objects, [object]);
  const points = curve.points.map(([x, y], index) => [index === 0 ? x + 0.25 : x, y]);
  const revised = { ...sketch, outline: { kind: "freehand", points }, depth: 8 };
  const edited = api.changeExtrudedSketch(object, revised);
  assert.equal(edited.transform.translationMm[2], 4);
  const updated = api.commit(inserted, { op: "update", object: edited });
  assert.deepEqual(api.undo(updated).current.objects, [object]);
  const encode = node => api.encodeProject({ ...p, design: { ...p.design, objects: [node] } }, "0.5.58");
  const archive = encode(edited);
  const schema = bytes => JSON.parse(new TextDecoder().decode(api.readZip(bytes).get("manifest.json"))).schemaVersion;
  assert.equal(schema(archive), 29);
  assert.equal(schema(encode({ ...object, source: { ...object.source, sketch: { ...sketch, outline: { kind: "rectangle", width: 50, length: 45 } } } })), 17);
  const results = api.decodeProject(archive).design.objects;
  assert.deepEqual(results, [edited]);
  const disguised = unzipSync(archive);
  const manifest = JSON.parse(new TextDecoder().decode(disguised["manifest.json"]));
  disguised["manifest.json"] = new TextEncoder().encode(JSON.stringify({ ...manifest, schemaVersion: 28 }));
  assert.throws(() => api.decodeProject(zipSync(disguised)));

  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?design-freehand");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const dimensions = api.sketchDimensions(revised);
    const measured = await request({ op: "measure-design", object });
    assert.ok(Math.abs(measured.volumeMm3 - area * 5) < 0.005);
    const stl = await request({ op: "export", objects: results, meshes: {} });
    const inspection = await request({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(inspection.report.manifold, "solid");
    assert.equal(inspection.report.shells, 1);
    const threeMf = await request({ op: "export-3mf", objects: results, meshes: {} });
    assert.equal([...new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]).matchAll(/<item /g)].length, 1);
    const parts = await request({ op: "slice-parts", objects: results, meshes: {} });
    assert.equal(parts.length, 1);
    if (process.env.STUDIO_SCRIBBLE_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_SCRIBBLE_EVIDENCE;
      await writeFile(`${folder}/freehand-example.3dstudio`, archive);
      await writeFile(`${folder}/freehand-example.stl`, stl);
      await writeFile(`${folder}/freehand-example.3mf`, threeMf);
      await writeFile(`${folder}/freehand-geometry-checks.json`, JSON.stringify({
        samples: dense.length, editablePoints: curve.points.length, dimensionsMm: dimensions, originalVolumeMm3: measured.volumeMm3,
        degenerateAndCrossingOutlinesRejected: true, schema: 29, closedShells: inspection.report.shells, sliceParts: parts.length,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("SVG regions keep scale, layout and editable cutouts through extrusion and reopen", async () => {
  assert.deepEqual(api.svgProfileScale("2in", "1in", "10 20 200 100", null), [0.254, 0.254]);
  assert.deepEqual(api.svgProfileScale("60mm", "60mm", "0 0 60 40", "xMidYMid meet"), [1, 1]);
  assert.deepEqual(api.svgProfileScale("60mm", "60mm", "0 0 60 40", "none"), [1, 1.5]);
  assert.deepEqual(api.svgProfileScale(null, null, null, null), [25.4 / 96, 25.4 / 96]);
  assert.throws(() => api.svgProfileScale("100%", "4mm", "0 0 10 10", null));
  assert.throws(() => api.svgProfileScale("20mm", null, "0 0 0 2", null));
  assert.throws(() => api.svgProfileScale("20mm", null, "0 0 4 2", "xMidYMid slice"));
  const rectangle = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const shapes = [
    { outline: rectangle(0, 0, 40, 24), holes: [rectangle(5, 10, 8, 6), rectangle(23, 10, 8, 6)] },
    { outline: rectangle(45, 5, 10, 7), holes: [] },
  ];
  const imported = api.svgRegions(shapes, [1, 1], 1);
  assert.deepEqual(imported.dimensionsMm, [55, 24]);
  assert.deepEqual(imported.regions.map(region => region.origin), [[0, 0], [45, 12]]);
  const first = imported.regions[0].sketch;
  assert.equal(first.outline.kind, "svg");
  assert.ok(first.cutouts.every(cutout => cutout.kind === "polygon"));
  assert.equal(api.sketchIssue(first), undefined);
  assert.throws(() => api.svgRegions([{ ...shapes[0], holes: [rectangle(39, 10, 4, 4)] }], [1, 1]));
  assert.throws(() => api.svgRegions([{ ...shapes[0], outline: rectangle(0, 0, 1001, 20) }], [1, 1]));
  assert.throws(() => api.svgRegions([{ ...shapes[0], holes: [[[5, 5], [10, 10], [5, 10], [10, 5]]] }], [1, 1]));

  const p = project();
  const objects = imported.regions.map(({ sketch, origin }, i) => {
    const original = api.createPrimitive("box", p, randomUUID());
    const { center } = api.sketchBounds(sketch.outline);
    return { ...original, name: `SVG region ${i + 1}`, source: { kind: "extrusion", sketch },
      transform: { ...neutral, translationMm: [100 + origin[0] + center[0], 85 + origin[1] + center[1], 2.5] } };
  });
  const base = api.initialHistory(p.design);
  const inserted = api.commit(base, { op: "insert-many", objects });
  assert.deepEqual(api.undo(inserted).current.objects, []);
  assert.deepEqual(api.redo(api.undo(inserted)).current.objects, objects);
  const editedSketch = { ...first, depth: 7, cutouts: first.cutouts.map((cutout, index) => index === 0
    ? { ...cutout, points: cutout.points.map(([x, y]) => [x + 1, y]) } : cutout) };
  const edited = api.changeExtrudedSketch(objects[0], editedSketch);
  assert.equal(edited.transform.translationMm[2], 3.5);
  const updated = api.commit(inserted, { op: "update", object: edited });
  assert.deepEqual(api.undo(updated).current.objects, objects);
  const archive = api.encodeProject({ ...p, design: updated.current }, "0.5.59");
  const entries = unzipSync(archive);
  const manifest = JSON.parse(new TextDecoder().decode(entries["manifest.json"]));
  assert.equal(manifest.schemaVersion, 30);
  const reopened = api.decodeProject(archive);
  assert.deepEqual(reopened.design.objects, [edited, objects[1]]);
  entries["manifest.json"] = new TextEncoder().encode(JSON.stringify({ ...manifest, schemaVersion: 29 }));
  assert.throws(() => api.decodeProject(zipSync(entries)));

  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?svg-profiles");
    const call = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const measure = await call({ op: "measure-design", object: edited });
    assert.equal(Math.round(measure.volumeMm3), (40 * 24 - 2 * 8 * 6) * 7);
    const stl = await call({ op: "export", objects: reopened.design.objects, meshes: {} });
    const { report } = await call({ op: "inspect", mesh: api.parseStl(stl) });
    assert.equal(report.manifold, "solid");
    assert.equal(report.shells, 2);
    const threeMf = await call({ op: "export-3mf", objects: reopened.design.objects, meshes: {} });
    assert.equal([...new TextDecoder().decode(unzipSync(threeMf)["3D/3dmodel.model"]).matchAll(/<item /g)].length, 2);
    const pieces = await call({ op: "slice-parts", objects: reopened.design.objects, meshes: {} });
    assert.equal(pieces.length, 2);
    if (process.env.STUDIO_SVG_EVIDENCE) {
      const { writeFile } = await import("node:fs/promises");
      const folder = process.env.STUDIO_SVG_EVIDENCE;
      await writeFile(`${folder}/svg-profile-example.3dstudio`, archive);
      await writeFile(`${folder}/svg-profile-example.stl`, stl);
      await writeFile(`${folder}/svg-profile-example.3mf`, threeMf);
      await writeFile(`${folder}/svg-geometry-checks.json`, JSON.stringify({
        extentMm: imported.dimensionsMm, originsMm: imported.regions.map(region => region.origin),
        volumeMm3: measure.volumeMm3, cutouts: first.cutouts.length, schema: manifest.schemaVersion, sliceParts: pieces.length,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("Selected sketch SVG exports preserve scale, shape cutouts and relative profile placement", async () => {
  const p = project();
  const object = (name, sketch, transform) => ({ ...api.createPrimitive("box", p, randomUUID()),
    name, source: { kind: "extrusion", sketch }, transform: { ...neutral, ...transform } });
  const panel = object("Panel sketch", { outline: { kind: "rectangle", width: 36, length: 24 },
    cutouts: [{ kind: "circle", center: [10, 10], diameter: 6 },
      { kind: "rectangle", center: [26, 12], width: 8, length: 6 }], depth: 8 }, { translationMm: [87, 108, 4] });
  const bracket = object("Rotated bracket", { outline: { kind: "bracket", width: 18, length: 12, legX: 7, legY: 5 },
    cutouts: [], depth: 6 }, { translationMm: [132, 111, 3], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], mirroredX: true });
  const spare = { ...api.createPrimitive("box", p, randomUUID()), name: "Unselected box" };
  const files = [panel, bracket];
  const baseline = structuredClone(files);
  const bytes = api.exportSketchSvg(files);
  assert.deepEqual(files, baseline);
  assert.throws(() => api.exportSketchSvg([panel, spare]), /sketch extrusions/);
  const svg = new TextDecoder().decode(bytes);
  assert.match(svg, /width="69mm" height="24mm" viewBox="0 0 69 24"/);
  const paths = [...svg.matchAll(/<path fill-rule="evenodd" d="([^"]+)"\/>/g)].map(match => {
    const loops = [...match[1].matchAll(/M ([0-9.e+\- ]+) Z/g)].map(match => {
      const coordinates = match[1].trim().split(/\s+/).map(Number);
      return Array.from({ length: coordinates.length / 2 }, (_, i) => coordinates.slice(i * 2, i * 2 + 2));
    });
    return { outline: loops[0], holes: loops.slice(1) };
  });
  assert.equal(paths.length, 2);
  const imported = api.svgRegions(paths, api.svgProfileScale("69mm", "24mm", "0 0 69 24", null));
  assert.deepEqual(imported.dimensionsMm, [69, 24]);
  assert.deepEqual(imported.regions.map(region => region.origin), [[0, 0], [57, 6]]);
  assert.deepEqual(imported.regions.map(region => api.sketchDimensions(region.sketch)), [[36, 24, 5], [12, 18, 5]]);
  assert.deepEqual(imported.regions.map(region => region.sketch.cutouts.length), [2, 0]);
  const sourceArea = points => Math.abs(api.signedSketchArea(points));
  const importedCuts = imported.regions[0].sketch.cutouts;
  assert.equal(importedCuts[0].points.length, 64);
  panel.source.sketch.cutouts.forEach((cutout, i) => {
    assert.ok(Math.abs(sourceArea(api.cutoutPoints(cutout)) - sourceArea(importedCuts[i].points)) < 0.00001);
  });
  assert.equal(sourceArea(api.outlinePoints(bracket.source.sketch.outline)), sourceArea(api.outlinePoints(imported.regions[1].sketch.outline)));
  const tilted = { ...panel, transform: { ...panel.transform, rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] } };
  assert.match(new TextDecoder().decode(api.exportSketchSvg([tilted])), /width="36mm" height="24mm"/);
  assert.throws(() => api.exportSketchSvg([tilted, bracket]), /parallel workplanes/);
  const scaled = { ...panel, transform: { ...panel.transform, scale: [0.5, 2, 1] } };
  assert.match(new TextDecoder().decode(api.exportSketchSvg([scaled])), /width="18mm" height="48mm"/);

  if (process.env.STUDIO_SVG_EXPORT_EVIDENCE) {
    const { writeFile } = await import("node:fs/promises");
    const folder = process.env.STUDIO_SVG_EXPORT_EVIDENCE;
    const input = api.encodeProject({ ...p, title: "Selected SVG round trip", design: { ...p.design, objects: [...files, spare] } }, "0.5.60");
    await writeFile(`${folder}/selection-input.3dstudio`, input);
    await writeFile(`${folder}/automated-export.svg`, bytes);
    await writeFile(`${folder}/automated-round-trip.json`, JSON.stringify({
      dimensionsMm: imported.dimensionsMm, profileOriginsMm: imported.regions.map(region => region.origin),
      importedCutoutVertexCounts: importedCuts.map(cutout => cutout.points.length), tiltedSketchSupported: true,
      inputObjects: 3, exportedProfiles: paths.length,
    }, null, 2) + "\n");
  }
});

test("orthographic principal views keep screen scale at every depth and aim along the exact axes", () => {
  const center = new Vector3(30, 40, 50);
  const aspect = 1.6;
  const perspective = new PerspectiveCamera(api.perspectiveFov, aspect);
  perspective.position.copy(center).add(new Vector3(0, 0, 120));
  perspective.lookAt(center);
  perspective.updateMatrixWorld();
  const height = api.visibleHeight(perspective, center);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
  api.setOrthographicFrustum(camera, height, aspect);
  const raycaster = new Raycaster();
  const directions = { top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0] };

  for (const [view, normal] of Object.entries(directions)) {
    api.alignPrincipalView(camera, center, view, 1000);
    const backward = new Vector3(...normal);
    const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    assert.ok(camera.getWorldDirection(new Vector3()).add(backward).length() < 1e-12, view);
    assert.ok(up.distanceTo(new Vector3(...(normal[2] ? [0, 1, 0] : [0, 0, 1]))) < 1e-12, view);
    for (const depth of [-60, 0, 60]) {
      const start = center.clone().addScaledVector(backward, depth);
      const projected = start.clone().project(camera);
      const dx = start.clone().addScaledVector(right, 20).project(camera).x - projected.x;
      const dy = start.clone().addScaledVector(up, 20).project(camera).y - projected.y;
      assert.ok(Math.abs(dx * aspect - 40 / height) < 1e-12, view);
      assert.ok(Math.abs(dy - 40 / height) < 1e-12, view);
    }
    raycaster.setFromCamera(new Vector2(0.25, -0.35), camera);
    assert.ok(raycaster.ray.direction.clone().add(backward).length() < 1e-12, view);
  }

  camera.zoom = 2;
  api.setOrthographicFrustum(camera, height, 0.75);
  assert.equal(api.visibleHeight(camera, center), height / 2);
  assert.ok(Math.abs((camera.right - camera.left) / camera.zoom - height * 0.75 / 2) < 1e-12);
});

test("material mass uses verified volume and the selected density in consistent units", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?material-mass");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const primitive = (kind, [widthMm, depthMm, heightMm]) => {
      const object = api.createPrimitive(kind, p, randomUUID());
      object.source.parameters = { widthMm, depthMm, heightMm };
      return object;
    };
    const box = primitive("box", [20, 30, 40]);
    const wedge = primitive("wedge", [24, 32, 18]);
    wedge.transform = { ...neutral, translationMm: [112, 95, 18], mirroredX: true, scale: [1.5, 0.5, 2] };
    const bored = await request({ op: "solid-group", objects: [
      { ...primitive("box", [40, 30, 20]), transform: { ...neutral, translationMm: [80, 80, 10] } },
      { ...primitive("box", [10, 10, 24]), transform: { ...neutral, translationMm: [85, 80, 10] }, role: "hole" },
    ], meshes: {} });
    const cut = { ...imported(ids.original, bored.mesh.dimensionsMm),
      transform: { ...neutral, translationMm: bored.centerMm } };
    const cases = [
      { name: "Box, PLA", object: box, volume: 24000, density: api.inspectionMaterials.pla.density, grams: 29.76 },
      { name: "Box, PETG", object: box, volume: 24000, density: api.inspectionMaterials.petg.density, grams: 30.48 },
      { name: "Box, aluminum", object: box, volume: 24000, density: api.inspectionMaterials.aluminum6061.density, grams: 64.8 },
      { name: "Box, stainless steel", object: box, volume: 24000, density: api.inspectionMaterials.stainless304.density, grams: 189.6 },
      { name: "Scaled mirrored wedge, custom", object: wedge, volume: 10368, density: 2.5, grams: 25.92 },
      { name: "Plate with through-cut, PLA", object: cut, mesh: bored.mesh, volume: 22000, density: 1.24, grams: 27.28 },
    ];
    const readings = [];
    for (const { name, object, mesh, volume, density, grams } of cases) {
      const measured = await request({ op: "measure-design", object, mesh });
      assert.equal(measured.volumeStatus, "verified", name);
      assert.ok(Math.abs(measured.volumeMm3 - volume) < 0.00001, name);
      const mass = api.solidMassGrams(measured.volumeMm3, density);
      assert.ok(Math.abs(mass - grams) < 0.000001, name);
      readings.push({ name, volumeMm3: measured.volumeMm3, densityGcm3: density, expectedGrams: grams, measuredGrams: mass });
    }
    const invalid = await request({ op: "measure-design", object: imported(ids.original), mesh: asMesh(fixture(10, 10, 10, true)) });
    assert.equal(invalid.volumeStatus, "open-or-invalid");
    assert.equal(api.solidMassGrams(invalid.volumeMm3, 1.24), undefined);
    for (const density of [0, -1, NaN, Infinity]) assert.equal(api.solidMassGrams(24000, density), undefined);
    const evidence = process.env.STUDIO_MATERIAL_MASS_EVIDENCE;
    if (evidence) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(`${evidence}/geometry-checks.json`, JSON.stringify({ readings, openMeshUnavailable: true, invalidDensityUnavailable: true }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("image reliefs preserve their heights, aspect ratio and placement through native archives", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?image-relief");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const ramp = [0, 51, 102, 153, 204, 255];
    const image = { imageWidth: 6, imageHeight: 4, columns: 6, rows: 4,
      pixels: Uint8ClampedArray.from(Array.from({ length: 4 }, () => ramp.flatMap(x => [x, x, x, 255])).flat()) };
    const reversed = api.sampleRelief(image, "light");
    const dark = api.sampleRelief(image, "dark");
    const near = (a, b, tolerance = 0.00001) => assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
    for (let i = 0; i < reversed.levels.length; i++) near(reversed.levels[i] + dark.levels[i], 1);
    const masked = { ...image, pixels: new Uint8ClampedArray(image.pixels) };
    masked.pixels[3] = 0;
    assert.equal(api.sampleRelief(masked, "dark").levels[0], 0);
    assert.equal(api.sampleRelief({ ...image, pixels: new Uint8ClampedArray(image.pixels.length) }, "light"), undefined);
    const [width, depth] = api.reliefFootprint(image, 72);
    assert.deepEqual([width, depth], [72, 48]);
    const result = await request({ op: "image-relief", map: dark, width, depth, base: 1.5, rise: 5.5 });
    assert.deepEqual(result.mesh.dimensionsMm, [72, 48, 7]);
    const inspected = await request({ op: "inspect", mesh: result.mesh });
    assert.equal(inspected.report.manifold, "solid");
    assert.equal(inspected.report.boundaryEdges, 0);
    assert.equal(inspected.report.windingConflicts, 0);
    const p = project();
    const asset = { path: ids.original, name: "Reference ramp.stl", bytes: result.bytes };
    const object = { ...imported(asset.path, result.mesh.dimensionsMm), name: "Reference ramp relief",
      transform: { ...neutral, translationMm: [111, 93, 3.5] } };
    p.assets = [asset];
    p.design = api.applyEdit(p.design, { op: "insert", object });
    const reopened = api.decodeProject(api.encodeProject(p, "0.5.93"));
    assert.deepEqual(reopened.design, p.design);
    assert.deepEqual(reopened.assets[0].bytes, result.bytes);
    const mesh = api.parseStl(reopened.assets[0].bytes);
    const reopenedMeasurement = await request({ op: "measure-design", object: reopened.design.objects[0], mesh });
    assert.equal(reopenedMeasurement.volumeStatus, "verified");
    assert.deepEqual(reopenedMeasurement.min, [75, 69, 0]);
    assert.deepEqual(reopenedMeasurement.max, [147, 117, 7]);
    near(reopenedMeasurement.volumeMm3, 72 * 48 * 4.25, 0.005);
    const topHeights = ramp.map((_, column) => {
      const x = -width / 2 + width * column / (ramp.length - 1);
      let highest = -Infinity;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        if (Math.abs(mesh.positions[i] - x) < 0.00001) highest = Math.max(highest, mesh.positions[i + 2] + 3.5);
      }
      near(highest, 7 - 1.1 * column);
      return highest;
    });
    const evidence = process.env.STUDIO_IMAGE_RELIEF_EVIDENCE;
    if (evidence) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(`${evidence}/geometry-checks.json`, JSON.stringify({
        dimensionsMm: mesh.dimensionsMm, bounds: { min: reopenedMeasurement.min, max: reopenedMeasurement.max },
        topHeightsMm: topHeights, volumeMm3: reopenedMeasurement.volumeMm3, mesh: inspected.report,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("keyframe animation reopens across plates, interpolates poses and keeps slicing geometry static", async () => {
  const p = project();
  const box = api.createPrimitive("box", p, ids.object);
  const staticObject = api.createPrimitive("wedge", p, randomUUID());
  const first = { timeMs: 0, ...api.initialPose(box.transform) };
  const last = { timeMs: 2000, positionMm: first.positionMm.map((value, axis) => value + [40, 20, 10][axis]),
    rotation: api.poseRotation([0, 0, 90]), scaleFactor: 1.5 };
  let history = api.initialHistory(api.applyEdit(p.design, { op: "insert-many", objects: [box, staticObject] }));
  const addKey = key => { history = api.commit(history, { op: "save-animation-key", objectId: box.id, key }); };
  addKey(last);
  addKey(first);
  assert.deepEqual(history.current.animation[0].keys, [first, last]);
  const staticStl = api.exportStl(history.current.objects, {});
  const half = api.animatedObjects(history.current.objects, history.current.animation, 1000);
  assert.deepEqual(half[0].transform.translationMm, first.positionMm.map((v, i) => (v + last.positionMm[i]) / 2));
  assert.deepEqual(half[0].transform.scale, [1.25, 1.25, 1.25]);
  assert.ok(Math.abs(api.poseAngles(half[0].transform.rotation)[2] - 45) < 0.000001);
  assert.equal(half[1], staticObject);
  assert.deepEqual(api.animatedObjects([box], history.current.animation, 5000)[0].transform.translationMm, last.positionMm);
  assert.equal(api.animationDuration(history.current.animation), 2000);
  assert.equal(api.sampleAnimation([{ ...first, timeMs: 500 }, last], 1).timeMs, 500);
  assert.deepEqual(api.exportStl(history.current.objects, {}), staticStl);

  const beforeUpdate = history.current;
  addKey({ ...last, scaleFactor: 2 });
  assert.equal(history.current.animation[0].keys.length, 2);
  assert.equal(history.current.animation[0].keys[1].scaleFactor, 2);
  history = api.undo(history);
  assert.deepEqual(history.current.animation, beforeUpdate.animation);
  assert.deepEqual(history.current.objects, beforeUpdate.objects);
  const removedKey = api.applyEdit(history.current, { op: "remove-animation-key", objectId: box.id, timeMs: 2000 });
  assert.equal(removedKey.animation[0].keys.length, 1);
  assert.equal(api.applyEdit(history.current, { op: "remove", id: box.id }).animation, undefined);
  const locked = api.applyEdit(history.current, { op: "object-state", ids: [box.id], field: "locked", enabled: true });
  assert.equal(api.applyEdit(locked, { op: "save-animation-key", objectId: box.id, key: { ...last, timeMs: 3000 } }), locked);

  const second = api.newProject(p.id, randomUUID(), p.createdAt);
  const sphere = api.createPrimitive("sphere", second, randomUUID());
  const secondDesign = api.applyEdit(api.applyEdit(second.design, { op: "insert", object: sphere }),
    { op: "save-animation-key", objectId: sphere.id, key: { timeMs: 1200, ...api.initialPose(sphere.transform) } });
  p.design = history.current;
  p.otherPlates = [{ plate: second.plate, design: secondDesign }];
  const encoded = api.encodeProject(p, "0.5.94");
  const decoded = api.decodeProject(encoded);
  assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(encoded)["manifest.json"])).schemaVersion, 40);
  assert.deepEqual(decoded.design, p.design);
  assert.deepEqual(decoded.otherPlates, p.otherPlates);
  assert.deepEqual(api.animatedObjects(decoded.design.objects, decoded.design.animation, 1000), half);
  assert.deepEqual(api.exportStl(decoded.design.objects, {}), staticStl);
  assert.throws(() => api.encodeProject({ ...p, design: { ...p.design,
    animation: [{ objectId: "nonexistent", keys: [first] }] } }, "0.5.94"), /invalid design data/);
  assert.throws(() => api.encodeProject({ ...p, design: { ...p.design,
    animation: [{ objectId: box.id, keys: [last, first] }] } }, "0.5.94"), /invalid design data/);
  const output = process.env.STUDIO_KEYFRAME_EVIDENCE;
  if (output) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(`${output}/geometry-checks.json`, JSON.stringify({
      durationMs: api.animationDuration(decoded.design.animation), first, last, half: half[0].transform,
      secondaryPlateTracks: decoded.otherPlates[0].design.animation.length, staticStlUnchanged: true,
      updateUndoVerified: true, deletionCleanupVerified: true, referenceAndOrderValidation: true,
    }, null, 2) + "\n");
  }
});

test("mesh face selection and open shells preserve wall geometry, undo and editable archives", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?mesh-shell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const mesh = asMesh(fixture(40, 24, 26), [40, 24, 26]);
    const block = imported(ids.original, mesh.dimensionsMm);
    block.transform.translationMm = [75, 80, 13];
    block.transform.mirroredX = true;
    const face = Array.from({ length: mesh.positions.length / 9 }, (_, index) => index)
      .find(index => [2, 5, 8].every(offset => mesh.positions[index * 9 + offset] === 13));
    const picked = await request({ op: "mesh-face", object: block, mesh, face });
    assert.equal(picked.triangleCount, 2);
    assert.equal(picked.areaMm2, 960);
    assert.ok(picked.positions.every((number, index) => index % 3 !== 2 || number === 26));

    const operation = { op: "mesh-shell", object: block, mesh, face };
    await assert.rejects(request({ ...operation, wallMm: 13 }), /no usable opening/);
    const result = await request({ ...operation, wallMm: 2 });
    const checkShell = (mesh, volume, wall) => {
      assert.deepEqual(mesh.dimensionsMm, [40, 24, 26]);
      const { report } = api.topology(mesh.positions);
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [1, 0, 0, 0]);
      assert.ok(Math.abs(volume - (40 * 24 * 26 - (40 - 2 * wall) * (24 - 2 * wall) * (26 - wall))) < 1e-5);
      const centerRay = new Raycaster(new Vector3(0, 0, 50), new Vector3(0, 0, -1));
      const vertices = [new Vector3(), new Vector3(), new Vector3()];
      const hit = new Vector3();
      const heights = [];
      for (let i = 0; i < mesh.positions.length; i += 9) {
        vertices.forEach((vertex, index) => vertex.fromArray(mesh.positions, i + 3 * index));
        if (centerRay.ray.intersectTriangle(...vertices, false, hit)) heights.push(hit.z);
      }
      assert.equal(Math.max(...heights), -13 + wall);
    };
    checkShell(result.mesh, result.volumeMm3, 2);
    const original = { path: ids.original, name: "Source.stl", bytes: asStl(mesh.positions) };
    const retained = { path: `assets/${randomUUID()}.stl`, name: "Shell source.stl", bytes: result.sourceBytes };
    const asset = { path: ids.repaired, name: "Shell.stl", bytes: result.bytes };
    const shell = api.shelledObject(block, asset.path, result.mesh.dimensionsMm,
      { sourcePath: retained.path, centerMm: result.centerMm, face, wallMm: 2 }, result.sourceCenterMm);
    assert.deepEqual(shell.transform.translationMm, block.transform.translationMm);
    const start = api.applyEdit(p.design, { op: "insert", object: block });
    const history = api.commit(api.initialHistory(start), { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [block]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const bytes = api.encodeProject({ ...p, design: history.current, assets: [original, retained, asset] }, "0.5.97");
    const archive = api.decodeProject(bytes);
    assert.deepEqual(archive.design.objects, [shell]);
    const bundle = api.collectPartBundle("Shell", p.plate, archive.design, [shell.id], archive.assets);
    const copy = api.instantiatePartBundle(bundle, p.plate.id, randomUUID);
    assert.ok(copy.assets.some(item => item.path === copy.objects[0].source.meshShell.sourcePath));
    assert.notEqual(copy.objects[0].source.meshShell.sourcePath, retained.path);

    const editable = archive.design.objects[0];
    const source = archive.assets.find(item => item.path === editable.source.meshShell.sourcePath);
    const revised = await request({ op: "mesh-shell", object: editable, originalMesh: api.parseStl(source.bytes),
      face: editable.source.meshShell.face, wallMm: 3 });
    checkShell(revised.mesh, revised.volumeMm3, 3);
    await assert.rejects(request({ ...operation, mesh: asMesh(fixture(40, 24, 26, true), [40, 24, 26]), wallMm: 2 }), /closed solid/);
  } finally { delete globalThis.self; }
});

test("concave shells retain two independent openings, placement and editable archive history", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?concave-shell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const block = {
      id: ids.object, plateId: p.plate.id, name: "Concave L stock", transform: { ...neutral, translationMm: [110, 110, 13] },
      source: { kind: "extrusion", sketch: { outline: { kind: "bracket", width: 60, length: 40, legX: 25, legY: 22 },
        depth: 26, cutouts: [] } },
    };
    const seed = (points, axis, coord) => Array.from({ length: points.length / 9 }, (_, index) => index)
      .find(index => [axis, axis + 3, axis + 6].every(offset => points[index * 9 + offset] === coord));
    const points = api.trianglePositions(block);
    const top = seed(points, 2, 13);
    const front = seed(points, 1, -20);
    const face = await request({ op: "mesh-face", object: block, face: top });
    assert.equal(face.areaMm2, 60 * 22 + 25 * 18);
    const faces = [top, front];
    const built = await request({ op: "mesh-shell", object: block, face: faces, wallMm: 2 });
    const check = mesh => {
      assert.deepEqual(mesh.dimensionsMm, [60, 40, 26]);
      const report = api.topology(mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [1, 0, 0, 0]);
      const vertices = [new Vector3(), new Vector3(), new Vector3()];
      const hit = new Vector3();
      const hits = (origin, direction) => {
        const { ray } = new Raycaster(new Vector3(...origin), new Vector3(...direction));
        const hits = [];
        for (let i = 0; i < mesh.positions.length; i += 9) {
          vertices.forEach((vertex, index) => vertex.fromArray(mesh.positions, i + 3 * index));
          if (ray.intersectTriangle(...vertices, false, hit)) hits.push(hit.distanceTo(ray.origin));
        }
        return Math.min(...hits);
      };
      assert.ok(hits([0, -10, 30], [0, 0, -1]) > 20, "Top opening must expose the inner floor.");
      assert.ok(hits([0, -40, 0], [0, 1, 0]) > 25, "Front opening must expose the inner wall.");
    };
    check(built.mesh);
    const retained = { path: ids.original, name: "Concave stock.stl", bytes: built.sourceBytes };
    const asset = { path: ids.repaired, name: "Concave shell.stl", bytes: built.bytes };
    const shell = api.shelledObject(block, asset.path, built.mesh.dimensionsMm,
      { sourcePath: retained.path, centerMm: built.centerMm, faces, wallMm: 2 }, built.sourceCenterMm);
    assert.deepEqual(shell.transform.translationMm, block.transform.translationMm);
    const start = api.applyEdit(p.design, { op: "insert", object: block });
    const history = api.commit(api.initialHistory(start), { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [block]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const archive = api.decodeProject(api.encodeProject({ ...p, design: history.current, assets: [retained, asset] }, "0.5.98"));
    assert.deepEqual(archive.design.objects, [shell]);
    const revised = await request({ op: "mesh-shell", object: shell, originalMesh: api.parseStl(archive.assets[0].bytes),
      face: archive.design.objects[0].source.meshShell.faces, wallMm: 3 });
    check(revised.mesh);
    assert.ok(revised.volumeMm3 > built.volumeMm3);
    const folder = process.env.STUDIO_CONCAVE_SHELL_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/concave-stock.stl", api.exportStl([block], {}));
      await writeFile(folder + "/concave-model-checks.json", JSON.stringify({
        dimensionsMm: revised.mesh.dimensionsMm, faces, topAreaMm2: face.areaMm2,
        volume2mm: built.volumeMm3, volume3mm: revised.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

const intersections = (positions, origin, direction) => {
  const { ray } = new Raycaster(new Vector3(...origin), new Vector3(...direction));
  const triangle = new Triangle();
  const hit = new Vector3();
  const hits = [];
  for (let i = 0; i < positions.length; i += 9) {
    triangle.a.fromArray(positions, i);
    triangle.b.fromArray(positions, i + 3);
    triangle.c.fromArray(positions, i + 6);
    if (ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, hit)) {
      hits.push({ face: i / 9, barycentric: triangle.getBarycoord(hit, new Vector3()).toArray(),
        distance: hit.distanceTo(ray.origin) });
    }
  }
  return hits.sort((a, b) => a.distance - b.distance);
};

test("round shell openings cut curved walls and retain editable anchors after undo and reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?curved-shell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const cylinder = api.createPrimitive("cylinder", p, ids.object);
    cylinder.source.parameters = { widthMm: 40, depthMm: 40, heightMm: 32 };
    cylinder.transform = { ...neutral, translationMm: [110, 110, 16] };
    const stock = api.trianglePositions(cylinder);
    const views = [[[1.5, -50, 1], [0, 1, 0]], [[50, 1.5, -1], [-1, 0, 0]]];
    const anchors = views.map(view => {
      const { face, barycentric } = intersections(stock, ...view)[0];
      return { face, barycentric };
    });
    const operation = { op: "mesh-shell", object: cylinder, face: { diameterMm: 10, anchors }, wallMm: 2 };
    const built = await request(operation);
    const inspect = (mesh, diameter) => {
      assert.deepEqual(mesh.dimensionsMm, [40, 40, 32]);
      const report = api.topology(mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [1, 0, 0, 0]);
      for (const view of views) {
        assert.ok(intersections(mesh.positions, ...view)[0].distance > 60, "The opening clears the curved outer wall.");
        const shifted = [...view[0]];
        shifted[2] += diameter / 2 + 0.6;
        assert.ok(intersections(mesh.positions, shifted, view[1])[0].distance < 35, "The adjacent curved wall remains intact.");
      }
    };
    inspect(built.mesh, 10);
    const shell = api.shelledObject(cylinder, ids.repaired, built.mesh.dimensionsMm, {
      sourcePath: ids.original, centerMm: built.centerMm, round: operation.face, wallMm: 2,
    }, built.sourceCenterMm);
    assert.deepEqual(shell.transform.translationMm, cylinder.transform.translationMm);
    const history = api.commit(api.initialHistory(api.applyEdit(p.design, { op: "insert", object: cylinder })), { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [cylinder]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const archive = api.decodeProject(api.encodeProject({ ...p, design: history.current, assets: [
      { path: ids.original, name: "Cylinder stock.stl", bytes: built.sourceBytes },
      { path: ids.repaired, name: "Round openings.stl", bytes: built.bytes },
    ] }, "0.5.99"));
    assert.deepEqual(archive.design.objects, [shell]);
    const revised = await request({ ...operation, object: shell, face: { ...archive.design.objects[0].source.meshShell.round, diameterMm: 12 },
      originalMesh: api.parseStl(archive.assets[0].bytes), wallMm: 3 });
    inspect(revised.mesh, 12);
    assert.ok(revised.volumeMm3 > built.volumeMm3);
    await assert.rejects(request({ ...operation, face: { diameterMm: 10, anchors: [anchors[0], anchors[0]] } }), /separately/);
    await assert.rejects(request({ ...operation, face: { diameterMm: 80, anchors } }), /does not fit/);
    const sphere = api.createPrimitive("sphere", p, ids.object);
    const sphereStock = api.trianglePositions(sphere);
    const sphereView = [[1.25, -50, 0.75], [0, 1, 0]];
    const { face: sphereFace, barycentric } = intersections(sphereStock, ...sphereView)[0];
    const sphereShell = await request({ op: "mesh-shell", object: sphere,
      face: { diameterMm: 6, anchors: [{ face: sphereFace, barycentric }] }, wallMm: 1.5 });
    assert.equal(api.topology(sphereShell.mesh.positions).report.boundaryEdges, 0);
    assert.ok(intersections(sphereShell.mesh.positions, ...sphereView)[0].distance > 54);
    const folder = process.env.STUDIO_CURVED_SHELL_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/curved-cylinder-stock.stl", api.exportStl([{ ...cylinder, transform: neutral }], {}));
      await writeFile(folder + "/curved-worker-checks.json", JSON.stringify({
        dimensionsMm: built.mesh.dimensionsMm, anchors, volume2mmDiameter10: built.volumeMm3, volume3mmDiameter12: revised.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("elliptical, rectangular and slot openings follow curved walls and persist exact profiles", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?profile-shell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const cylinder = api.createPrimitive("cylinder", p, ids.object);
    cylinder.source.parameters = { widthMm: 40, depthMm: 40, heightMm: 32 };
    cylinder.transform = { ...neutral, translationMm: [110, 110, 16] };
    const stock = api.trianglePositions(cylinder);
    const anchors = [[[1.5, -50, 2], [0, 1, 0]], [[50, 1.5, -1], [-1, 0, 0]]].map(view => {
      const { face, barycentric } = intersections(stock, ...view)[0];
      return { face, barycentric };
    });
    const operation = { op: "mesh-shell", object: cylinder, wallMm: 2 };
    const profile = { kind: "rectangle", widthMm: 14, heightMm: 6, angleDeg: 0 };
    const built = await request({ ...operation, face: { anchors, profile } });
    const inspect = (mesh, shape, isCornerOpen) => {
      assert.deepEqual(mesh.dimensionsMm, [40, 40, 32]);
      const report = api.topology(mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [1, 0, 0, 0]);
      for (const anchor of anchors) {
        const vertices = [0, 3, 6].map(offset => new Vector3().fromArray(stock, anchor.face * 9 + offset));
        const triangle = new Triangle(...vertices);
        const normal = triangle.getNormal(new Vector3());
        const u = new Vector3(0, 0, 1).cross(normal).normalize().applyAxisAngle(normal, shape.angleDeg * Math.PI / 180);
        const v = normal.clone().cross(u);
        const origin = new Vector3().addScaledVector(normal, 8);
        vertices.forEach((point, corner) => origin.addScaledVector(point, anchor.barycentric[corner]));
        const inward = normal.clone().negate().toArray();
        const clearsOpening = (x, y) => {
          const offset = origin.clone().addScaledVector(u, x * shape.widthMm / 2).addScaledVector(v, y * shape.heightMm / 2);
          return intersections(mesh.positions, offset.toArray(), inward)[0].distance > 20;
        };
        assert.ok(clearsOpening(0.9, 0) && clearsOpening(0, 0.9), "Both principal widths open into the cavity.");
        assert.ok(!clearsOpening(1.1, 0) && !clearsOpening(0, 1.1), "Both opening edges leave the neighboring wall in place.");
        assert.equal(clearsOpening(0.9, 0.9), isCornerOpen);
      }
    };
    inspect(built.mesh, profile, true);
    const ellipse = { ...profile, kind: "ellipse", angleDeg: -20 };
    inspect((await request({ ...operation, face: { anchors, profile: ellipse } })).mesh, ellipse, false);
    const shell = api.shelledObject(cylinder, ids.repaired, built.mesh.dimensionsMm, {
      sourcePath: ids.original, centerMm: built.centerMm, wallMm: 2, surface: { anchors, profile },
    }, built.sourceCenterMm);
    assert.deepEqual(shell.transform.translationMm, cylinder.transform.translationMm);
    const history = api.commit(api.initialHistory(api.applyEdit(p.design, { op: "insert", object: cylinder })), { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [cylinder]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const archive = api.decodeProject(api.encodeProject({ ...p, design: history.current, assets: [
      { path: ids.original, name: "Cylinder stock.stl", bytes: built.sourceBytes },
      { path: ids.repaired, name: "Rectangle openings.stl", bytes: built.bytes },
    ] }, "0.6.0"));
    assert.deepEqual(archive.design.objects, [shell]);
    const saved = archive.design.objects[0].source.meshShell.surface;
    const slot = { ...saved.profile, kind: "slot", widthMm: 16, heightMm: 8, angleDeg: 30 };
    const revised = await request({ ...operation, object: shell, face: { ...saved, profile: slot },
      originalMesh: api.parseStl(archive.assets.find(asset => asset.path === ids.original).bytes), wallMm: 3 });
    inspect(revised.mesh, slot, false);
    await assert.rejects(request({ ...operation, face: { anchors, profile: { ...slot, widthMm: 7 } } }), /Choose valid opening/);
    await assert.rejects(request({ ...operation, face: { anchors, profile: { ...profile, heightMm: 36 } } }), /does not fit/);
    const folder = process.env.STUDIO_PROFILE_SHELL_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/profile-cylinder-stock.stl", api.exportStl([{ ...cylinder, transform: neutral }], {}));
      await writeFile(folder + "/worker-geometry-checks.json", JSON.stringify({
        dimensionsMm: built.mesh.dimensionsMm, anchors, cases: [profile, ellipse, slot],
        rectangleVolumeMm3: built.volumeMm3, slotVolumeMm3: revised.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("individual curved shell openings preserve mixed profiles and isolate edits across reopen and undo", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?individual-shell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const cylinder = api.createPrimitive("cylinder", p, ids.object);
    cylinder.source.parameters = { widthMm: 40, depthMm: 40, heightMm: 32 };
    cylinder.transform = { translationMm: [110, 110, 16], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    const stock = api.trianglePositions(cylinder);
    const anchors = [[[1.5, -50, 2], [0, 1, 0]], [[50, 1.5, -1], [-1, 0, 0]]].map(view => {
      const { face, barycentric } = intersections(stock, ...view)[0];
      return { face, barycentric };
    });
    const rectangle = { kind: "rectangle", widthMm: 14, heightMm: 6, angleDeg: -20 };
    const slot = { kind: "slot", widthMm: 16, heightMm: 8, angleDeg: 30 };
    const individual = { entries: [{ anchor: anchors[0], size: rectangle }, { anchor: anchors[1], size: slot }] };
    const operation = { op: "mesh-shell", object: cylinder, wallMm: 2 };
    const built = await request({ ...operation, face: individual });
    const verify = (mesh, entries) => {
      assert.deepEqual(mesh.dimensionsMm, [40, 40, 32]);
      const topology = api.topology(mesh.positions).report;
      assert.deepEqual([topology.shells, topology.boundaryEdges, topology.nonManifoldEdges, topology.windingConflicts], [1, 0, 0, 0]);
      for (const { anchor, size } of entries) {
        const vertices = [0, 3, 6].map(offset => new Vector3().fromArray(stock, anchor.face * 9 + offset));
        const normal = new Triangle(...vertices).getNormal(new Vector3());
        const u = new Vector3(0, 0, 1).cross(normal).normalize().applyAxisAngle(normal, (size.angleDeg ?? 0) * Math.PI / 180);
        const v = normal.clone().cross(u);
        const origin = new Vector3().addScaledVector(normal, 8);
        vertices.forEach((point, i) => origin.addScaledVector(point, anchor.barycentric[i]));
        const inward = normal.clone().negate().toArray();
        const w = (size.widthMm ?? size.diameterMm) / 2;
        const h = (size.heightMm ?? size.diameterMm) / 2;
        const intoCavity = (x, y) => {
          const ray = origin.clone().addScaledVector(u, x * w).addScaledVector(v, y * h);
          return intersections(mesh.positions, ray.toArray(), inward)[0].distance > 20;
        };
        assert.ok(intoCavity(0.95, 0) && intoCavity(0, 0.95), "Both profile axes enter the cavity.");
        assert.ok(!intoCavity(1.05, 0) && !intoCavity(0, 1.05), "Both profile edges leave adjacent wall material.");
        assert.equal(intoCavity(0.9, 0.9), size.kind === "rectangle");
      }
    };
    verify(built.mesh, individual.entries);
    const shell = api.shelledObject(cylinder, ids.repaired, built.mesh.dimensionsMm, {
      sourcePath: ids.original, centerMm: built.centerMm, wallMm: 2, individual,
    }, built.sourceCenterMm);
    assert.deepEqual(shell.transform, cylinder.transform);
    const history = api.commit(api.initialHistory(api.applyEdit(p.design, { op: "insert", object: cylinder })), { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [cylinder]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const assets = [{ path: ids.original, name: "Cylinder stock.stl", bytes: built.sourceBytes },
      { path: ids.repaired, name: "Mixed openings.stl", bytes: built.bytes }];
    const file = api.encodeProject({ ...p, design: history.current, assets }, "0.6.1");
    assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(file)["manifest.json"])).schemaVersion, 45);
    const reopened = api.decodeProject(file);
    assert.deepEqual(reopened.design.objects, [shell]);
    const saved = reopened.design.objects[0].source.meshShell.individual;
    const revised = { entries: [{ ...saved.entries[0], size: { diameterMm: 7 } }, saved.entries[1]] };
    const edited = await request({ ...operation, object: shell, face: revised, originalMesh: api.parseStl(reopened.assets[0].bytes) });
    verify(edited.mesh, revised.entries);
    assert.ok(edited.volumeMm3 > built.volumeMm3);
    const updated = api.shelledObject(shell, ids.repaired, edited.mesh.dimensionsMm, {
      sourcePath: ids.original, centerMm: edited.centerMm, wallMm: 2, individual: revised,
    });
    const edit = api.commit(history, { op: "update", object: updated });
    assert.deepEqual(api.undo(edit).current.objects, [shell]);
    const revisedProject = api.decodeProject(api.encodeProject({ ...p, design: edit.current,
      assets: [assets[0], { ...assets[1], bytes: edited.bytes }] }, "0.6.1"));
    assert.deepEqual(revisedProject.design.objects, [updated]);
    assert.deepEqual(revisedProject.design.objects[0].source.meshShell.individual.entries[1], individual.entries[1]);
    const olderSizes = { anchors, profile: rectangle };
    const converted = api.shellOpeningEntries(olderSizes);
    assert.deepEqual(converted, anchors.map(anchor => ({ anchor, size: rectangle })));
    await assert.rejects(request({ ...operation, face: { entries: [{ anchor: anchors[0], size: { ...slot, widthMm: 7 } }] } }), /Choose valid opening/);
    await assert.rejects(request({ ...operation, face: { entries: [individual.entries[0], { anchor: anchors[0], size: slot }] } }), /separately/);
    const folder = process.env.STUDIO_INDIVIDUAL_SHELL_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/worker-geometry-checks.json", JSON.stringify({
        dimensionsMm: built.mesh.dimensionsMm, individual, revised, volumeMm3: built.volumeMm3, revisedVolumeMm3: edited.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("curved shell positions can be added, moved, removed, sealed, and reopened without moving the stock", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?place-shell-openings");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const stock = api.createPrimitive("cylinder", p, ids.object);
    stock.source.parameters = { widthMm: 40, depthMm: 40, heightMm: 32 };
    stock.transform = { translationMm: [110, 110, 16], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    const raw = api.trianglePositions(stock);
    const oldFront = [[1.5, -50, 1], [0, 1, 0]];
    const movedFront = [[-2, -50, 10], [0, 1, 0]];
    const oldRight = [[50, 2, -1], [-1, 0, 0]];
    const newBack = [[4, 50, -7], [0, -1, 0]];
    const entry = (view, size) => {
      const { face, barycentric } = intersections(raw, ...view)[0];
      return { anchor: { face, barycentric }, size };
    };
    const circle = { diameterMm: 7 };
    const slot = { kind: "slot", widthMm: 16, heightMm: 8, angleDeg: 30 };
    const before = { entries: [entry(oldFront, circle), entry(oldRight, slot)] };
    const operation = { op: "mesh-shell", object: stock, wallMm: 2 };
    const built = await request({ ...operation, face: before });
    const shell = api.shelledObject(stock, ids.repaired, built.mesh.dimensionsMm,
      { sourcePath: ids.original, centerMm: built.centerMm, wallMm: 2, individual: before }, built.sourceCenterMm);
    const originalMesh = api.parseStl(built.sourceBytes);
    const views = [oldFront, movedFront, oldRight, newBack];
    const verify = (mesh, expected, shells) => {
      assert.deepEqual(mesh.dimensionsMm, [40, 40, 32]);
      const report = api.topology(mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [shells, 0, 0, 0]);
      assert.deepEqual(views.map(view => intersections(mesh.positions, ...view)[0].distance > 50), expected);
    };
    verify(built.mesh, [true, false, true, false], 1);
    const after = { entries: [entry(movedFront, circle), entry(newBack, { diameterMm: 10 })] };
    assert.ok(!api.equalShellOpeningEntries(before.entries, after.entries));
    assert.ok(!api.equalShellOpeningEntries(before.entries, before.entries.slice(1)));
    const revised = await request({ ...operation, object: shell, originalMesh, face: after });
    verify(revised.mesh, [false, true, false, true], 1);
    const revisedShell = api.shelledObject(shell, ids.repaired, revised.mesh.dimensionsMm,
      { sourcePath: ids.original, centerMm: revised.centerMm, wallMm: 2, individual: after });
    assert.deepEqual(revisedShell.transform, stock.transform);
    const initial = api.initialHistory(api.applyEdit(p.design, { op: "insert", object: shell }));
    const changed = api.commit(initial, { op: "update", object: revisedShell });
    assert.deepEqual(api.undo(changed).current.objects, [shell]);
    assert.deepEqual(api.redo(api.undo(changed)).current.objects, [revisedShell]);
    const save = (design, value) => api.encodeProject({ ...p, design, assets: [
      { path: ids.original, name: "Cylinder stock.stl", bytes: built.sourceBytes },
      { path: ids.repaired, name: "Cylinder shell.stl", bytes: value.bytes },
    ] }, "0.6.2");
    assert.deepEqual(api.decodeProject(save(changed.current, revised)).design.objects, [revisedShell]);

    const sealed = await request({ ...operation, object: revisedShell, originalMesh, face: { entries: [] } });
    verify(sealed.mesh, [false, false, false, false], 2);
    assert.ok(sealed.volumeMm3 > revised.volumeMm3 && sealed.volumeMm3 < 15_000, "Sealing all openings preserves the hollow cavity.");
    const sealedShell = api.shelledObject(revisedShell, ids.repaired, sealed.mesh.dimensionsMm,
      { sourcePath: ids.original, centerMm: sealed.centerMm, wallMm: 2, individual: { entries: [] } });
    const saved = save(api.applyEdit(changed.current, { op: "update", object: sealedShell }), sealed);
    const manifest = JSON.parse(new TextDecoder().decode(unzipSync(saved)["manifest.json"]));
    assert.equal(manifest.schemaVersion, 46);
    const reopened = api.decodeProject(saved);
    assert.deepEqual(reopened.design.objects, [sealedShell]);
    const restored = await request({ ...operation, object: reopened.design.objects[0],
      originalMesh: api.parseStl(reopened.assets[0].bytes), face: { entries: [after.entries[0]] } });
    verify(restored.mesh, [false, true, false, false], 1);

    const placed = { ...revisedShell, transform: { ...revisedShell.transform, translationMm: [88, 92, 23],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], scale: [1.2, 0.8, 1.1], mirroredX: true, shear: [0.1, 0.2, 0.3] } };
    const recipe = { ...placed.source.meshShell, centerMm: [0.3, -0.5, 0.8] };
    const sourceObject = api.shellSourceObject(placed, recipe, originalMesh.dimensionsMm);
    const inputPoint = new Vector3(2, 9, -3);
    const throughResult = inputPoint.clone().sub(new Vector3(...recipe.centerMm)).applyMatrix4(api.designMatrix(placed.transform));
    assert.ok(inputPoint.clone().applyMatrix4(api.designMatrix(sourceObject.transform)).distanceTo(throughResult) < 1e-9);
    const folder = process.env.STUDIO_SHELL_PLACEMENT_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/worker-geometry-checks.json", JSON.stringify({
        before, after, originalVolumeMm3: built.volumeMm3, revisedVolumeMm3: revised.volumeMm3, sealedVolumeMm3: sealed.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("dense concave shells preserve the original torus surface and two editable openings", { timeout: 120_000 }, async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?dense-concave-shell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const indexed = new TorusGeometry(23, 8, 48, 96);
    const geometry = indexed.toNonIndexed();
    const mesh = { positions: new Float32Array(geometry.getAttribute("position").array), dimensionsMm: [62, 62, 16] };
    geometry.dispose();
    indexed.dispose();
    assert.equal(mesh.positions.length / 9, 9216);
    const stock = { id: ids.object, name: "Dense torus stock", plateId: p.plate.id,
      source: { kind: "mesh", assetPath: ids.original, dimensionsMm: mesh.dimensionsMm },
      transform: { translationMm: [110, 110, 8], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
    const axis = [0, 0, -1];
    const points = [[0.58, -23, 40], [22.8, 1.5, 40]];
    const entries = points.map((point, index) => {
      const { face, barycentric } = intersections(mesh.positions, point, axis)[0];
      return { anchor: { face, barycentric }, size: index === 0 ? { diameterMm: 6 }
        : { kind: "ellipse", widthMm: 7, heightMm: 5, angleDeg: 20 } };
    });
    const operation = { op: "mesh-shell", object: stock, mesh, face: { entries }, wallMm: 2 };
    await assert.rejects(request({ ...operation, wallMm: 0.1 }), /sampling budget/);
    const built = await request(operation);
    const verify = (result, wall) => {
      assert.deepEqual(result.mesh.dimensionsMm, mesh.dimensionsMm);
      const report = api.topology(result.mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [1, 0, 0, 0]);
      for (const point of points) {
        const hits = intersections(result.mesh.positions, point, axis);
        assert.ok(hits[0].distance > 42, "Each opening leads into the torus cavity.");
      }
      const side = [-22.8, -1.5, 40];
      const originalHits = intersections(mesh.positions, side, axis);
      const wallHits = intersections(result.mesh.positions, side, axis);
      assert.ok(Math.abs(wallHits[0].distance - originalHits[0].distance) < 0.00002, "The original exterior is retained.");
      assert.ok(Math.abs(wallHits[1].distance - wallHits[0].distance - wall) < 0.2, "The sampled crown wall is within 0.2 mm.");
      assert.equal(intersections(result.mesh.positions, [0.2, 0.1, 40], axis).length, 0, "The central through-hole is preserved.");
    };
    verify(built, 2);
    const retained = { path: ids.original, name: "Dense torus stock.stl", bytes: built.sourceBytes };
    const asset = { path: ids.repaired, name: "Dense torus shell.stl", bytes: built.bytes };
    const shell = api.shelledObject(stock, asset.path, built.mesh.dimensionsMm,
      { sourcePath: retained.path, centerMm: built.centerMm, wallMm: 2, individual: { entries } }, built.sourceCenterMm);
    assert.deepEqual(shell.transform, stock.transform);
    const initial = api.initialHistory(api.applyEdit(p.design, { op: "insert", object: stock }));
    const changed = api.commit(initial, { op: "update", object: shell });
    assert.deepEqual(api.undo(changed).current.objects, [stock]);
    assert.deepEqual(api.redo(api.undo(changed)).current.objects, [shell]);
    const archive = api.decodeProject(api.encodeProject({ ...p, design: changed.current, assets: [retained, asset] }, "0.6.3"));
    assert.deepEqual(archive.design.objects, [shell]);
    const saved = archive.design.objects[0].source.meshShell;
    const revised = await request({ ...operation, object: shell, originalMesh: api.parseStl(archive.assets[0].bytes),
      face: saved.individual, wallMm: 2.5 });
    verify(revised, 2.5);
    assert.ok(revised.volumeMm3 > built.volumeMm3);
    const folder = process.env.STUDIO_DENSE_SHELL_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/dense-torus-stock.stl", retained.bytes);
      await writeFile(folder + "/worker-geometry-checks.json", JSON.stringify({
        sourceTriangles: mesh.positions.length / 9, dimensionsMm: mesh.dimensionsMm,
        entries, volume2mm: built.volumeMm3, volume2p5mm: revised.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("thin dense multi-shell edits preserve separate concave bodies, wall measurements and opening anchors", { timeout: 180_000 }, async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?dense-thin-multishell");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const first = new TorusGeometry(23, 8, 48, 96);
    const second = new TorusGeometry(12, 4, 40, 80);
    const a = first.toNonIndexed().translate(-24, 0, 0);
    const b = second.toNonIndexed().translate(39, 0, -4);
    const left = a.getAttribute("position").array;
    const right = b.getAttribute("position").array;
    const positions = new Float32Array(left.length + right.length);
    positions.set(left);
    positions.set(right, left.length);
    a.dispose(); b.dispose(); first.dispose(); second.dispose();
    const mesh = { positions, dimensionsMm: [110, 62, 16] };
    const stock = { id: ids.object, name: "Dense paired torus stock", plateId: p.plate.id,
      source: { kind: "mesh", assetPath: ids.original, dimensionsMm: mesh.dimensionsMm },
      transform: { translationMm: [110, 110, 8], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
    assert.deepEqual(api.topology(positions).report.shells, 2);
    const axis = [0, 0, -1];
    const pickPoints = [[-23.4, -23, 30], [39.5, -12, 30]];
    const controlPoints = [[-23.3, 23, 30], [39.6, 12.1, 30]];
    const entries = pickPoints.map((point, index) => {
      const { face, barycentric } = intersections(positions, point, axis)[0];
      return { anchor: { face, barycentric }, size: index ? { kind: "ellipse", widthMm: 4, heightMm: 3, angleDeg: 20 } : { diameterMm: 5 } };
    });
    const operation = { op: "mesh-shell", object: stock, mesh, face: { entries } };
    const built = await request({ ...operation, wallMm: 0.4 });
    const check = (result, wall) => {
      const report = api.topology(result.mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [2, 0, 0, 0]);
      assert.deepEqual(result.mesh.dimensionsMm, mesh.dimensionsMm);
      assert.equal(intersections(result.mesh.positions, [-24, 0, 30], axis).length, 0);
      assert.equal(intersections(result.mesh.positions, [39, 0, 30], axis).length, 0);
      pickPoints.forEach(point => {
        const outside = intersections(positions, point, axis)[0].distance;
        assert.ok(intersections(result.mesh.positions, point, axis)[0].distance > outside + 4);
      });
      return controlPoints.map(point => {
        const hits = intersections(result.mesh.positions, point, axis);
        const originalHits = intersections(positions, point, axis);
        assert.equal(hits.length, 4);
        assert.ok(Math.abs(hits[0].distance - originalHits[0].distance) < 0.00002);
        assert.ok(Math.abs(hits[3].distance - originalHits[1].distance) < 0.00002);
        const thickness = hits[1].distance - hits[0].distance;
        assert.ok(Math.abs(thickness - wall) < 0.08, `Wall ${thickness} differs from ${wall} mm.`);
        return thickness;
      });
    };
    const thickness = check(built, 0.4);
    const retained = { path: ids.original, name: "Dense paired stock.stl", bytes: built.sourceBytes };
    const asset = { path: ids.repaired, name: "Thin paired shell.stl", bytes: built.bytes };
    const shell = api.shelledObject(stock, asset.path, built.mesh.dimensionsMm,
      { sourcePath: retained.path, centerMm: built.centerMm, wallMm: 0.4, individual: { entries } }, built.sourceCenterMm);
    assert.deepEqual(shell.transform, stock.transform);
    const initial = api.initialHistory(api.applyEdit(p.design, { op: "insert", object: stock }));
    const history = api.commit(initial, { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [stock]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const archive = api.decodeProject(api.encodeProject({ ...p, design: history.current, assets: [retained, asset] }, "0.6.4"));
    assert.deepEqual(archive.design.objects, [shell]);
    const saved = archive.design.objects[0].source.meshShell;
    const revised = await request({ ...operation, object: shell, originalMesh: api.parseStl(archive.assets[0].bytes),
      face: saved.individual, wallMm: 0.55 });
    const revisedThickness = check(revised, 0.55);
    assert.ok(revised.volumeMm3 > built.volumeMm3);
    const folder = process.env.STUDIO_THIN_SHELL_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/dense-paired-stock.stl", retained.bytes);
      await writeFile(folder + "/worker-geometry-checks.json", JSON.stringify({
        inputTriangles: positions.length / 9, openings: entries, thickness, revisedThickness,
        volume0p4mm: built.volumeMm3, volume0p55mm: revised.volumeMm3,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("existing nested mesh cavities keep their shape, separate openings, and editable retained source", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?nested-shell-cavities");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const component = (kind, dimensions, x = 0, inward = false) => {
      const shape = api.createPrimitive(kind, p, ids.object);
      const [widthMm, depthMm, heightMm] = dimensions;
      shape.source.parameters = { widthMm, depthMm, heightMm };
      const points = api.trianglePositions(shape);
      for (let i = 0; i < points.length; i += 9) {
        const middle = points.slice(i + 3, i + 6);
        if (inward) {
          points.copyWithin(i + 3, i + 6, i + 9);
          points.set(middle, i + 6);
        }
        for (const corner of [0, 3, 6]) points[i + corner] += x;
      }
      return points;
    };
    const parts = [component("box", [60, 42, 32]), component("box", [12, 20, 16], -18, true),
      component("cylinder", [12, 12, 16], 18, true), component("box", [12, 18, 16], 0, true),
      component("box", [4, 5, 6])];
    const positions = Float32Array.from(parts.flatMap(part => Array.from(part)));
    const mesh = { positions, dimensionsMm: [60, 42, 32] };
    const stock = { id: ids.object, name: "Nested cavity stock", plateId: p.plate.id,
      source: { kind: "mesh", assetPath: ids.original, dimensionsMm: mesh.dimensionsMm },
      transform: { translationMm: [110, 110, 16], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
    const axis = [0, 0, -1];
    const ray = (x, y) => [x, y, 30];
    const probe = (points, x, y) => [...new Set(intersections(points, ray(x, y), axis).map(hit => Number(hit.distance.toFixed(4))))];
    const left = ray(-18, 1.2);
    const right = ray(18, -0.7);
    const entries = [left, right].map((origin, index) => {
      const { face, barycentric } = intersections(positions, origin, axis)[0];
      return { anchor: { face, barycentric }, size: index === 0 ? { diameterMm: 6 }
        : { kind: "ellipse", widthMm: 7, heightMm: 5, angleDeg: 20 } };
    });
    const originalVolume = 60 * 42 * 32 - 12 * 20 * 16 - 12 * 18 * 16 + 4 * 5 * 6
      - 56 * Math.sin(2 * Math.PI / 56) * 6 ** 2 * 16 / 2;
    const operation = { op: "mesh-shell", object: stock, mesh, face: { entries }, wallMm: 2 };
    assert.equal(await request({ op: "inspect-shell-stock", mesh }), true);
    assert.equal(await request({ op: "inspect-shell-stock", mesh: { ...mesh, positions: parts[0] } }), false);
    await assert.rejects(request({ ...operation, face: [entries[0].anchor.face] }), /Place surface openings/);
    const built = await request(operation);
    const verify = (result, leftRadius) => {
      assert.deepEqual(result.mesh.dimensionsMm, mesh.dimensionsMm);
      assert.equal(result.preserveCavities, true);
      const report = api.topology(result.mesh.positions).report;
      assert.deepEqual([report.shells, report.boundaryEdges, report.nonManifoldEdges, report.windingConflicts], [3, 0, 0, 0]);
      assert.deepEqual(probe(result.mesh.positions, left[0], left[1]), [38, 46]);
      assert.deepEqual(probe(result.mesh.positions, right[0], right[1]), [38, 46]);
      assert.deepEqual(probe(result.mesh.positions, left[0], left[1] + leftRadius - 0.1), [38, 46]);
      for (const [x, y] of [[left[0], left[1] + leftRadius + 0.1], [right[0], 4.8], [4.2, 0.8]]) {
        assert.deepEqual(probe(result.mesh.positions, x, y), [14, 22, 38, 46]);
      }
      assert.deepEqual(probe(result.mesh.positions, 0.4, 0.2), [14, 22, 27, 33, 38, 46], "The sealed cavity and its nested island survive.");
    };
    verify(built, 3);
    assert.ok(built.volumeMm3 < originalVolume);
    const retained = { path: ids.original, name: "Nested stock.stl", bytes: built.sourceBytes };
    const asset = { path: ids.repaired, name: "Opened cavities.stl", bytes: built.bytes };
    const shell = api.shelledObject(stock, asset.path, built.mesh.dimensionsMm, {
      sourcePath: retained.path, centerMm: built.centerMm, wallMm: 2, preserveCavities: true, individual: { entries },
    }, built.sourceCenterMm);
    assert.deepEqual(shell.transform, stock.transform);
    const book = api.initialHistory(api.applyEdit(p.design, { op: "insert", object: stock }));
    const history = api.commit(book, { op: "update", object: shell });
    assert.deepEqual(api.undo(history).current.objects, [stock]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [shell]);
    const file = api.encodeProject({ ...p, design: history.current, assets: [retained, asset] }, "0.6.5");
    assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(file)["manifest.json"])).schemaVersion, 47);
    const archive = api.decodeProject(file);
    assert.deepEqual(archive.design.objects, [shell]);
    const originalMesh = api.parseStl(archive.assets[0].bytes);
    const revisedEntries = [{ ...entries[0], size: { diameterMm: 8 } }, entries[1]];
    const revised = await request({ ...operation, object: shell, originalMesh, face: { entries: revisedEntries }, wallMm: 4 });
    verify(revised, 4);
    assert.ok(revised.volumeMm3 < built.volumeMm3);
    const lateral = intersections(positions, [-40, 2, 1], [1, 0, 0])[0];
    const secondIntoLeft = { anchor: { face: lateral.face, barycentric: lateral.barycentric }, size: { diameterMm: 4 } };
    const sharedCavity = await request({ ...operation, face: { entries: [...entries, secondIntoLeft] } });
    assert.ok(intersections(sharedCavity.mesh.positions, [-40, 2, 1], [1, 0, 0])[0].distance > 25);
    assert.equal(api.topology(sharedCavity.mesh.positions).report.shells, 3);
    await assert.rejects(request({ ...operation, face: { entries: [entries[0], entries[0]] } }), /merge or change/);
    const crossing = Float32Array.from([parts[0], parts[1], parts[2], component("box", [12, 18, 16], -10, true)]
      .flatMap(part => Array.from(part)));
    await assert.rejects(request({ ...operation, mesh: { ...mesh, positions: crossing } }), /nested cavity boundaries|source mesh/i);
    const sealed = await request({ ...operation, object: shell, originalMesh, face: { entries: [] } });
    assert.equal(api.topology(sealed.mesh.positions).report.shells, 5);
    assert.ok(Math.abs(sealed.volumeMm3 - originalVolume) < 0.001);
    const miss = intersections(positions, ray(0.2, -15), axis)[0];
    await assert.rejects(request({ ...operation, face: { entries: [{ anchor: { face: miss.face, barycentric: miss.barycentric },
      size: { diameterMm: 5 } }] } }), /misses the cavity/);
    const folder = process.env.STUDIO_NESTED_CAVITY_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/nested-stock.stl", retained.bytes);
      await writeFile(folder + "/worker-geometry-checks.json", JSON.stringify({
        originalVolume, openedVolume: built.volumeMm3, revisedVolume: revised.volumeMm3,
        sealedVolume: sealed.volumeMm3, revision: revisedEntries,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("mesh face brush strokes select and deselect connected front faces, undo and reopen without changing the mesh", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?mesh-face-brush");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      if (self.answer.error) throw new Error(self.answer.error);
      return self.answer.value;
    };
    const p = project();
    const indexed = new BoxGeometry(44, 32, 4, 22, 16, 2);
    const grid = indexed.toNonIndexed();
    const mesh = { positions: new Float32Array(grid.getAttribute("position").array), dimensionsMm: [44, 32, 4] };
    grid.dispose();
    indexed.dispose();
    const stock = { id: ids.object, name: "Face brush stock", plateId: p.plate.id,
      source: { kind: "mesh", assetPath: ids.original, dimensionsMm: mesh.dimensionsMm },
      transform: { translationMm: [110, 110, 2], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
    const pick = (x, y) => {
      const { face } = intersections(mesh.positions, [x, y, 11], [0, 0, -1])[0];
      return { face, point: [x + 110, y + 110, 4], outward: [0, 0, 1] };
    };
    const stroke = [pick(-12.2, -4.3), pick(-8.2, -4.3), pick(-4.2, -4.3)];
    const target = { op: "paint-mesh-faces", object: stock, mesh, radiusMm: 5 };
    const painted = await request({ ...target, mode: "select", samples: stroke });
    assert.ok(painted.length > 30);
    assert.ok(stroke.every(sample => painted.includes(sample.face)));
    assert.ok(painted.every(face => [2, 5, 8].every(z => mesh.positions[face * 9 + z] === 2)),
      "A brush wider than the stock thickness must leave the back face unselected.");
    assert.ok(!painted.includes(pick(13.4, 6.2).face));
    const colored = { ...stock, faceSelection: { meshPath: ids.original, indices: painted } };
    assert.equal(await request({ ...target, object: colored, mode: "select", samples: stroke }), null);
    const erasedSample = pick(-7.2, -4.3);
    const erased = await request({ ...target, object: colored, mode: "deselect", radiusMm: 2, samples: [erasedSample] });
    assert.ok(erased.length > 0 && erased.length < painted.length && !erased.includes(erasedSample.face));
    const partial = { ...stock, faceSelection: { meshPath: ids.original, indices: erased } };
    const start = api.initialHistory(api.applyEdit(p.design, { op: "insert", object: stock }));
    const selected = api.commit(start, { op: "update", object: colored });
    const history = api.commit(selected, { op: "update", object: partial });
    assert.deepEqual(api.undo(history).current.objects, [colored]);
    assert.deepEqual(api.undo(api.undo(history)).current.objects, [stock]);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [partial]);
    const raw = api.exportStl([{ ...stock, transform: { translationMm: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } }],
      { [ids.original]: mesh });
    const assets = [{ path: ids.original, name: "Face brush stock.stl", bytes: raw }];
    const encoded = api.encodeProject({ ...p, design: history.current, assets }, "0.6.6");
    assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(encoded)["manifest.json"])).schemaVersion, 48);
    const archive = api.decodeProject(encoded);
    assert.deepEqual(archive.design.objects, [partial]);
    assert.deepEqual(archive.assets[0].bytes, raw);
    assert.deepEqual(api.exportStl([partial], { [ids.original]: mesh }), api.exportStl([stock], { [ids.original]: mesh }));
    const overlay = api.meshFaceSelectionHighlight(partial, mesh, erased);
    assert.equal(overlay.length, erased.length * 9);
    assert.ok(overlay.every((value, index) => index % 3 !== 2 || value === 4));
    const replaced = api.applyEdit(archive.design, { op: "update", object: { ...partial, source: { ...partial.source, assetPath: ids.repaired } } });
    assert.equal(replaced.objects[0].faceSelection, undefined);
    const bundle = api.collectPartBundle("Selected stock", p.plate, archive.design, [stock.id], archive.assets);
    const instance = api.instantiatePartBundle(bundle, p.plate.id, randomUUID);
    assert.equal(instance.objects[0].faceSelection.meshPath, instance.objects[0].source.assetPath);
    assert.deepEqual(instance.objects[0].faceSelection.indices, erased);
    const folder = process.env.STUDIO_FACE_BRUSH_EVIDENCE;
    if (folder) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(folder + "/face-brush-stock.stl", raw);
      await writeFile(folder + "/worker-selection-checks.json", JSON.stringify({
        inputTriangles: mesh.positions.length / 9, afterSelect: painted.length, afterDeselect: erased.length,
        undoRestoresSelection: true, nativeReopenPreservesFaces: true, originalAssetUnchanged: true, exportUnchanged: true,
      }, null, 2) + "\n");
    }
  } finally { delete globalThis.self; }
});

test("face-aligned mounting plate sketches snap, accept exact input, cut and reopen", async () => {
  const projectFile = project();
  const stock = { ...api.createPrimitive("box", projectFile, ids.object), name: "Mounting plate",
    transform: { ...neutral, translationMm: [110, 110, 2.5] },
    source: { kind: "primitive", primitive: "box", parameters: { widthMm: 60, depthMm: 40, heightMm: 5 } } };
  const frame = api.makeFaceWorkplane([110, 110, 5], [0, 0, 1], [1, 0, 0], [0, 1, 0], 60);
  const positions = api.placedFaceTriangles(stock);
  const topIndex = intersections(positions, [110, 110, 15], [0, 0, -1])[0].face;
  const face = api.selectMeshFace(stock, undefined, topIndex);
  const reference = api.faceSketchReference(frame, face.positions);
  assert.equal(reference.edges.length, 4);
  assert.deepEqual(reference.min, [-30, -20]);
  assert.deepEqual(reference.max, [30, 20]);
  assert.deepEqual(api.snapFaceSketchPoint(reference, [-29.8, -19.9], 1), { point: [-30, -20], kind: "Corner" });
  assert.deepEqual(api.snapFaceSketchPoint(reference, [0.2, -19.8], 1), { point: [0, -20], kind: "Midpoint" });
  assert.deepEqual(api.snapFaceSketchPoint(reference, [0.2, -0.1], 1), { point: [0, 0], kind: "Face center" });
  assert.deepEqual(api.snapFaceSketchPoint(reference, [15, 0.2], 1, [0, 0]), { point: [15, 0], kind: "Horizontal" });
  assert.deepEqual(api.faceSketchSize("1/4 in", "circle"), [6.35, 6.35]);
  assert.deepEqual(api.faceSketchSize("20 + 4, 1 cm", "rectangle"), [24, 10]);
  assert.equal(api.faceSketchSize("5, -2", "rectangle"), undefined);
  const holes = [-15, 15].map(x => api.setHole(api.placeDesignObject({
    ...stock, id: randomUUID(), name: "Face sketch hole", transform: neutral,
    source: { kind: "extrusion", sketch: api.faceSketchProfile("circle", [8, 8], 5) },
  }, api.faceSketchPlacement(frame, [x, 0], true)), true));
  const side = api.makeFaceWorkplane([140, 110, 2.5], [1, 0, 0], [1, 0, 0], [0, 1, 0], 40);
  const boss = api.placeDesignObject({ ...holes[0], transform: neutral,
    source: { kind: "extrusion", sketch: api.faceSketchProfile("rectangle", [8, 3], 2) } },
  api.faceSketchPlacement(side, [4, 0], false));
  assert.deepEqual(boss.transform.translationMm, [141, 114, 2.5]);
  assert.ok(Math.abs(new Vector3(0, 0, 1).applyQuaternion(new Quaternion(...boss.transform.rotation)).x - 1) < 1e-10);
  const plateDesign = { ...projectFile.design, objects: [stock] };
  const history = holes.reduce((state, object) => api.commit(state, { op: "insert", object }), api.initialHistory(plateDesign));
  assert.deepEqual(api.undo(history).current.objects, [stock, holes[0]]);
  const archive = api.encodeProject({ ...projectFile, design: history.current }, "0.6.7");
  assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(archive)["manifest.json"])).schemaVersion, 49);
  assert.deepEqual(api.decodeProject(archive).design.objects, [stock, ...holes]);
  globalThis.self = { postMessage(message) { this.reply = message; } };
  try {
    await import("../dist/geometry-worker.js?mounting-plate-face-sketch");
    await self.onmessage({ data: { id: 1, op: "solid-group", objects: [stock, ...holes], meshes: {} } });
    if (self.reply.error) throw new Error(self.reply.error);
    const result = self.reply.value;
    assert.ok(result);
    assert.deepEqual(result.mesh.dimensionsMm, [60, 40, 5]);
    const topology = api.topology(result.mesh.positions).report;
    assert.equal(topology.shells, 1);
    assert.equal(topology.boundaryEdges, 0);
    for (const x of [-15, 15]) {
      assert.equal(intersections(result.mesh.positions, [x, 0, 15], [0, 0, -1]).length, 0);
      assert.ok(intersections(result.mesh.positions, [x + 4.1, 0, 15], [0, 0, -1]).length >= 2);
    }
  } finally { delete globalThis.self; }
  if (process.env.STUDIO_FACE_SKETCH_EVIDENCE) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(process.env.STUDIO_FACE_SKETCH_EVIDENCE + "/mounting-plate-stock.3dstudio",
      api.encodeProject({ ...projectFile, design: plateDesign }, "0.6.7"));
  }
});

test("design assets retain editable copies and assigned material through project reopen", () => {
  const p = project();
  const original = { ...api.createPrimitive("box", p, ids.object), name: "Reusable block",
    transform: { ...neutral, translationMm: [75, 80, 5] },
    source: { kind: "primitive", primitive: "box", parameters: { widthMm: 20, depthMm: 20, heightMm: 10 } } };
  const material = "aluminum6061";
  const selected = api.applyDesignMaterial(original, material);
  assert.equal(selected.designMaterial, material);
  assert.equal(selected.color, api.inspectionMaterials[material].color);
  assert.equal(api.applyDesignMaterial(selected, material), selected);
  const locked = { ...original, locked: true };
  const hole = api.setHole(original, true);
  assert.equal(api.applyDesignMaterial(locked, material), locked);
  assert.equal(api.applyDesignMaterial(hole, material), hole);
  const newDesign = { ...p.design, objects: [original] };
  const history = api.commit(api.initialHistory(newDesign), { op: "update-many", objects: [selected] });
  assert.equal(api.undo(history).current.objects[0], original);
  assert.equal(api.redo(api.undo(history)).current.objects[0], selected);
  const bundle = api.collectPartBundle("Test component", p.plate, history.current, [original.id], []);
  const inserted = api.instantiatePartBundle(bundle, p.plate.id, randomUUID).objects[0];
  assert.notEqual(inserted.id, selected.id);
  assert.deepEqual(inserted.transform, original.transform);
  assert.notEqual(inserted.source, original.source);
  assert.equal(inserted.designMaterial, material);
  const archived = api.encodeProject({ ...p, design: { ...p.design, objects: [inserted] } }, "0.6.8");
  const manifest = JSON.parse(new TextDecoder().decode(unzipSync(archived)["manifest.json"]));
  assert.equal(manifest.schemaVersion, 50);
  const reopened = api.decodeProject(archived).design.objects[0];
  assert.deepEqual(reopened, inserted);
  assert.equal(api.solidMassGrams(4000, api.inspectionMaterials[reopened.designMaterial].density), 10.8);
  assert.deepEqual(api.exportStl([reopened], {}), api.exportStl([original], {}));
});

test("direct modeling makes a recess, through cuts and an offset rim, with saved guide snaps", async () => {
  const p = project();
  let stock = { ...api.createPrimitive("box", p, ids.object), name: "Mounting plate",
    source: { kind: "primitive", primitive: "box", parameters: { widthMm: 60, depthMm: 40, heightMm: 5 } },
    transform: { ...neutral, translationMm: [110, 110, 2.5] } };
  const face = api.makeFaceWorkplane([110, 110, 5], [0, 0, 1], [1, 0, 0], [0, 1, 0], 60);
  const guide = api.guideInObject(stock, face, { kind: "point", point: [-15, 0] });
  const line = api.guideInObject(stock, face, { kind: "line", point: [0, -5], along: [1, 0] });
  stock = { ...stock, layoutGuides: [guide, line] };
  const candidates = api.guidesOnFace(stock, face);
  const reference = { edges: [], center: [0, 0], min: [-30, -20], max: [30, 20] };
  assert.equal(api.snapFaceSketchPoint(reference, [-14.9, 0.2], 1, undefined, candidates).kind, "Guide point");
  assert.deepEqual(api.snapFaceSketchPoint(reference, [15, -4.8], 1, undefined, candidates),
    { point: [15, -5], kind: "Guide line" });
  const tool = (profile, size, centre, depth, hole, offset = 0, rim = 0) => api.setHole(api.placeDesignObject({
    id: randomUUID(), name: hole ? "Cut" : "Rim", plateId: p.plate.id, transform: neutral,
    source: { kind: "extrusion", sketch: { ...api.faceSketchProfile(profile, size, depth, offset, rim), centered: true } },
  }, api.faceSketchPlacement(face, centre, hole)), hole);
  const recess = tool("circle", [6, 6], [0, 5], 2, true);
  const holes = [-15, 15].map(x => tool("circle", [8, 8], [x, 0], 5, true));
  const rim = tool("rectangle", [8, 6], [0, -10], 3, false, 1, 1.5);
  assert.deepEqual(api.localDimensions(rim), [10, 8, 3]);
  const enlarged = api.changeExtrudedSketch(holes[0], { ...holes[0].source.sketch, outline: { kind: "circle", diameter: 10 } });
  assert.deepEqual(enlarged.transform.translationMm, holes[0].transform.translationMm);
  globalThis.self = { postMessage(message) { this.reply = message; } };
  try {
    await import("../dist/geometry-worker.js?direct-modeling");
    await self.onmessage({ data: { id: 1, op: "measure-wall", object: stock, entry: [95, 110, 5], outward: [0, 0, 1] } });
    assert.equal(self.reply.value?.distanceMm, 5, self.reply.error);
    await self.onmessage({ data: { id: 1, op: "solid-group", objects: [stock, recess, ...holes, rim], meshes: {} } });
    if (self.reply.error) throw new Error(self.reply.error);
    const { mesh, centerMm, bytes } = self.reply.value;
    const hitAt = (x, y) => intersections(mesh.positions, [x + 110 - centerMm[0], y + 110 - centerMm[1], 20], [0, 0, -1])
      .map(hit => 20 - hit.distance + centerMm[2]);
    assert.equal(hitAt(-15, 0).length, 0);
    assert.equal(hitAt(15, 0).length, 0);
    assert.ok(Math.abs(hitAt(0, 5)[0] - 3) < 1e-6);
    assert.ok(Math.abs(hitAt(0, -10)[0] - 5) < 1e-6);
    assert.ok(Math.abs(hitAt(4.5, -10)[0] - 8) < 1e-6);
    const target = { ...stock, id: randomUUID(), source: { kind: "mesh", assetPath: ids.original, dimensionsMm: mesh.dimensionsMm },
      group: { centerMm, members: [stock, recess, ...holes, rim] }, transform: { ...neutral, translationMm: centerMm } };
    target.layoutGuides = api.rebaseGuides(stock, target);
    const history = api.commit(api.initialHistory(p.design), { op: "insert", object: target });
    assert.deepEqual(api.undo(history).current.objects, []);
    const archive = api.encodeProject({ ...p, design: history.current, assets: [{ name: "Plate.stl", path: ids.original, bytes }] }, "0.6.9");
    assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(archive)["manifest.json"])).schemaVersion, 51);
    const reopened = api.decodeProject(archive).design.objects[0];
    assert.deepEqual(reopened.group.members.slice(1), [recess, ...holes, rim]);
    assert.deepEqual(api.guidesOnFace(reopened, face), candidates);
  } finally { delete globalThis.self; }
});

test("linked pattern regeneration keeps identifiers while propagating source edits and edited spacing", () => {
  const p = project();
  const stock = api.createPrimitive("box", p, ids.object);
  const copies = api.linkedPatternMembers(stock, { axis: "X", count: 3, spacing: 24 }, [], randomUUID);
  const source = api.resizeObject(stock, 2, 8, false);
  const changed = api.linkedPatternMembers(source, { axis: "Y", count: 4, spacing: 32 }, copies, randomUUID);
  assert.deepEqual(changed.slice(0, 3).map(object => object.id), copies.map(object => object.id));
  assert.equal(new Set(changed.map(object => object.id)).size, 4);
  for (const [index, object] of changed.entries()) {
    assert.deepEqual(object.transform.translationMm,
      [source.transform.translationMm[0], source.transform.translationMm[1] + index * 32, source.transform.translationMm[2]]);
    assert.deepEqual(object.transform.scale, source.transform.scale);
  }
});

test("linked asset edits propagate across placed copies, undo, detach and reopen", () => {
  const p = project(), plate2 = { ...p.plate, id: randomUUID(), title: "Plate 2" };
  const asset = { assetId: randomUUID(), slot: 0, name: "Linked bracket" };
  const bracket = { ...api.createPrimitive("box", p, ids.object), name: "Linked bracket",
    source: { kind: "part", part: api.defaultPart("bracket") }, componentLink: asset,
    transform: { ...neutral, translationMm: [70, 80, 2.5] } };
  const peer = { ...bracket, id: randomUUID(), name: "Rotated instance",
    transform: { ...bracket.transform, translationMm: [150, 85, 2.5], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] } };
  const separate = api.detachComponentTree({ ...bracket, id: randomUUID() }, true);
  const other = { ...bracket, id: randomUUID(), plateId: plate2.id };
  const otherDesign = { ...p.design, objects: [other] };
  const base = api.initialHistory({ ...p.design, objects: [bracket, peer, separate] });
  const moved = api.commit(base, { op: "update", object: api.moveObjectBy(peer, [0, 3, 0]) });
  assert.equal(moved.current.objects[0], bracket);
  assert.deepEqual(moved.current.objects[1].transform.translationMm, [150, 88, 2.5]);
  const changed = { ...bracket, source: { kind: "part", part: { ...bracket.source.part,
    values: { ...bracket.source.part.values, depth: 8 } } },
    transform: { ...bracket.transform, translationMm: [70, 80, 4] } };
  const updated = api.commit(moved, { op: "update", object: changed });
  const root = updated.current.objects[1];
  assert.deepEqual(root.transform.translationMm.map(value => Number(value.toFixed(6))), [150, 88, 4]);
  assert.deepEqual(root.transform.rotation, peer.transform.rotation);
  assert.equal(root.source.part.values.depth, 8);
  assert.equal(updated.current.objects[2], separate);
  assert.equal(api.undo(updated).current.objects[1].source.part.values.depth, 5);
  const modified = api.synchronizeComponentSources(otherDesign, api.linkedComponentChanges(moved.current, updated.current));
  assert.equal(modified.objects[0].source.part.values.depth, 8);
  assert.equal(modified.objects[0].plateId, plate2.id);
  assert.equal(modified.objects[0].transform.translationMm[2], 4);
  const undone = api.synchronizeComponentSources(modified, api.linkedComponentChanges(updated.current, api.undo(updated).current));
  assert.deepEqual(undone.objects[0].transform.translationMm, other.transform.translationMm);
  assert.equal(undone.objects[0].source.part.values.depth, 5);
  const added = api.copyComponentSource(bracket, root);
  assert.equal(added.source.part.values.depth, 8);
  const file = api.encodeProject({ ...p, design: updated.current, otherPlates: [{ plate: plate2, design: modified }] }, "0.7.0");
  const manifest = JSON.parse(new TextDecoder().decode(unzipSync(file)["manifest.json"]));
  assert.equal(manifest.schemaVersion, 52);
  const reopened = api.decodeProject(file);
  assert.deepEqual(reopened.design.objects[1].componentLink, asset);
  assert.equal(reopened.otherPlates[0].design.objects[0].source.part.values.depth, 8);
  const saved = api.collectPartBundle("Independent asset", p.plate, updated.current, [bracket.id], []);
  assert.equal(saved.objects[0].componentLink, undefined);
  assert.deepEqual(api.linkedPlacementOffset([{ min: [10, 10, 0], max: [25, 20, 5] }],
    [{ min: [10, 10, 0], max: [25, 20, 5] }], [80, 80, 40], 0), [0, 15, 0]);
});

test("published component refresh retains root slots, locked instance placement and archive revision", () => {
  const p = project();
  const root = { ...api.createPrimitive("box", p, ids.object),
    componentLink: { assetId: randomUUID(), slot: 0, name: "Mounting plate" }, locked: true,
    transform: { ...neutral, translationMm: [60, 80, 10] } };
  const fixture = { ...root, id: randomUUID(), locked: undefined, componentLink: undefined };
  assert.deepEqual(api.orderPublishedRoots([root.id, fixture.id], [fixture, root]), [root, fixture]);
  assert.throws(() => api.orderPublishedRoots([root.id], [fixture]), /existing top-level/);
  const source = { ...api.resizeObject(root, 2, 12, false),
    componentLink: { ...root.componentLink, revision: 2 } };
  const refreshed = api.copyComponentSource(root, source);
  const placed = api.moveObjectBy(refreshed, [0, 0, -4]);
  assert.equal(api.componentRevision(root.componentLink), 1);
  assert.equal(api.componentRevision(placed.componentLink), 2);
  assert.deepEqual(placed.transform.translationMm, [60, 80, 6]);
  const started = api.initialHistory({ ...p.design, objects: [root, fixture] });
  const history = api.commit(started, { op: "refresh-components", objects: [placed] });
  assert.equal(history.current.objects[0].locked, true);
  assert.equal(history.current.objects[1], fixture);
  assert.equal(api.undo(history).current.objects[0], root);
  assert.equal(api.commit(history, { op: "refresh-components", objects: [root] }), history);
  const bytes = api.encodeProject({ ...p, design: history.current }, "0.7.1");
  const manifest = JSON.parse(new TextDecoder().decode(unzipSync(bytes)["manifest.json"]));
  assert.equal(manifest.schemaVersion, 53);
  const reopened = api.decodeProject(bytes).design.objects[0];
  assert.equal(api.componentRevision(reopened.componentLink), 2);
  assert.deepEqual(reopened.transform, placed.transform);
});

test("Assets patterns preserve links, edited spacing, identity and settings through reopen", () => {
  const p = project();
  const anchor = { ...api.createPrimitive("box", p, ids.object),
    componentLink: { assetId: randomUUID(), slot: 0, name: "Pattern test", revision: 1 } };
  const begin = api.initialHistory({ ...p.design, objects: [anchor] });
  const memberIds = [anchor.id, randomUUID(), randomUUID(), randomUUID()];
  const create = settings => ({ op: "set-asset-pattern",
    pattern: { settings, memberIds: memberIds.slice(0, settings.count) } });
  const linear = api.commit(begin, create({ kind: "linear", count: 3, axis: "Y", spacing: 24 }));
  const [x, y, z] = anchor.transform.translationMm;
  assert.deepEqual(linear.current.objects.map(node => node.transform.translationMm),
    [[x, y, z], [x, y + 24, z], [x, y + 48, z]]);
  const circular = api.commit(linear, create({ kind: "circular", count: 4, radius: 35, sweep: 360 }));
  const centers = circular.current.objects.map(node => node.transform.translationMm.map(value => Math.round(value)));
  assert.deepEqual(centers, [[x, y, z], [x - 35, y + 35, z], [x - 70, y, z], [x - 35, y - 35, z]]);
  assert.deepEqual(circular.current.objects.map(node => node.id), memberIds);
  assert.equal(api.undo(circular).current.assetPatterns[0].settings.kind, "linear");
  const arc = api.commit(circular, create({ kind: "circular", count: 3, radius: 30, sweep: -180 }));
  assert.deepEqual(arc.current.objects.map(node => node.transform.translationMm.map(value => Math.round(value))),
    [[x, y, z], [x - 30, y - 30, z], [x - 60, y, z]]);
  const refreshed = api.commit(arc, { op: "refresh-components", objects: arc.current.objects.map(node => ({
    ...node, color: "#e36938", componentLink: { ...node.componentLink, revision: 2 },
  })) });
  const bytes = api.encodeProject({ ...p, design: refreshed.current }, "0.7.2");
  const zipped = unzipSync(bytes);
  assert.equal(JSON.parse(new TextDecoder().decode(zipped["manifest.json"])).schemaVersion, 54);
  const reopened = api.decodeProject(bytes).design;
  assert.deepEqual(reopened.assetPatterns, arc.current.assetPatterns);
  assert.deepEqual(reopened.objects.map(node => node.transform), arc.current.objects.map(node => node.transform));
  assert.ok(reopened.objects.every(node => node.componentLink.assetId === anchor.componentLink.assetId &&
    node.componentLink.revision === 2 && node.color === "#e36938"));
  const unlocked = api.commit(api.initialHistory(reopened), { op: "remove-asset-pattern", anchorId: anchor.id });
  assert.equal(unlocked.current.assetPatterns, undefined);
  assert.deepEqual(unlocked.current.objects, reopened.objects);
  assert.equal(api.applyEdit(reopened, { op: "remove", id: memberIds[1] }).assetPatterns, undefined);
  assert.throws(() => api.applyEdit(reopened, create({ kind: "circular", count: 4, radius: 0, sweep: 360 })),
    /valid pattern settings/);
});

test("whole Assets pattern transforms retain spacing, orientation, history and editable reopen", () => {
  const p = project();
  const link = { assetId: randomUUID(), slot: 0, name: "Placement test", revision: 2 };
  const anchor = { ...api.createPrimitive("box", p, ids.object), componentLink: link,
    transform: { ...neutral, translationMm: [100, 70, 10] } };
  const roundedPositions = design => design.objects.map(object =>
    object.transform.translationMm.map(value => Math.round(value * 1e6) / 1e6));
  const memberIds = [anchor.id, randomUUID(), randomUUID(), randomUUID()];
  const seed = api.initialHistory({ ...p.design, objects: [anchor] });
  const linear = { kind: "linear", axis: "X", count: 3, spacing: 30 };
  const row = api.commit(seed, { op: "set-asset-pattern", pattern: { memberIds: memberIds.slice(0, 3), settings: linear } });
  const transform = { op: "transform-asset-pattern", anchorId: anchor.id, moveMm: [-10, 12, 4], turnDeg: 90 };
  const moved = api.commit(row, transform);
  assert.deepEqual(roundedPositions(moved.current), [[120, 52, 14], [120, 82, 14], [120, 112, 14]]);
  assert.deepEqual(api.undo(moved).current.objects, row.current.objects);
  assert.deepEqual(api.redo(api.undo(moved)).current.objects, moved.current.objects);
  assert.ok(moved.current.objects.every(node => node.componentLink === link &&
    Math.abs(node.transform.rotation[2] - Math.SQRT1_2) < 1e-12 && node.transform.scale === anchor.transform.scale));
  const bytes = api.encodeProject({ ...p, design: moved.current }, "0.7.3");
  assert.equal(JSON.parse(new TextDecoder().decode(unzipSync(bytes)["manifest.json"])).schemaVersion, 55);
  const reopened = api.decodeProject(bytes).design;
  assert.deepEqual(reopened.objects, moved.current.objects);
  assert.equal(reopened.assetPatterns[0].rotationDeg, 90);
  const edited = api.applyEdit(reopened, { op: "set-asset-pattern", pattern: {
    memberIds, settings: { ...linear, spacing: 40, count: 4 },
  } });
  assert.deepEqual(roundedPositions(edited), [[120, 52, 14], [120, 92, 14], [120, 132, 14], [120, 172, 14]]);
  const locked = api.applyEdit(reopened, { op: "object-state", field: "locked", ids: [memberIds[1]], enabled: true });
  assert.equal(api.applyEdit(locked, transform), locked);
  assert.throws(() => api.applyEdit(reopened, { ...transform, moveMm: [2 * api.maxTranslationMm, 0, 0] }), /coordinate range/);

  const circle = api.commit(seed, { op: "set-asset-pattern", pattern: {
    memberIds, settings: { kind: "circular", count: 4, radius: 40, sweep: 360 },
  } });
  const turned = api.commit(circle, { ...transform, moveMm: [5, -3, 0], turnDeg: -90 });
  assert.equal(turned.current.assetPatterns[0].rotationDeg, 270);
  assert.deepEqual(roundedPositions(turned.current), [[65, 27, 10], [105, 67, 10], [65, 107, 10], [25, 67, 10]]);
  const more = api.applyEdit(turned.current, { op: "set-asset-pattern", pattern: {
    memberIds: [...memberIds, randomUUID()], settings: { kind: "circular", count: 5, radius: 40, sweep: 360 },
  } });
  assert.ok(more.objects.every(node => Math.abs(Math.hypot(node.transform.translationMm[0] - 65,
    node.transform.translationMm[1] - 67) - 40) < 1e-8));

  const pattern = circle.current.assetPatterns[0], originals = circle.current.objects;
  const base = { ...neutral, translationMm: [60, 70, 10] };
  const rotated = api.assetPatternViewportTransform(pattern, originals, base, {
    ...base, rotation: [0, 0, -Math.SQRT1_2, Math.SQRT1_2],
  }, "rotate");
  const committed = api.commit(circle, rotated.patternEdit);
  assert.deepEqual(committed.current.objects, rotated.objects);
  assert.deepEqual(api.undo(committed).current.objects, originals);
  assert.equal(api.redo(api.undo(committed)).current.assetPatterns[0].rotationDeg, 270);
  const translated = api.assetPatternViewportTransform(pattern, originals, base, {
    ...base, translationMm: [65, 62, 13],
  }, "translate");
  assert.deepEqual(translated.patternEdit, { op: "transform-asset-pattern", anchorId: anchor.id, moveMm: [5, -8, 3], turnDeg: 0 });
  assert.deepEqual(api.commit(circle, translated.patternEdit).current.objects, translated.objects);
  const noMotion = api.assetPatternViewportTransform(pattern, originals, base, base, "rotate");
  assert.equal(noMotion.objects, originals);
  assert.equal(noMotion.patternEdit, undefined);
});

test("pattern size handles edit signed spacing and centered radius without scaling parts", () => {
  const p = project();
  const link = { assetId: randomUUID(), slot: 0, name: "Handle test", revision: 1 };
  const anchor = { ...api.createPrimitive("box", p, ids.object), componentLink: link,
    transform: { ...neutral, translationMm: [110, 110, 10] } };
  const memberIds = [anchor.id, randomUUID(), randomUUID(), randomUUID()];
  const seed = api.initialHistory({ ...p.design, objects: [anchor] });
  for (const settings of [
    { kind: "linear", axis: "Y", count: 4, spacing: -38 },
    { kind: "circular", count: 4, radius: 44, sweep: -270 },
  ]) {
    const original = api.commit(seed, { op: "set-asset-pattern", pattern: { memberIds, settings } });
    const rotated = api.commit(original, { op: "transform-asset-pattern", anchorId: anchor.id,
      turnDeg: 35, moveMm: [5, -3, 2] });
    const design = rotated.current, pattern = design.assetPatterns[0];
    const base = api.assetPatternSizeHandle(pattern, design.objects[0]);
    const direction = new Vector3(...api.assetPatternSizeDirection(pattern));
    const step = settings.kind === "linear" ? settings.count - 1 : 1;
    const candidate = { ...base, translationMm: new Vector3(...base.translationMm).addScaledVector(direction, 3 * step).toArray() };
    const preview = api.assetPatternViewportSize(pattern, design.objects, base, candidate);
    const applied = api.commit(rotated, preview.patternEdit);
    assert.deepEqual(applied.current.objects, preview.objects);
    assert.equal(applied.current.assetPatterns[0].rotationDeg, 35);
    assert.deepEqual(applied.current.objects.map(node => [node.id, node.source, node.componentLink, node.transform.scale, node.transform.rotation]),
      design.objects.map(node => [node.id, node.source, node.componentLink, node.transform.scale, node.transform.rotation]));
    if (settings.kind === "linear") {
      assert.ok(Math.abs(applied.current.assetPatterns[0].settings.spacing + 41) < 1e-9);
      assert.equal(applied.current.objects[0], design.objects[0]);
      for (let index = 1; index < settings.count; index++) {
        const a = new Vector3(...applied.current.objects[index - 1].transform.translationMm);
        assert.ok(Math.abs(a.distanceTo(new Vector3(...applied.current.objects[index].transform.translationMm)) - 41) < 1e-9);
      }
    } else {
      assert.ok(Math.abs(applied.current.assetPatterns[0].settings.radius - 47) < 1e-9);
      const center = new Vector3(...api.assetPatternPivot(pattern, design.objects[0]));
      assert.ok(applied.current.objects.every(node => Math.abs(center.distanceTo(new Vector3(...node.transform.translationMm)) - 47) < 1e-9));
      assert.equal(applied.current.assetPatterns[0].settings.sweep, -270);
    }
    assert.deepEqual(api.undo(applied).current.objects, design.objects);
    assert.deepEqual(api.redo(api.undo(applied)).current.objects, applied.current.objects);
    assert.deepEqual(api.decodeProject(api.encodeProject({ ...p, design: applied.current }, "0.7.5")).design, applied.current);
    assert.equal(api.assetPatternViewportSize(pattern, design.objects, base, base).objects, design.objects);
    const locked = api.applyEdit(design, { op: "object-state", field: "locked", ids: [memberIds[1]], enabled: true });
    assert.equal(api.applyEdit(locked, preview.patternEdit), locked);
  }
});

test("canvas count and signed sweep retain links, fixed placement and one-step history after reopen", () => {
  const p = project();
  const anchor = { ...api.createPrimitive("box", p, ids.object),
    componentLink: { assetId: randomUUID(), slot: 0, name: "Count and sweep fixture", revision: 2 },
    transform: { ...neutral, translationMm: [140, 110, 10] } };
  const memberIds = [anchor.id, randomUUID(), randomUUID(), randomUUID()];
  const seed = api.initialHistory({ ...p.design, objects: [anchor] });
  const pattern = { memberIds, settings: { kind: "circular", count: 4, radius: 45, sweep: -360 } };
  const full = api.commit(seed, { op: "set-asset-pattern", pattern });
  const turned = api.commit(full, { op: "transform-asset-pattern", anchorId: anchor.id, moveMm: [5, 7, 0], turnDeg: 20 });
  const basePattern = turned.current.assetPatterns[0];
  const enlarged = api.commit(turned, { op: "set-asset-pattern", pattern: {
    ...basePattern, memberIds: [...memberIds, randomUUID()], settings: { ...pattern.settings, count: 5 },
  } });
  assert.equal(enlarged.current.objects.length, 5);
  assert.deepEqual(enlarged.current.objects.slice(0, 4).map(object => object.id), memberIds);
  assert.deepEqual(api.undo(enlarged).current.objects, turned.current.objects);
  const smaller = api.commit(enlarged, { op: "set-asset-pattern", pattern: {
    ...basePattern, memberIds: memberIds.slice(0, 3), settings: { ...pattern.settings, count: 3 },
  } });
  assert.deepEqual(smaller.current.objects.map(node => node.id), memberIds.slice(0, 3));
  assert.deepEqual(api.undo(smaller).current.objects, enlarged.current.objects);
  const active = enlarged.current.assetPatterns[0], members = enlarged.current.objects;
  const center = api.assetPatternPivot(active, members[0]);
  const base = { ...neutral, translationMm: center };
  const unchanged = api.assetPatternViewportSweep(active, members, base, -30);
  assert.equal(unchanged.objects, members);
  const preview = api.assetPatternViewportSweep(active, members, base, 90);
  assert.deepEqual(preview.patternEdit, { op: "sweep-asset-pattern", anchorId: anchor.id, sweepDeg: -270 });
  const swept = api.commit(enlarged, preview.patternEdit);
  assert.deepEqual(swept.current.objects, preview.objects);
  assert.equal(swept.current.objects[0], members[0]);
  assert.equal(swept.current.assetPatterns[0].rotationDeg, 20);
  assert.ok(swept.current.objects.every(object => object.componentLink === anchor.componentLink &&
    Math.abs(new Vector3(...object.transform.translationMm).distanceTo(new Vector3(...center)) - 45) < 1e-9));
  assert.deepEqual(api.undo(swept).current.objects, members);
  assert.deepEqual(api.redo(api.undo(swept)).current.objects, swept.current.objects);
  const bytes = api.encodeProject({ ...p, design: swept.current }, "0.7.6");
  assert.deepEqual(api.decodeProject(bytes).design, swept.current);
});
