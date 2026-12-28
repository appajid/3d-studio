import { build } from "esbuild";
import { createHash, randomUUID } from "node:crypto";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { Worker } from "node:worker_threads";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";

const source = [
  "./src/create/describe-edit.ts", "./src/create/precision.ts", "./src/create/measurement.ts", "./src/ui/viewport-ruler.ts", "./src/ui/viewport-projection.ts", "./src/create/design-quantity.ts", "./src/create/workplane.ts", "./src/create/face-workplane.ts", "./src/create/pattern.ts", "./src/create/viewport-transform.ts", "./src/ui/viewport-handles.ts", "./src/ui/viewport-selection.ts", "./src/create/selection.ts", "./src/prepare/plate.ts", "./src/print/resin-hollowing.ts", "./src/print/resin-placements.ts", "./src/print/resin.ts", "./src/desktop/resin-layers.ts", "./src/desktop/goo.ts", "./src/desktop/gray-png.ts", "./src/create/design.ts", "./src/create/history.ts", "./src/geometry/mesh.ts", "./src/geometry/topology.ts",
  "./src/print/setup.ts", "./src/print/custom-printer.ts", "./src/library/project.ts", "./src/interchange/drawing-sheet.ts", "./src/library/zip.ts", "./src/desktop/files.ts", "./src/interchange/three-mf.ts",
].map(path => `export * from ${JSON.stringify(path)};`).join("\n");
const viewportClasses = 'export { BoxGeometry, Mesh, Object3D, PerspectiveCamera, Scene } from "three";';
const result = await build({ stdin: { contents: source + "\n" + viewportClasses, resolveDir: process.cwd() },
  bundle: true, platform: "node", format: "esm", write: false });
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
const projectId = "a1939d2f-9f11-40aa-ba29-0365d2bc152a";
const plateId = "496ab3ea-a8ce-4649-b6bd-dd364736a45d";
const objectId = "39d420a2-7e85-4410-90a1-9895509f1433";
const assetPath = `assets/${objectId}.stl`;
const fixture = () => api.newProject(projectId, plateId, "2026-12-02T04:00:00Z");

test("resin setup survives portable multi-plate archives and rejects invalid hole references", () => {
  const project = fixture();
  const object = api.createPrimitive("box", project, objectId);
  project.design = api.applyEdit(project.design, { op: "insert", object });
  const second = { id: randomUUID(), title: "Second plate", sizeMm: [118, 66, 150] };
  const secondObject = { ...object, id: randomUUID(), plateId: second.id };
  const setup = {
    format: "pwmo", supports: false, hollow: { active: true, wallMm: 1.6, drains: [{
      id: randomUUID(), objectId, sourceKey: api.resinSourceKey(object.source), point: [-17, 4, 0],
      outward: [-1, 0, 0], diameterMm: 3, depthMm: 5,
    }] },
  };
  project.otherPlates = [{ plate: second, design: { revision: 1, objects: [secondObject] },
    resinSetup: { ...setup, format: "sl1", supports: true, hollow: {
      ...setup.hollow, drains: [{ ...setup.hollow.drains[0], objectId: secondObject.id }],
    } } }];
  assert.equal(project.resinSetup, undefined);
  const packed = api.encodeProject(project, "0.5.17");
  const archived = unzipSync(packed);
  const manifest = JSON.parse(Buffer.from(archived["manifest.json"]).toString());
  assert.equal(manifest.schemaVersion, 12);
  const restored = api.decodeProject(packed);
  assert.deepEqual(restored.otherPlates[0].resinSetup, project.otherPlates[0].resinSetup);
  const active = api.activatePlate(restored, second.id);
  assert.equal(active.resinSetup.format, "sl1");
  assert.equal(api.activatePlate(active, plateId).resinSetup, undefined);
  assert.throws(() => api.encodeProject({ ...project, resinSetup: {
    ...setup, hollow: { ...setup.hollow, drains: [{ ...setup.hollow.drains[0], objectId: secondObject.id }] },
  } }, "0.5.17"), /invalid design data/);
  const old = { ...fixture(), printSetup: { ...api.defaultPrintSettings, printer: "p1s" } };
  assert.deepEqual(api.decodeProject(api.encodeProject(old, "0.5.17")), old);
  const moved = { ...object, transform: { translationMm: [50, 40, 13], scale: [2, 1, 1],
    rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] } };
  const [hole] = api.resolveResinDrains(setup.hollow, [moved]);
  assert.deepEqual(hole.point.map(Math.round), [46, 6, 13]);
  assert.ok(Math.hypot(hole.inward[0], hole.inward[1] - 1, hole.inward[2]) < 1e-8);
  assert.deepEqual(api.resolveResinDrains(setup.hollow, [{ ...object, source: { ...object.source,
    parameters: { ...object.source.parameters, widthMm: 40 },
  } }]), []);
});

test("Design Studio keeps exact sizes, offsets and independent copies through undo, reopen and Prepare", async () => {
  const project = fixture();
  const original = api.createPrimitive("box", project, objectId);
  const [targetX, targetY, targetZ] = [51, 40, 39];
  const scaled = api.resizeObject(original, 0, targetX, true);
  assert.deepEqual(scaled.transform.scale, [1.5, 1.5, 1.5]);
  assert.throws(() => api.resizeObject(scaled, 0, Infinity, true), /supported range/);
  const stretched = api.resizeObject(scaled, 1, targetY, false);
  assert.deepEqual(api.localDimensions(stretched).map((n, axis) => n * stretched.transform.scale[axis]), [targetX, targetY, targetZ]);
  const varied = api.resizeObject(stretched, 0, 76.5, true);
  assert.deepEqual(api.localDimensions(varied).map((n, axis) => n * varied.transform.scale[axis]), [76.5, 60, 58.5]);

  const meshBytes = api.exportStl([original], {});
  const mesh = api.parseStl(meshBytes);
  const sources = [{ path: assetPath, name: "Reusable source", bytes: meshBytes }];
  const models = { [assetPath]: mesh };
  const meshObject = { ...stretched, source: { kind: "mesh", assetPath, dimensionsMm: mesh.dimensionsMm },
    transform: { ...stretched.transform, rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] } };
  const moved = api.moveObjectBy(meshObject, [7.125, -2.375, 10]);
  assert.deepEqual(moved.transform.translationMm, [117.125, 107.625, 23]);
  assert.throws(() => api.moveObjectBy(meshObject, [1e20, 0, 0]), /coordinate range/);
  const plate = project.plate.sizeMm;
  const fitted = { ...moved, transform: api.placeObject(moved, plate, "drop", mesh) };
  const originalFit = api.checkFit(fitted, plate, mesh);
  assert.deepEqual(originalFit.size.map(Math.round), [targetY, targetX, targetZ]);
  assert.equal(originalFit.floatingMm, 0);
  const blocker = api.moveObjectBy(fitted, [45, 0, 0]);
  blocker.id = randomUUID();
  const copy = api.duplicateObject(fitted, randomUUID(), plate, [originalFit, api.checkFit(blocker, plate, mesh)]);
  assert.equal(copy.source, fitted.source);
  assert.ok(Math.abs(copy.transform.translationMm[1] - fitted.transform.translationMm[1] - 56) < 1e-8);
  assert.equal(copy.transform.translationMm[0], fitted.transform.translationMm[0]);
  const center = api.placeObject(fitted, plate, "center", mesh);
  assert.deepEqual(center.translationMm.slice(0, 2).map(Math.round), [110, 110]);
  assert.throws(() => api.duplicateObject(fitted, randomUUID(), [20, 20, 20], [
    api.checkFit(fitted, [20, 20, 20], mesh),
  ]), /inside the build space/);
  const occupied = [-1, 1].flatMap(sign => [
    api.moveObjectBy(fitted, [45 * sign, 0, 0]), api.moveObjectBy(fitted, [0, 56 * sign, 0]),
  ]);
  assert.throws(() => api.duplicateObject(fitted, randomUUID(), plate, [originalFit,
    ...occupied.map(block => api.checkFit(block, plate, mesh))]), /No room beside/);

  let history = api.initialHistory(project.design);
  history = api.commit(history, { op: "insert", object: fitted });
  history = api.commit(history, { op: "insert", object: copy });
  const undone = api.undo(history);
  assert.deepEqual(undone.current.objects.map(object => object.id), [objectId]);
  const redone = api.redo(undone);
  const updated = api.commit(redone, { op: "update", object: api.moveObjectBy(copy, [1.125, 0, 0]) });
  assert.deepEqual(updated.current.objects[0], fitted);
  const bytes = api.encodeProject({ ...project, title: "Design Studio precision fixture", design: updated.current, assets: sources }, "0.5.18");
  const reopened = api.decodeProject(bytes);
  assert.deepEqual(reopened.design, updated.current);
  assert.equal(reopened.assets.length, 1);
  const reports = reopened.design.objects.map(object => api.checkFit(object, plate, mesh));
  assert.ok(reports.every(report => report.floatingMm === 0 && !report.outside.some(Boolean)));
  assert.equal(api.exportStl(reopened.design.objects, models).length, meshBytes.length * 2 - 84);
  if (process.env.STUDIO_DESIGN_EVIDENCE) {
    await writeFile(join(process.env.STUDIO_DESIGN_EVIDENCE, "precision-round-trip.3dstudio"), bytes);
    console.log(JSON.stringify({ designPrecision: true, checkedObjects: reports.map(report => ({
      mm: report.size.map(value => Math.round(value * 1000) / 1000), outside: report.outside, floatingMm: report.floatingMm,
    })), sharedAssets: reopened.assets.length, projectSha256: createHash("sha256").update(bytes).digest("hex") }));
  }
});

test("workplane and surface placement align against a fixed reference and survive Prepare handoff", async () => {
  const project = fixture();
  const plate = project.plate.sizeMm;
  assert.deepEqual(api.snapWorkplanePoint([83.76, 92.12, 10], plate, 0.5), [84, 92, 0]);
  assert.deepEqual(api.snapWorkplanePoint([0.27, 219.95, 4], plate, 0), [0.27, 219.95, 0]);
  assert.deepEqual(api.snapWorkplanePoint([221, 80, 0], plate, 0), undefined);

  const fixed = api.placeDesignObject(api.createPrimitive("box", project, objectId),
    { kind: "workplane", point: [84, 92, 0] });
  const onFace = api.placeDesignObject(api.createPrimitive("box", project, randomUUID()),
    { kind: "surface", point: [101, 92, 13], outward: [1, 0, 0] });
  const face = api.checkFit(onFace, plate);
  assert.ok(Math.abs(face.min[0] - 101) < 1e-8);
  assert.ok(Math.abs(face.max[0] - 127) < 1e-8);
  assert.ok(Math.abs(face.min[1] - 75) < 1e-8);
  const slope = Math.SQRT1_2;
  const tilted = api.placeDesignObject(api.createPrimitive("box", project, randomUUID()),
    { kind: "surface", point: [100, 50, 30], outward: [0, slope, slope] });
  const point = tilted.transform.translationMm;
  assert.ok(Math.abs(point[1] - 50 - 13 * slope) < 1e-9);
  assert.ok(Math.abs(point[2] - 30 - 13 * slope) < 1e-9);
  const over = api.placeDesignObject(api.createPrimitive("box", project, randomUUID()),
    { kind: "surface", point: [84, 92, 26], outward: [0, 0, 1] });
  assert.equal(api.checkFit(over, plate).floatingMm, 26);
  const moving = api.placeDesignObject(api.createPrimitive("cylinder", project, randomUUID()),
    { kind: "workplane", point: [148, 125, 0] });
  const fit = api.checkFit(fixed, plate);
  const reports = [fit, api.checkFit(moving, plate)];
  const aligned = api.alignDesignObject(moving, fixed.id, reports, ["unchanged", "min", "center"]);
  const alignedFit = api.checkFit(aligned, plate);
  assert.ok(Math.abs(alignedFit.min[1] - fit.min[1]) < 1e-8);
  assert.ok(Math.abs((alignedFit.min[2] + alignedFit.max[2]) / 2 - 13) < 1e-8);
  assert.equal(aligned.transform.translationMm[0], 148);
  assert.deepEqual(aligned.transform.rotation, moving.transform.rotation);
  assert.throws(() => api.alignDesignObject(moving, moving.id, reports, ["min", "min", "min"]), /different object/);
  assert.equal(api.alignDesignObject(moving, fixed.id, reports, ["unchanged", "unchanged", "unchanged"]), moving);
  // Alignment may put a larger object below the plate. Prepare reports it until the user drops it.
  assert.equal(alignedFit.outside[2], true);
  const landed = { ...aligned, transform: api.placeObject(aligned, plate, "drop") };
  assert.deepEqual(api.checkFit(landed, plate).outside, [false, false, false]);
  let history = api.commit(api.initialHistory(project.design), { op: "insert-many", objects: [fixed, moving] });
  history = api.commit(history, { op: "update", object: landed });
  const undone = api.undo(history);
  assert.deepEqual(undone.current.objects, [fixed, moving]);
  const redone = api.redo(undone);
  assert.equal(redone.current.objects[0], fixed);
  const archive = api.encodeProject({ ...project, title: "Workplane and alignment fixture", design: redone.current }, "0.5.19");
  const reopened = api.decodeProject(archive);
  assert.deepEqual(reopened.design, redone.current);
  const prepared = reopened.design.objects.map(object => api.checkFit(object, plate));
  assert.ok(prepared.every(report => !report.outside.some(Boolean) && report.floatingMm === 0));
  if (process.env.STUDIO_DESIGN_EVIDENCE) {
    await writeFile(join(process.env.STUDIO_DESIGN_EVIDENCE, "workplane-alignment.3dstudio"), archive);
    console.log(JSON.stringify({ workplaneAlignment: true, fixedPosition: fixed.transform.translationMm,
      movedPosition: landed.transform.translationMm, fixedYMin: prepared[0].min[1], alignedYMin: prepared[1].min[1],
      surfaceContactX: face.min[0], projectSha256: createHash("sha256").update(archive).digest("hex") }));
  }
});

test("mirror and linear pattern preserve asymmetric geometry, source assets and editable projects", async () => {
  const project = fixture();
  const vertices = [[0, 0, 0], [18, 0, 0], [0, 12, 0], [3, 4, 10]];
  const faces = [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]];
  const sourceBytes = new TextEncoder().encode("solid wedge\n" + faces.map(face =>
    "facet normal 0 0 0\nouter loop\n" + face.map(index => "vertex " + vertices[index].join(" ")).join("\n") +
    "\nendloop\nendfacet").join("\n") + "\nendsolid wedge\n");
  const mesh = api.parseStl(sourceBytes);
  const source = { kind: "mesh", assetPath, dimensionsMm: mesh.dimensionsMm };
  const meshes = { [assetPath]: mesh };
  const toWorld = (object, points) => {
    const matrix = api.objectMatrix(object.transform).elements;
    return Array.from({ length: points.length / 3 }, (_, i) => {
      const [x, y, z] = points.slice(i * 3, i * 3 + 3);
      return [0, 1, 2].map(axis => matrix[axis] * x + matrix[axis + 4] * y + matrix[axis + 8] * z + matrix[axis + 12]);
    });
  };
  const rounded = points => points.map(point => point.map(value => Number(value.toFixed(4))).join(",")).sort();
  const uncentered = bytes => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({ length: view.getUint32(80, true) * 3 }, (_, i) => {
      const offset = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
      return [0, 4, 8].map(delta => view.getFloat32(offset + delta, true));
    });
  };
  const volume = points => {
    let sum = 0;
    for (let i = 0; i < points.length; i += 3) {
      const [[a, b, c], [d, e, f], [g, h, j]] = points.slice(i, i + 3);
      sum += a * (e * j - f * h) + b * (f * g - d * j) + c * (d * h - e * g);
    }
    return sum / 6;
  };
  const original = {
    id: objectId, name: "Asymmetric wedge", plateId, source,
    transform: { translationMm: [70, 100, 9], rotation: [0.2, 0.4, 0.2, Math.sqrt(0.76)], scale: [1.25, 0.75, 1.5] },
  };
  const before = toWorld(original, mesh.positions);
  const originalMesh = mesh.positions.slice();
  for (const [index, axis] of ["X", "Y", "Z"].entries()) {
    const mirror = api.mirrorObject(original, axis);
    const expected = before.map(point => point.map((value, coordinate) => coordinate === index
      ? 2 * original.transform.translationMm[index] - value : value));
    const reflected = toWorld(mirror, api.trianglePositions(mirror, mesh));
    assert.deepEqual(rounded(reflected), rounded(expected));
    assert.ok(volume(reflected) > 0 && Math.abs(volume(reflected) - volume(before)) < 1e-5);
    const stl = uncentered(api.exportStl([mirror], meshes));
    assert.deepEqual(rounded(stl), rounded(expected));
    assert.ok(volume(stl) > 0);
    const roundTrip = api.mirrorObject(mirror, axis);
    assert.equal(roundTrip.transform.mirroredX, undefined);
    assert.deepEqual(rounded(toWorld(roundTrip, mesh.positions)), rounded(before));
    assert.equal(mirror.source, original.source);
    assert.equal(mirror.id, original.id);
    assert.deepEqual(mirror.transform.scale, original.transform.scale);
  }
  const indexed = api.mirrorObject(api.createPrimitive("box", project, randomUUID()), "X");
  assert.ok(volume(uncentered(api.exportStl([indexed], {}))) > 0);
  assert.deepEqual(mesh.positions, originalMesh);

  const mirror = api.mirrorObject({ ...original, transform: { ...original.transform,
    rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] } }, "X");
  const plate = project.plate.sizeMm;
  const grounded = { ...mirror, transform: api.placeObject(mirror, plate, "drop", mesh) };
  const copies = api.linearPattern(grounded, "X", 3, 42.125, 10, randomUUID);
  assert.deepEqual(copies.map(copy => copy.transform.translationMm[0]), [112.125, 154.25]);
  assert.ok(copies.every(copy => copy.source === source && copy.transform.mirroredX));
  assert.equal(api.linearPattern(grounded, "Y", 2, -36, 1, randomUUID)[0].transform.translationMm[1], 64);
  assert.throws(() => api.linearPattern(grounded, "X", 51, 1, 100, randomUUID), /2 to 50/);
  assert.throws(() => api.linearPattern(grounded, "X", 3, 1, 1, randomUUID), /object limit/);
  assert.throws(() => api.linearPattern(grounded, "X", 2, 0, 1, randomUUID), /nonzero/);
  assert.throws(() => api.linearPattern(grounded, "X", 3, 20_000, 10, randomUUID), /coordinate range/);
  const tooFar = api.linearPattern(grounded, "X", 2, 200, 1, randomUUID)[0];
  assert.equal(api.checkFit(tooFar, plate, mesh).outside[0], true);

  let history = api.commit(api.initialHistory(project.design), { op: "insert", object: original });
  history = api.commit(history, { op: "update", object: grounded });
  assert.equal(api.undo(history).current.objects[0], original);
  history = api.commit(history, { op: "insert-many", objects: copies });
  const undone = api.undo(history);
  assert.deepEqual(undone.current.objects, [grounded]);
  assert.deepEqual(api.redo(undone).current.objects, [grounded, ...copies]);
  const resize = api.resizeObject(copies[0], 0, 30, false);
  assert.equal(resize.transform.mirroredX, true);
  assert.equal(grounded.transform.scale[0], 1.25);

  const saved = api.encodeProject({ ...project, design: history.current, title: "Mirror and pattern fixture",
    assets: [{ path: assetPath, name: "Asymmetric wedge.stl", bytes: sourceBytes }] }, "0.5.20");
  const archive = unzipSync(saved);
  const manifest = JSON.parse(Buffer.from(archive["manifest.json"]));
  assert.equal(manifest.schemaVersion, 13);
  const decoded = api.decodeProject(saved);
  assert.deepEqual(decoded.design, history.current);
  assert.deepEqual(decoded.assets[0].bytes, sourceBytes);
  assert.equal(decoded.assets.length, 1);
  archive["manifest.json"] = Buffer.from(JSON.stringify({ ...manifest, schemaVersion: 12 }));
  assert.throws(() => api.decodeProject(zipSync(archive)), /invalid design data/);
  assert.throws(() => api.encodeProject({ ...decoded, design: { ...decoded.design, objects: [
    { ...grounded, transform: { ...grounded.transform, mirroredX: false } },
  ] } }, "0.5.20"), /invalid design data/);
  const reports = decoded.design.objects.map(object => api.checkFit(object, plate, mesh));
  assert.ok(reports.every(report => !report.outside.some(Boolean) && report.floatingMm === 0));
  const stl = api.exportStl(decoded.design.objects, meshes);
  const threeMf = api.exportThreeMf(decoded.design.objects, meshes);
  const imported = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../dist/archive-worker.cjs", import.meta.url),
      { workerData: { kind: "import-three-mf", bytes: threeMf } });
    worker.once("message", ({ error, value }) => error ? reject(new Error(error)) : resolve(value));
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("3MF import worker exited without a result.")));
  });
  assert.deepEqual(imported.warnings, []);
  assert.equal(imported.parts.length, 3);
  const points = uncentered(stl);
  for (const [i, { mesh: importedMesh, center }] of imported.parts.entries()) {
    const shifted = Array.from({ length: importedMesh.positions.length / 3 }, (_, j) =>
      center.map((value, k) => value + importedMesh.positions[j * 3 + k]));
    assert.deepEqual(rounded(shifted), rounded(points.slice(i * 12, (i + 1) * 12)));
    assert.ok(volume(shifted) > 0);
  }

  const draft = { active: true, wallMm: 1.6, drains: [{ id: randomUUID(), objectId, sourceKey: api.resinSourceKey(source),
    point: [2, 3, -5], outward: [0, -1, 0], diameterMm: 3, depthMm: 4 }] };
  const [drain] = api.resolveResinDrains(draft, [grounded]);
  const [unreflected] = api.resolveResinDrains(draft, [api.mirrorObject(grounded, "X")]);
  assert.ok(Math.abs(drain.point[0] + unreflected.point[0] - 2 * grounded.transform.translationMm[0]) < 1e-9);
  assert.ok(Math.abs(drain.inward[0] + unreflected.inward[0]) < 1e-9);

  if (process.env.STUDIO_PATTERN_EVIDENCE) {
    const output = process.env.STUDIO_PATTERN_EVIDENCE;
    await Promise.all([
      writeFile(join(output, "mirror-pattern.3dstudio"), saved),
      writeFile(join(output, "mirror-pattern.stl"), stl),
      writeFile(join(output, "mirror-pattern.3mf"), threeMf),
      writeFile(join(output, "asymmetric-wedge.stl"), sourceBytes),
    ]);
    console.log(JSON.stringify({ mirrorPattern: true, schemaVersion: manifest.schemaVersion, projectSha256: createHash("sha256").update(saved).digest("hex"),
      sharedAssets: decoded.assets.length, positions: decoded.design.objects.map(object => object.transform.translationMm),
      fit: reports.map(report => ({ outside: report.outside, floatingMm: report.floatingMm })) }));
  }
});

test("viewport handles preview bounded transforms and commit each completed drag as one edit", () => {
  const project = fixture();
  const original = api.mirrorObject(api.createPrimitive("box", project, objectId), "X");
  let history = api.commit(api.initialHistory(project.design), { op: "insert", object: original });
  const position = api.viewportTransform(original, { ...original.transform, translationMm: [124.25, 110, 13] }, "translate");
  const moved = api.viewportTransform(original, { ...original.transform, translationMm: [130.5, 110, 13] }, "translate");
  assert.deepEqual(api.transformReadout(position, "translate"), { label: "Position", values: [124.25, 110, 13], unit: "mm" });
  assert.equal(history.current.objects[0], original);
  history = api.commit(history, { op: "update", object: moved });
  assert.equal(api.undo(history).current.objects[0], original);

  const resized = api.viewportTransform(moved, { ...moved.transform, scale: [1.5, 0.75, 1] }, "scale");
  assert.deepEqual(api.transformReadout(resized, "scale"), { label: "Size", values: [51, 25.5, 26], unit: "mm" });
  assert.deepEqual(api.viewportTransform(moved, { ...moved.transform, scale: [-1, 300, 1] }, "scale").transform.scale, [0.001, 100, 1]);
  history = api.commit(history, { op: "update", object: resized });
  assert.equal(api.undo(history).current.objects[0], moved);

  const rotated = api.viewportTransform(resized, { ...resized.transform, rotation: [0, 0, 1, 1] }, "rotate");
  assert.equal(Math.round(api.transformReadout(rotated, "rotate").values[2]), 90);
  assert.equal(rotated.transform.mirroredX, true);
  assert.equal(rotated.source, original.source);
  assert.equal(api.viewportTransform(rotated, { ...rotated.transform, rotation: rotated.transform.rotation.map(value => -value) }, "rotate"), rotated);
  assert.equal(api.viewportTransform(rotated, { ...rotated.transform, scale: [1, NaN, 1] }, "scale"), rotated);
  history = api.commit(history, { op: "update", object: rotated });
  assert.equal(api.undo(history).current.objects[0], resized);
  assert.equal(api.redo(api.undo(history)).current.objects[0], rotated);
  const reopened = api.decodeProject(api.encodeProject({ ...project, design: history.current }, "0.5.21"));
  assert.deepEqual(reopened.design.objects[0], rotated);
  const fit = api.checkFit(rotated, project.plate.sizeMm);
  assert.deepEqual(fit.size.map(value => Math.round(value * 10) / 10), [25.5, 51, 26]);
  assert.deepEqual(fit.outside, [false, false, false]);
  assert.equal(fit.floatingMm, 0);
});

test("viewport pointer capture publishes live values, commits on release and cancels cleanly", () => {
  const project = fixture();
  const selected = api.createPrimitive("box", project, objectId);
  const scene = new api.Scene();
  const camera = new api.PerspectiveCamera(38, 640 / 480, 0.1, 1000);
  camera.position.set(110, 110, 113);
  camera.lookAt(110, 110, 13);
  camera.updateMatrixWorld();
  const visual = new api.Object3D();
  scene.add(visual);

  class Canvas extends EventTarget {
    captured = null;
    getBoundingClientRect() { return { left: 0, top: 0, width: 640, height: 480 }; }
    focus() {}
    setPointerCapture(id) { this.captured = id; }
    hasPointerCapture(id) { return this.captured === id; }
    releasePointerCapture() { this.captured = null; }
  }

  const canvas = new Canvas();
  const orbit = { enabled: true };
  const changes = [];
  const preview = [];
  const root = new EventTarget();
  const previousWindow = globalThis.window;
  globalThis.window = root;
  const handles = api.createViewportHandles(canvas, scene, camera, orbit, () => {},
    object => preview.push(object), (original, next) => changes.push({ original, next }));
  const pointer = (type, clientX, clientY, pointerId = 1) => canvas.dispatchEvent(Object.assign(
    new Event(type, { cancelable: true }), { button: 0, clientX, clientY, pointerId }));
  const key = value => root.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: value }));
  const reset = tool => {
    api.showTransform(visual, selected);
    handles.sync([{ object: selected, visual }], tool);
    scene.updateMatrixWorld(true);
  };

  try {
    reset("translate");
    pointer("pointerdown", 372, 240);
    assert.equal(canvas.captured, 1);
    assert.equal(orbit.enabled, false);
    pointer("pointermove", 390, 240);
    const first = preview.at(-1).values[0];
    pointer("pointermove", 414, 240);
    const second = preview.at(-1).values[0];
    assert.ok(second > first && first > 110);
    assert.equal(changes.length, 0);
    assert.equal(visual.position.x, second);
    pointer("pointerup", 414, 240);
    assert.equal(changes.length, 1);
    assert.deepEqual(changes[0].original, [selected]);
    assert.equal(changes[0].next[0].transform.translationMm[0], second);
    assert.equal(orbit.enabled, true);
    assert.equal(preview.at(-1).values[0], second);

    reset("scale");
    pointer("pointerdown", 372, 240);
    pointer("pointermove", 399, 240);
    assert.ok(preview.at(-1).values[0] > 34);
    key("Escape");
    assert.equal(canvas.captured, null);
    assert.equal(visual.scale.x, 1);
    assert.equal(changes.length, 1);
    assert.equal(preview.at(-1).values[0], 34);
    pointer("pointerdown", 372, 240);
    pointer("pointermove", 399, 240);
    pointer("pointerup", 399, 240);
    assert.equal(changes.length, 2);
    assert.ok(changes[1].next[0].transform.scale[0] > 1);

    reset("rotate");
    pointer("pointerdown", 358, 278);
    pointer("pointermove", 358, 202);
    assert.ok(Math.abs(preview.at(-1).values[2]) > 30);
    assert.equal(changes.length, 2);
    pointer("pointerup", 358, 202);
    assert.equal(changes.length, 3);

    reset("translate");
    pointer("pointerdown", 372, 240);
    pointer("pointermove", 389, 240);
    pointer("pointercancel", 389, 240);
    assert.equal(changes.length, 3);
    assert.equal(visual.position.x, 110);
    assert.equal(orbit.enabled, true);

    pointer("pointerdown", 372, 240);
    pointer("pointerup", 372, 240);
    assert.equal(changes.length, 3);

    const otherVisual = new api.Mesh(new api.BoxGeometry(4, 4, 4));
    const firstVisual = new api.Mesh(new api.BoxGeometry(4, 4, 4));
    scene.add(firstVisual, otherVisual);
    const left = api.moveObjectBy(selected, [-16, 0, 0]);
    const right = { ...api.moveObjectBy(selected, [16, 0, 0]), id: randomUUID() };
    const members = [{ object: left, visual: firstVisual }, { object: right, visual: otherVisual }];
    for (const { object, visual } of members) api.showTransform(visual, object);
    handles.sync(members, "translate");
    scene.updateMatrixWorld(true);
    pointer("pointerdown", 372, 240);
    pointer("pointermove", 400, 240);
    assert.equal(preview.at(-1).label, "Selection center");
    assert.ok(firstVisual.position.x > 94 && otherVisual.position.x > 126);
    key("Escape");
    assert.equal(firstVisual.position.x, 94);
    assert.equal(otherVisual.position.x, 126);
    assert.equal(changes.length, 3);
    pointer("pointerdown", 372, 240);
    pointer("pointermove", 400, 240);
    pointer("pointerup", 400, 240);
    assert.equal(changes.length, 4);
    assert.equal(changes[3].next.length, 2);
    assert.ok(Math.abs(changes[3].next[1].transform.translationMm[0] - changes[3].next[0].transform.translationMm[0] - 32) < 1e-9);
    otherVisual.geometry.dispose();
    firstVisual.geometry.dispose();
  } finally {
    handles.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test("box selection and Shift select the intended objects, including projected rotated bounds", () => {
  const camera = new api.PerspectiveCamera(45, 1, 1, 1000);
  camera.position.set(0, 0, 100);
  camera.lookAt(0, 0, 0);
  const size = { width: 600, height: 600 };
  const positions = [["left", -25, 0, 0], ["right", 25, 0, 0], ["behind", 0, 0, 140], ["below", 0, -30, 0]];
  const meshes = positions.map(([id, x, y, z]) => {
    const mesh = new api.Mesh(new api.BoxGeometry(12, 8, 4));
    mesh.position.set(x, y, z);
    mesh.rotation.z = Math.PI / 5;
    mesh.userData.id = id;
    mesh.updateMatrixWorld();
    return mesh;
  });
  try {
    const left = api.boxHits({ left: 60, right: 205, top: 254, bottom: 348 }, size, meshes, camera);
    const upper = api.boxHits({ left: 80, right: 520, top: 254, bottom: 348 }, size, meshes, camera);
    assert.deepEqual(left, ["left"]);
    assert.deepEqual(upper, ["left", "right"]);
    assert.deepEqual(api.updateSelection(["below"], upper, "add"), ["below", "left", "right"]);
    assert.deepEqual(api.updateSelection(upper, ["left"], "toggle"), ["right"]);
    assert.deepEqual(api.updateSelection(["right"], ["left"], "toggle"), ["right", "left"]);
    assert.deepEqual(api.updateSelection(["right"], left, "replace"), ["left"]);
    assert.deepEqual(api.updateSelection(upper, [], "replace"), []);
  } finally { meshes.forEach(mesh => mesh.geometry.dispose()); }
});

test("a group drag keeps member geometry, preserves spacing and commits one native archive edit", () => {
  const project = fixture();
  const left = { ...api.createPrimitive("box", project, objectId),
    transform: { translationMm: [80, 100, 13], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const tilted = api.mirrorObject(api.createPrimitive("sphere", project, randomUUID()), "X");
  const right = { ...tilted, transform: { ...tilted.transform, translationMm: [140, 120, 15],
    rotation: [0, 0, Math.sin(Math.PI / 12), Math.cos(Math.PI / 12)], scale: [1, 2, 1] } };
  const unrelated = api.moveObjectBy(api.createPrimitive("cylinder", project, randomUUID()), [0, 90, 0]);
  const originals = [left, right];
  const base = { translationMm: [110, 110, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
  const moved = api.groupViewportTransform(originals, base.translationMm, { ...base, translationMm: [116, 122, 0] }, "translate");
  assert.deepEqual(moved.objects.map(object => object.transform.translationMm), [[86, 112, 13], [146, 132, 15]]);
  const pivot = [116, 122, 0];
  const resized = api.groupViewportTransform(moved.objects, pivot, { ...base, scale: [1.5, 1, 1] }, "scale");
  assert.deepEqual(resized.objects.map(object => object.transform.translationMm), [[71, 107, 19.5], [161, 137, 22.5]]);
  assert.deepEqual(resized.objects.map(object => object.transform.scale), [[1.5, 1.5, 1.5], [1.5, 3, 1.5]]);
  const rotated = api.groupViewportTransform(resized.objects, pivot,
    { ...base, rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }, "rotate");
  assert.deepEqual(rotated.objects.map(object => object.transform.translationMm.map(Math.round)), [[131, 77, 20], [101, 167, 23]]);
  assert.equal(rotated.objects[1].transform.mirroredX, true);
  assert.equal(rotated.objects[1].source, right.source);
  assert.equal(Math.round(api.transformReadout(rotated.objects[1], "rotate").values[2]), 120);
  assert.equal(api.groupViewportTransform(originals, base.translationMm, base, "scale").objects, originals);
  const nearLimits = [api.moveObjectBy(left, [19890, 0, 0]), api.moveObjectBy(right, [19850, 0, 0])];
  const bounded = api.groupViewportTransform(nearLimits, [19980, 110, 0],
    { ...base, translationMm: [20005, 110, 0] }, "translate");
  assert.deepEqual(bounded.objects.map(object => object.transform.translationMm[0]), [19980, 20000]);

  let history = api.commit(api.initialHistory(project.design), { op: "insert-many", objects: [...originals, unrelated] });
  for (const result of [moved, resized, rotated]) {
    const before = history.current.objects;
    history = api.commit(history, { op: "update-many", objects: result.objects });
    assert.deepEqual(api.undo(history).current.objects, before);
    assert.deepEqual(api.redo(api.undo(history)).current.objects, [...result.objects, unrelated]);
    assert.equal(history.current.objects[2], unrelated);
  }
  const saved = api.encodeProject({ ...project, design: history.current }, "0.5.22");
  const reopened = api.decodeProject(saved);
  assert.deepEqual(reopened.design, history.current);
  const reports = reopened.design.objects.map(object => api.checkFit(object, project.plate.sizeMm));
  assert.ok(reports.every(report => !report.outside.some(Boolean) && report.floatingMm === 0));
});

test("Design quantity expressions convert units and honor arithmetic precedence", () => {
  const examples = [
    ["25.4*2", "length", 50.8], ["(30−4)/2", "length", 13], ["1/4in", "length", 6.35],
    ["2cm + 1/4 in", "length", 26.35], ["2 × (3/4 in)", "length", 38.1], ["-(2 + 3) cm", "length", -50],
    ['2" + 0.5cm', "length", 55.8], ["-.5e1 mm", "length", -5],
    ["1 ft + 2 in", "length", 355.6], ["1m/4 + 25 CM", "length", 500],
    ["42mm ÷ 2 + 5", "length", 26], ["2mm / 1mm + 4", "length", 6],
    ["0.5 rad + 15°", "angle", 15 + 90 / Math.PI], ["1/4 rad", "angle", 45 / Math.PI],
    ["-45 deg + 15°", "angle", -30], ["(90+30)° / 2", "angle", 60],
  ];
  for (const [input, quantity, expected] of examples) {
    const actual = api.parseDesignQuantity(input, quantity);
    assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-10, input + " → " + actual);
  }
  for (const input of ["", " ", "1/0", "1/0 in", "12/0mm+10", "3 mm * 2 in", "2/(3 cm)",
    "(2 cm) mm", "45deg", "(3 + 4", "1e999", "1e308 * 2 / 2", "(1 +) mm", "Math.PI",
    "2; alert(1)", "'text'", "1 mm 5 mm", "0x100", "15 mm /", "1+".repeat(32) + "1", " ".repeat(128) + "1"]) {
    assert.equal(api.parseDesignQuantity(input, "length"), undefined, input);
  }
  assert.equal(api.parseDesignQuantity("1 mm + 2", "length"), 3);
  assert.equal(api.parseDesignQuantity("45 mm", "angle"), undefined);
});

test("expression results survive independent Design edits, pattern history, and native reopen", () => {
  const project = fixture();
  const original = api.createPrimitive("box", project, objectId);
  const parse = value => api.parseDesignQuantity(value, "length");
  const sized = api.resizeObject(api.resizeObject(original, 0, parse("1 in + 5 mm"), false), 2, parse("1/2 in"), false);
  const initialized = { ...sized, transform: { ...sized.transform, translationMm: [parse("3 in"), parse("12 cm - 5mm"), parse("1/4 in")] } };
  const moved = api.moveObjectBy(initialized, [parse("(30-4)/2"), parse("-1/4 in"), 0]);
  const inputAngle = api.parseDesignQuantity("0.5 rad + 15°", "angle") * Math.PI / 180;
  const rotated = api.viewportTransform(moved, { ...moved.transform,
    rotation: [0, 0, Math.sin(inputAngle / 2), Math.cos(inputAngle / 2)] }, "rotate");
  let history = api.commit(api.initialHistory(project.design), { op: "insert", object: original });
  history = api.commit(history, { op: "update", object: rotated });
  const copies = api.linearPattern(rotated, "X", 2, parse("2 in + 5 mm"), 2, randomUUID);
  history = api.commit(history, { op: "insert-many", objects: copies });
  assert.deepEqual(api.undo(history).current.objects, [rotated]);
  assert.deepEqual(api.redo(api.undo(history)).current.objects, [rotated, ...copies]);
  const saved = api.encodeProject({ ...project, design: history.current }, "0.5.23");
  const reopened = api.decodeProject(saved);
  assert.deepEqual(reopened.design, history.current);
  const [box, copy] = reopened.design.objects;
  assert.ok(Math.abs(box.transform.scale[0] * 34 - 30.4) < 1e-10);
  assert.deepEqual(box.transform.translationMm.map(value => Math.round(value * 100) / 100), [89.2, 108.65, 6.35]);
  assert.ok(Math.abs(copy.transform.translationMm[0] - box.transform.translationMm[0] - 55.8) < 1e-10);
  assert.ok(reopened.design.objects.every(object => {
    const report = api.checkFit(object, project.plate.sizeMm);
    return report.floatingMm === 0 && !report.outside.some(Boolean);
  }));
});

test("ruler reports 3D distance and signed axis changes, with bounded nearest-vertex snapping", () => {
  const a = { point: [10, 20, 5], kind: "grid" };
  const b = { point: [4, 28, 29], kind: "vertex" };
  const c = { point: [0, 0, 0], kind: "surface" };
  assert.deepEqual(api.rulerMeasurement(a.point, b.point), { delta: [-6, 8, 24], distance: 26 });
  assert.deepEqual(api.rulerMeasurement(b.point, a.point), { delta: [6, -8, -24], distance: 26 });
  assert.deepEqual(api.rulerMeasurement(a.point, a.point), { delta: [0, 0, 0], distance: 0 });
  assert.deepEqual(api.recordRulerPoint({}, a, true), { start: a });
  assert.deepEqual(api.recordRulerPoint({ start: a }, b, false), { start: a, end: b });
  assert.deepEqual(api.recordRulerPoint({ start: a, end: b }, c, true), { start: a, end: c });
  assert.deepEqual(api.recordRulerPoint({ start: a, end: b }, c, false), { start: c });
  const corners = [{ point: a.point, screen: { x: 12, y: 10 } }, { point: b.point, screen: { x: 14, y: 10 } }];
  assert.equal(api.closestRulerVertex({ x: 15, y: 10 }, corners, 12), b.point);
  assert.equal(api.closestRulerVertex({ x: 0, y: 10 }, corners, 12), a.point);
  assert.equal(api.closestRulerVertex({ x: 30, y: 10 }, corners, 12), undefined);
});

test("ruler overlay tracks camera changes and clears without creating geometry edits", () => {
  const project = fixture();
  const camera = new api.PerspectiveCamera(45, 1, 1, 1000);
  camera.position.set(0, 0, 100);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const a = { point: [0, 0, 0], kind: "grid" };
  const b = { point: [3, 4, 12], kind: "vertex" };
  assert.deepEqual(api.projectViewportPoint(a.point, camera, { width: 600, height: 600 }), { x: 300, y: 300 });
  assert.equal(api.projectViewportPoint([0, 0, 101], camera, { width: 600, height: 600 }), undefined);

  class Element {
    children = [];
    style = {};
    classList = { toggle() {} };
    append(...children) { this.children.push(...children); }
    setAttribute() {}
    remove() { this.removed = true; }
  }
  const originalDocument = globalThis.document;
  globalThis.document = { createElement() { return new Element(); } };
  const host = new Element();
  host.clientWidth = host.clientHeight = 600;
  const ruler = api.createRulerOverlay(host);
  const [overlay] = host.children;
  const [line, , , , label, summary] = overlay.children;
  const [headline, delta] = summary.children;
  try {
    ruler.configure({ snap: true, keepStart: true, reset: 0 }, false);
    ruler.draw(camera);
    assert.equal(headline.textContent, "Choose the first point");
    ruler.pick(a);
    ruler.draw(camera, b);
    assert.equal(headline.textContent, "Preview 13 mm");
    assert.match(delta.textContent, /ΔZ \+12 mm/);
    assert.equal(line.hidden, false);
    const formerX = label.style.left;
    camera.position.set(0, 0, 140);
    ruler.pick(b);
    ruler.draw(camera);
    assert.equal(headline.textContent, "Distance 13 mm");
    assert.notEqual(label.style.left, formerX);
    ruler.pick({ point: [20, 0, 0], kind: "grid" });
    ruler.draw(camera);
    assert.equal(headline.textContent, "Distance 20 mm");
    ruler.configure({ snap: true, keepStart: true, reset: 1 }, false);
    ruler.draw(camera);
    assert.equal(headline.textContent, "Choose the first point");
    assert.equal(line.hidden, true);
    ruler.pick(a);
    ruler.configure({ snap: true, keepStart: true, reset: 1 }, true);
    ruler.draw(camera);
    assert.equal(headline.textContent, "Choose the first point");
    assert.deepEqual(project.design, { revision: 0, objects: [] });
  } finally {
    ruler.dispose();
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
  assert.equal(overlay.removed, true);
});

test("a reusable face workplane snaps in its local axes and persists the placed objects without the tool", () => {
  const project = fixture();
  const anchor = { ...api.createPrimitive("box", project, objectId),
    transform: { translationMm: [110, 110, 13], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const front = api.makeFaceWorkplane([110, 93, 13], [0, -1, 0], [1, 0, 0], [0, 1, 0], 45);
  assert.deepEqual(front.u, [1, 0, 0]);
  assert.deepEqual(front.v.map(value => value || 0), [0, 0, 1]);
  assert.equal(front.halfSpanMm, 50);

  const side = api.makeFaceWorkplane([127, 110, 13], [1, 0, 0], [1, 0, 0], [0, 1, 0], 34);
  assert.deepEqual(side.u, [0, 1, 0]);
  assert.deepEqual(side.v, [0, 0, 1]);
  assert.equal(api.makeFaceWorkplane([0, 0, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0], 10), undefined);

  const first = api.intersectFaceWorkplane(front, [134.7, 35, 17.3], [0, 1, 0], 1);
  const second = api.intersectFaceWorkplane(front, [72.42, 30, 15.1], [0, 1, 0], 0.5);
  assert.deepEqual(first.point, [135, 93, 17]);
  assert.deepEqual(second.point, [72.5, 93, 15]);
  assert.deepEqual(api.intersectFaceWorkplane(front, [72.42, 30, 15.1], [0, 1, 0], 0).point, [72.42, 93, 15.1]);
  assert.equal(api.intersectFaceWorkplane(front, [175, 35, 17], [0, 1, 0], 1), undefined);
  assert.equal(api.intersectFaceWorkplane(front, [110, 35, 15], [1, 0, 0], 1), undefined);
  assert.equal(api.intersectFaceWorkplane(front, [110, 35, 15], [0, -1, 0], 1), undefined);
  const left = api.placeDesignObject(api.createPrimitive("box", project, randomUUID()), first);
  const right = api.placeDesignObject(api.createPrimitive("cylinder", project, randomUUID()), second);
  assert.deepEqual(left.transform.translationMm, [135, 80, 17]);
  assert.deepEqual(right.transform.translationMm, [72.5, 78, 15]);
  const fits = [left, right].map(object => api.checkFit(object, project.plate.sizeMm));
  assert.ok(fits.every(report => Math.abs(report.max[1] - 93) < 1e-7 && report.floatingMm === 0 &&
    !report.outside.some(Boolean)));

  const slope = Math.SQRT1_2;
  const inclined = api.makeFaceWorkplane([10, 20, 30], [0, slope, slope], [1, 0, 0], [0, 1, 0], 80);
  const hit = api.intersectFaceWorkplane(inclined, [11.9, 20 + 3.1 * slope + 20 * slope, 30 - 3.1 * slope + 20 * slope],
    [0, -slope, -slope], 1);
  assert.ok(Math.abs(hit.point[0] - 12) < 1e-8);
  assert.ok(Math.abs(hit.point[1] - (20 + 3 * slope)) < 1e-8);
  assert.ok(Math.abs(hit.point[2] - (30 - 3 * slope)) < 1e-8);

  let history = api.commit(api.initialHistory(project.design), { op: "insert", object: anchor });
  history = api.commit(history, { op: "insert", object: left });
  history = api.commit(history, { op: "insert", object: right });
  assert.deepEqual(api.undo(history).current.objects, [anchor, left]);
  const redone = api.redo(api.undo(history));
  assert.deepEqual(redone.current.objects, [anchor, left, right]);
  const reopened = api.decodeProject(api.encodeProject({ ...project, design: redone.current }, "0.5.25"));
  assert.deepEqual(reopened.design, JSON.parse(JSON.stringify(redone.current)));
  assert.equal(reopened.faceWorkplane, undefined);
});

test("canvas notes preserve per-plate coordinates and print geometry through edits and native archives", () => {
  const project = fixture();
  const object = api.createPrimitive("box", project, objectId);
  const base = api.commit(api.initialHistory(project.design), { op: "insert", object });
  const point = [116, 109, 26];
  const created = { id: randomUUID(), point, text: "<Keep hole clear>\nVerify 3.5 mm." };
  const added = api.commit(base, { op: "save-note", note: created });
  const moved = { ...created, point: [38.715, 67.001, 0], text: "Check this edge." };
  const changed = api.commit(added, { op: "save-note", note: moved });
  assert.deepEqual(api.undo(changed).current.notes, [created]);
  assert.deepEqual(api.redo(api.undo(changed)).current.notes, [moved]);
  const deleted = api.commit(changed, { op: "remove-note", id: moved.id });
  assert.equal(deleted.current.notes, undefined);
  assert.deepEqual(api.undo(deleted).current.notes, [moved]);
  assert.equal(api.commit(changed, { op: "save-note", note: moved }), changed);

  const secondPlate = { id: randomUUID(), title: "Second plate", sizeMm: [200, 200, 200] };
  const second = { id: randomUUID(), point: [70, 80, 0], text: "Second plate note" };
  const annotated = { ...project, design: changed.current, otherPlates: [
    { plate: secondPlate, design: { revision: 1, objects: [], notes: [second] } },
  ] };
  const file = api.encodeProject(annotated, "0.5.26");
  const archive = unzipSync(file);
  const manifest = JSON.parse(Buffer.from(archive["manifest.json"]));
  assert.equal(manifest.schemaVersion, 14);
  const reopened = api.decodeProject(file);
  assert.deepEqual(reopened.design, changed.current);
  const activeSecond = api.activatePlate(reopened, secondPlate.id);
  assert.deepEqual(activeSecond.design.notes, [second]);
  assert.deepEqual(api.activatePlate(activeSecond, project.plate.id).design.notes, [moved]);
  assert.deepEqual(api.exportStl(reopened.design.objects, {}), api.exportStl(base.current.objects, {}));
  assert.deepEqual(unzipSync(api.exportThreeMf(reopened.design.objects, {})), unzipSync(api.exportThreeMf(base.current.objects, {})));
  assert.deepEqual(api.checkFit(reopened.design.objects[0], project.plate.sizeMm), api.checkFit(object, project.plate.sizeMm));

  archive["manifest.json"] = Buffer.from(JSON.stringify({ ...manifest, schemaVersion: 13 }));
  assert.throws(() => api.decodeProject(zipSync(archive)), /invalid design data/);
  for (const notes of [[moved, moved], [{ ...moved, text: "   " }], [{ ...moved, text: "a".repeat(401) }],
    [{ ...moved, point: [30000, 0, 0] }], [{ ...moved, text: "has\u0000control" }]]) {
    assert.throws(() => api.encodeProject({ ...project, design: { ...base.current, notes } }, "0.5.26"), /invalid design data/);
  }
  const older = api.encodeProject({ ...project, design: base.current }, "0.5.25");
  assert.deepEqual(api.decodeProject(older).design, base.current);
});

test("library shapes remain watertight, dimensioned and editable through native reopen and export", () => {
  const project = fixture();
  const kinds = ["cone", "wedge", "prism", "tube"];
  const origins = [30, 80, 130, 180];
  const original = kinds.map((kind, i) => {
    const object = api.createPrimitive(kind, project, randomUUID());
    return { ...object, transform: { ...object.transform, translationMm: [origins[i], 110, 15] } };
  });
  const edits = original.map(object => {
    const control = api.shapeControl(object.source.primitive);
    const quantities = { topPercent: 35, sides: 5, borePercent: 72 };
    return control ? { ...object, source: { ...object.source, parameters: {
      ...object.source.parameters, [control.key]: quantities[control.key],
    } } } : api.mirrorObject(object, "X");
  });
  const rounded = values => values.map(value => Math.round(value * 1000) / 1000);
  for (const object of [...original, ...edits]) {
    const fit = api.checkFit(object, project.plate.sizeMm);
    assert.deepEqual(rounded(fit.size), [30, 30, 30]);
    assert.ok(fit.floatingMm === 0 && !fit.outside.some(Boolean));
    const { report } = api.topology(api.trianglePositions(object));
    for (const issue of ["boundaryEdges", "nonManifoldEdges", "windingConflicts", "duplicateFaces", "degenerateFaces"]) {
      assert.equal(report[issue], 0, object.name + " " + issue);
    }
  }

  const volume = obj => {
    const p = api.trianglePositions(obj);
    let sum = 0;
    for (let i = 0; i < p.length; i += 9) {
      const [x,y,z,a,b,c,d,e,f] = p.slice(i, i+9);
      sum += x * (b*f-c*e) + y * (c*d-a*f) + z * (a*e-b*d);
    }
    return sum / 6;
  };
  assert.ok(volume(edits[0]) > volume(original[0]));
  assert.ok(Math.abs(volume(edits[1]) - 13500) < 1e-4);
  assert.notEqual(volume(edits[2]), volume(original[2]));
  assert.ok(volume(edits[3]) > 0 && volume(edits[3]) < volume(original[3]));

  let history = api.commit(api.initialHistory(project.design), { op: "insert-many", objects: original });
  history = api.commit(history, { op: "update-many", objects: edits });
  assert.deepEqual(api.undo(history).current.objects, original);
  assert.deepEqual(api.redo(api.undo(history)).current.objects, edits);
  const archive = api.encodeProject({ ...project, design: history.current }, "0.5.27");
  const entries = unzipSync(archive);
  const manifest = JSON.parse(Buffer.from(entries["manifest.json"]));
  assert.equal(manifest.schemaVersion, 15);
  const reopened = api.decodeProject(archive);
  assert.deepEqual(reopened.design, JSON.parse(JSON.stringify(history.current)));
  assert.ok(api.exportStl(reopened.design.objects, {}).length > 1000);
  const threeMf = unzipSync(api.exportThreeMf(reopened.design.objects, {}));
  const model = new TextDecoder().decode(threeMf["3D/3dmodel.model"]);
  assert.equal((model.match(/<item /g) ?? []).length, 4);
  entries["manifest.json"] = Buffer.from(JSON.stringify({ ...manifest, schemaVersion: 14 }));
  assert.throws(() => api.decodeProject(zipSync(entries)), /invalid design data/);
  const broken = { ...edits[2], source: { ...edits[2].source, parameters: { ...edits[2].source.parameters, sides: 2.5 } } };
  assert.throws(() => api.encodeProject({ ...project, design: { ...history.current, objects: [broken] } }, "0.5.27"), /invalid design data/);
});

test("a precise design survives undo, redo, save and reopen", () => {
  const project = fixture();
  const object = api.createPrimitive("box", project, objectId);
  const before = api.commit(api.initialHistory(project.design), { op: "insert", object });
  const modified = { ...object, transform: { ...object.transform, scale: [37.125 / 34, 1, 1] } };
  const after = api.commit(before, { op: "update", object: modified });
  const undone = api.undo(after);
  assert.equal(undone.current.objects[0].transform.scale[0], 1);
  const redone = api.redo(undone);
  assert.equal(redone.current.objects[0].transform.scale[0] * 34, 37.125);
  assert.equal(api.commit(undone, { op:"remove", id: objectId }).future.length, 0);
  const input = { ...project, title: "Test design", revision: 7, design: redone.current };
  assert.deepEqual(api.decodeProject(api.encodeProject(input, "0.1.0")), input);
});

test("STL dimensions use exact world-space transforms in millimetres", () => {
  const project = fixture();
  for (const primitive of ["box", "sphere", "cylinder"]) {
    const object = api.createPrimitive(primitive, project, objectId);
    const [width, depth, height] = api.localDimensions(object);
    object.transform.scale = [1.5, 1.2, 0.5];
    object.transform.rotation = [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
    const bytes = api.exportStl([object], {});
    const parsed = api.parseStl(bytes);
    assert.ok(parsed.positions.length > 100);
    for (const [actual, expected] of parsed.dimensionsMm.map((value, i) =>
      [value, [depth * 1.2, width * 1.5, height * 0.5][i]])) {
      assert.ok(Math.abs(actual - expected) < 0.001, `${primitive}: ${actual} vs ${expected}`);
    }
  }
});

test("a portable project preserves imported STL bytes and rejects tampering", () => {
  const project = fixture();
  const source = api.createPrimitive("box", project, objectId);
  const bytes = api.exportStl([source], {});
  const { dimensionsMm } = api.parseStl(bytes);
  const importNode = { ...source, source: { kind: "mesh", assetPath, dimensionsMm } };
  project.design = api.applyEdit(project.design, { op: "insert", object: importNode });
  project.assets = [{ path: assetPath, name: "original.stl", bytes }];
  const archive = api.encodeProject(project, "0.1.0");
  const reopened = api.decodeProject(archive);
  assert.deepEqual(reopened.assets[0].bytes, bytes);
  assert.deepEqual(reopened.design.objects[0], importNode);
  const files = Object.fromEntries(api.readZip(archive));
  const tampered = new Uint8Array(files[assetPath]);
  tampered[10] ^= 5;
  assert.throws(() => api.decodeProject(zipSync({ ...files, [assetPath]: tampered })), /integrity/);
  assert.throws(() => api.readZip(zipSync({ "assets/../../outside": new Uint8Array([1]) })), /ZIP/);
  assert.throws(() => api.readZip(zipSync({ "a.stl": bytes, "A.stl": bytes })), /ZIP/);
  assert.throws(() => api.parseStl(new Uint8Array([1,2,3])), /STL/);
});

test("ASCII STL imports a mesh and malformed facets fail", () => {
  const lines = `solid sample
facet normal 1 1 1
 outer loop
  vertex 0 0 0
  vertex 1 0 0
  vertex 0 1 1
 endloop
endfacet
endsolid sample
`;
  const encode = input => new TextEncoder().encode(input);
  assert.deepEqual(api.parseStl(encode(lines)).dimensionsMm, [1, 1, 1]);
  assert.throws(() => api.parseStl(encode(lines.replace("vertex 0 0 0", "vertex invalid"))), /invalid/);
  const { positions } = api.parseStl(encode(lines));
  for (const normal of ["nan nan nan", "-nan -nan -nan", "-nan(ind) inf -inf"]) {
    assert.deepEqual(api.parseStl(encode(lines.replace(/normal[^\n]*/, `normal ${normal}`))).positions, positions);
  }
  const twice = api.parseStl(encode(lines.trim() + "\n" + lines.trim().replaceAll("sample", "second part")));
  assert.equal(twice.positions.length, positions.length * 2);
  assert.deepEqual(api.parseStl(encode(lines.replaceAll("\n", "\r\n"))).positions, positions);
  for (const broken of [lines.replace(/endsolid[^\n]*/, ""), lines + "stray text", lines + "solid cut\nfacet normal 0 0 1\n"]) {
    assert.throws(() => api.parseStl(encode(broken)), /invalid/);
  }
});

test("binary STL accepts trailing padding but rejects a wrong triangle count", () => {
  const bytes = api.exportStl([api.createPrimitive("box", fixture(), objectId)], {});
  const { positions } = api.parseStl(bytes);
  const padded = (length, value = 0) => {
    const output = new Uint8Array(bytes.length + length).fill(value);
    output.set(bytes);
    return output;
  };
  for (const input of [padded(2, 7), padded(512)]) assert.deepEqual(api.parseStl(input).positions, positions);
  assert.throws(() => api.parseStl(padded(50, 7)), /invalid/);
  assert.throws(() => api.parseStl(bytes.slice(0, -1)), /invalid/);
});

test("a failed atomic commit preserves the previous file", async () => {
  const folder = await mkdtemp(join(process.cwd(), ".qa-"));
  const destination = join(folder, "geometry.3dstudio");
  try {
    await writeFile(destination, "previous content");
    await assert.rejects(api.writeAtomic(destination, Buffer.from("next content"), async () => {
      throw new Error("concurrent change");
    }), /concurrent change/);
    assert.equal(await readFile(destination, "utf8"), "previous content");
    await api.writeAtomic(destination, Buffer.from("next content"));
    assert.equal(await readFile(destination, "utf8"), "next content");
  } finally { await rm(folder, { recursive: true, force: true }); }
});

/** An 8-bit gray PNG whose rows cycle through the given filters. */
function grayPicture(width, height, pixel, filters = [0]) {
  const rows = Buffer.alloc((width + 1) * height);
  const at = (x, y) => x < 0 || y < 0 ? 0 : pixel(x, y);
  for (let y = 0; y < height; y++) {
    const filter = rows[y * (width + 1)] = filters[y % filters.length];
    for (let x = 0; x < width; x++) {
      const left = at(x - 1, y), up = at(x, y - 1), corner = at(x - 1, y - 1);
      const nearest = [left, up, corner].map(value => Math.abs(left + up - corner - value));
      const paeth = [left, up, corner][nearest.indexOf(Math.min(...nearest))];
      rows[y * (width + 1) + 1 + x] = pixel(x, y) - [0, left, up, (left + up) >> 1, paeth][filter];
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length); check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

test("resin exposure is checked and saved with the project", () => {
  assert.deepEqual(api.factoryExposure("saturn4"), { layer: 2.5, initial: 30 });
  assert.ok(api.isResinExposure({ layer: 2.35, initial: 28 }));
  for (const wrong of [null, {}, { layer: 0.5, initial: 28 }, { layer: 2, initial: 301 }, { layer: 2.001, initial: 28 },
    { layer: "2", initial: 28 }, { layer: 2, initial: 28, extra: 1 }]) assert.equal(api.isResinExposure(wrong), false);
  const project = fixture();
  project.resinSetup = { format: "mars5", supports: true, hollow: { active: false, wallMm: 1.6, drains: [] }, exposure: { layer: 2.2, initial: 35 } };
  assert.deepEqual(api.decodeProject(api.encodeProject(project, "0.8.0")).resinSetup, project.resinSetup);
  assert.throws(() => api.encodeProject({ ...project, resinSetup: { ...project.resinSetup, exposure: { layer: 0, initial: 35 } } }, "0.8.0"),
    /invalid design data/);
});

test("resin layers unpack every PNG row filter", () => {
  const pixel = (x, y) => (x * 37 + y * 91 + (x * y) % 13) & 255;
  const rows = api.grayPixels(grayPicture(23, 15, pixel, [0, 1, 2, 3, 4]), [23, 15]);
  for (let y = 0; y < 15; y++) for (let x = 0; x < 23; x++) assert.equal(rows[y * 24 + 1 + x], pixel(x, y));
});

test("goo layers keep every pixel, and damage is noticed", () => {
  const size = [300, 200];
  // Long and short runs, grays, blank rows, and a full row that joins the next one.
  const pixel = (x, y) => y < 40 ? 0 : y < 95 ? 255 : y === 95 ? x % 5 * 60 : x > 20 && x < 24 ? 130 : x >= 290 ? 255 : 0;
  const rows = api.grayPixels(grayPicture(...size, pixel), size);
  const solid = new api.RunCollector(size[0]);
  const block = api.encodeGooLayer(rows, size, solid);
  const read = Buffer.alloc(size[0] * size[1]);
  api.decodeGooLayer(block, read.length, (position, count, level) => read.fill(level, position, position + count));
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) assert.equal(read[y * size[0] + x], pixel(x, y));
  const cured = Buffer.alloc(read.length);
  const runs = solid.finish();
  for (let at = 0; at < runs.length; at += 3) cured.fill(1, runs[at] * size[0] + runs[at + 1], runs[at] * size[0] + runs[at + 2]);
  assert.ok(read.every((value, at) => Number(value >= 128) === cured[at]));
  const damaged = Buffer.from(block);
  damaged[5] ^= 1;
  assert.throws(() => api.decodeGooLayer(damaged, read.length, () => {}), /damaged/);
  assert.throws(() => api.decodeGooLayer(block, read.length + 1, () => {}), /damaged/);
});

test("the loose spot check finds parts that start in mid-air", () => {
  const size = [40, 30];
  const layer = (...boxes) => {
    const runs = new api.RunCollector(size[0]);
    for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) {
      if (boxes.some(([left, top, right, bottom]) => x >= left && x < right && y >= top && y < bottom)) runs.add(y * size[0] + x, 1, 255);
    }
    return runs.finish();
  };
  const check = (...layers) => {
    const finder = new api.LooseSpotFinder(size, [4, 3]);
    layers.forEach(boxes => finder.add(layer(...boxes)));
    return finder.result();
  };
  const post = [2, 2, 8, 8];
  assert.equal(check([post], [post], [[2, 2, 30, 8]]).total, 0, "an arm joined to the post is held");
  const { total, first } = check([post], [post], [post, [20, 10, 30, 20]], [post, [20, 10, 30, 20]]);
  assert.equal(total, 1);
  assert.deepEqual([first[0].layer, first[0].x, first[0].y], [3, 25 / 40, 15 / 30]);
  assert.ok(Math.abs(first[0].areaMm2 - 1) < 1e-9);
  assert.equal(check([post], [post, [8, 8, 12, 12]]).total, 0, "a corner join holds");
  assert.equal(check([post], [post, [9, 9, 12, 12]]).total, 1);
  assert.equal(check([[2, 2, 4, 9]], [[2, 2, 4, 9], [2, 8, 12, 9], [10, 2, 12, 9]]).total, 0, "a U shape is one part");
  const point = check([post], [post, [20, 10, 21, 11]], [post, [19, 9, 22, 12]], [post, [18, 8, 23, 13]]);
  assert.deepEqual([point.total, point.first[0].layer], [1, 3], "a part that starts as a tiny point is still found");
});

test("an ELEGOO job is written as goo, checked and previewed", async () => {
  const root = await mkdtemp(join(process.cwd(), ".qa-"));
  try {
    const format = "mars4dlp";
    const { resolution: [width, height], bounds, process: print, material, preset, model } = api.resinProfiles[format];
    const blockAt = (left, top, right, bottom) => grayPicture(width, height, (x, y) => x >= left && x < right && y >= top && y < bottom ? 255 : 0);
    const post = blockAt(100, 200, 400, 300);
    const layers = [...Array(12).fill(post), blockAt(1000, 700, 1100, 800)];
    const config = { action: "print", jobDir: "plate", layerHeight: 0.05, expTime: 2.5, expTimeFirst: 30, printTime: 99, usedMaterial: 1.25,
      prusaSlicerVersion: "PrusaSlicer-2.9.7", printerModel: model, printerProfile: preset, printProfile: print, materialName: material };
    const settings = { printer_technology: "SLA", supports_enable: 0, hollowing_enable: 0, pad_enable: 0, initial_layer_height: 0.05,
      display_orientation: "landscape", display_mirror_x: 1, display_mirror_y: 0, display_width: bounds[0], display_height: bounds[1] };
    const text = values => Buffer.from(Object.entries(values).map(([key, value]) => `${key} = ${value}`).join("\n"));
    const save = async (name, overrides = {}) => {
      const path = join(root, name);
      await writeFile(path, zipSync({ "config.ini": text(config), "prusaslicer.ini": text({ ...settings, ...overrides }), "config.json": Buffer.from("{}"),
        ...Object.fromEntries(layers.map((png, index) => [`plate${String(index).padStart(5, "0")}.png`, png])) }, { level: 0 }));
      return path;
    };
    const target = join(root, "plate.goo");
    const result = await inspectResin(await save("plate.sl1"), root, format, { target });
    const { summary } = result;
    assert.deepEqual([summary.layers, summary.exposure, summary.initialExposure, summary.resinMl], [13, 2.5, 30, 1.25]);
    assert.deepEqual([summary.looseSpots.total, summary.looseSpots.first[0].layer], [1, 13]);

    // Read the file by its published offsets, without the writer's own helpers.
    const file = await readFile(target);
    assert.equal(createHash("sha256").update(file).digest("hex"), result.hash);
    assert.equal(file.toString("ascii", 0, 4), "V3.0");
    assert.equal(file.toString("latin1", 4, 12), "\x07\0\0\0DLP\0");
    assert.equal(file.toString("ascii", 92, 109), "ELEGOO Mars 4 DLP");
    assert.deepEqual([file.readUInt32BE(195310), file.readUInt16BE(195314), file.readUInt16BE(195316), file[195318], file[195319]], [13, 2560, 1440, 1, 0]);
    assert.ok(Math.abs(file.readFloatBE(195320) - 132.8) < 1e-4);
    assert.equal(file.readUInt32BE(195470), 195477);
    const seen = [];
    let at = 195477;
    for (let index = 0; index < 13; index++) {
      assert.ok(Math.abs(file.readFloatBE(at + 6) - (index + 1) * 0.05) < 1e-5);
      seen.push(file.readFloatBE(at + 10));
      assert.deepEqual([30, 34, 38, 42, 46, 50, 54, 58].map(offset => file.readFloatBE(at + offset)), [2, 75, 3, 230, 3, 230, 2, 75]);
      at += 72 + file.readUInt32BE(at + 66);
    }
    assert.equal(at + 11, file.length);
    assert.deepEqual(seen.slice(0, 5), [30, 30, 30, 30, 30]);
    assert.ok(seen.slice(4, 10).every((value, index, list) => !index || value < list[index - 1]));
    assert.deepEqual(seen.slice(10), [2.5, 2.5, 2.5]);

    const { value } = await new Promise((resolve, reject) => {
      const worker = new Worker(join(process.cwd(), "dist/slice-worker.cjs"), { workerData: { op: "render-resin-layer", format,
        bytes: file.subarray(195547, 195547 + file.readUInt32BE(195543)) } });
      worker.once("message", resolve);
      worker.once("error", reject);
    });
    assert.deepEqual(api.grayPixels(Buffer.from(value, "base64"), [width, height]), api.grayPixels(post, [width, height]));
    const bad = await mkdtemp(join(root, "bad-"));
    await assert.rejects(inspectResin(await save("turned.sl1", { display_mirror_x: 0 }), bad, format, { target: join(bad, "plate.goo") }), /valid resin job/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

function inspectResin(path, root, format, options = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(join(process.cwd(), "dist/slice-worker.cjs"), {
      workerData: { op: "preview-resin", format, supports: false, path, root, appVersion: "0.0.0",
        exposure: api.factoryExposure(format), ...options },
    });
    worker.once("message", ({ value, error }) => error ? reject(new Error(error)) : resolve(value));
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("The slice verification worker exited early.")));
  });
}

function comparePhotonLayer(archive, png, index, width, height) {
  const entry = archive.readUInt32LE(36) + 20 + index * 32;
  const start = archive.readUInt32LE(entry);
  const end = start + archive.readUInt32LE(entry + 4);
  const runs = [];
  for (let offset = start; offset < end;) {
    const value = archive[offset++];
    const color = Math.floor(value / 16);
    let length = value % 16;
    if (color === 0 || color === 15) length = length * 256 + archive[offset++];
    runs.push(Buffer.alloc(length, color * 17));
  }
  const pixels = Buffer.concat(runs);
  const images = [];
  for (let cursor = 8; cursor < png.length;) {
    const length = png.readUInt32BE(cursor);
    if (png.toString("ascii", cursor + 4, cursor + 8) === "IDAT") images.push(png.subarray(cursor + 8, cursor + 8 + length));
    cursor += 12 + length;
  }
  const rows = inflateSync(Buffer.concat(images));
  assert.equal(pixels.length, width * height);
  assert.equal(rows.length, (width + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width + 1);
    assert.equal(rows[row], 0);
    assert.deepEqual(rows.subarray(row + 1, row + 1 + width), pixels.subarray(y * width, (y + 1) * width));
  }
}

test("desktop IPC saves, reopens, imports and exports via the file service", async () => {
  const { createRequire } = await import("node:module");
  const { runInNewContext } = await import("node:vm");
  const { resolve } = await import("node:path");
  const native = createRequire(import.meta.url);
  const handlers = new Map();
  const choices = [];
  let opened;
  const frame = { url: "studio://app/index.html" };
  const webContents = { mainFrame: frame, on() {}, setWindowOpenHandler() {} };
  class TestWindow {
    webContents = webContents;
    isDestroyed() { return false; }
    show() {}
    on() {}
    once() {}
    loadURL(url) { opened = url; return Promise.resolve(); }
  }
  const electron = {
    app: { requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), on() {}, getAppPath: () => process.cwd(), getPath: () => directory, getVersion: () => "0.1.0" },
    BrowserWindow: TestWindow,
    ipcMain: { handle(name, handler) { handlers.set(name, handler); }, on() {} },
    session: { defaultSession: { setPermissionCheckHandler() {}, setPermissionRequestHandler() {} } },
    protocol: { registerSchemesAsPrivileged() {}, handle() {} },
    dialog: {
      async showOpenDialog() { return { canceled: false, filePaths: [choices.shift()] }; },
      async showSaveDialog() { return { canceled: false, filePath: choices.shift() }; },
    },
  };
  const directory = await mkdtemp(join(process.cwd(), ".qa-"));
  try {
    const source = await readFile("dist/main.cjs", "utf8");
    runInNewContext(source, {
      require: name => name === "electron" ? electron : native(name),
      process, Buffer, Uint8Array, DataView, URL, Response, Headers, TextDecoder, TextEncoder, console,
      AbortController, AbortSignal, fetch, FormData, Blob, setTimeout, clearTimeout,
      __dirname: resolve("dist"),
    });
    for (let attempt = 0; !opened && attempt < 100; attempt++) {
      await new Promise(resolveTick => setTimeout(resolveTick, 10));
    }
    assert.equal(opened, frame.url);
    const trusted = { sender: webContents, senderFrame: frame };
    const dispatch = (name, ...args) => handlers.get(`studio:${name}`)(trusted, ...args);
    const project = fixture();
    const model = api.createPrimitive("box", project, objectId);
    project.design = api.applyEdit(project.design, { op: "insert", object: model });
    const modelPath = join(directory, "sample.stl");
    const projectPath = join(directory, "sample.3dstudio");
    const original = api.exportStl([model], {});
    choices.push(modelPath);
    assert.equal(await dispatch("export-model", "stl", original, "sample"), "sample.stl");
    choices.push(modelPath);
    const imported = await dispatch("import-model");
    assert.equal(imported.format, "stl");
    assert.deepEqual(new Uint8Array(imported.asset.bytes), original);
    const threeMf = join(directory, "sample.3mf");
    const exported = api.exportThreeMf([model], {});
    choices.push(threeMf);
    assert.equal(await dispatch("export-model", "3mf", exported, "sample"), "sample.3mf");
    assert.deepEqual(new Uint8Array(await readFile(threeMf)), exported);
    choices.push(threeMf);
    const interchange = await dispatch("import-model");
    assert.equal(interchange.format, "3mf");
    assert.equal(interchange.parts.length, 1);
    assert.deepEqual(Array.from(interchange.parts[0].center), model.transform.translationMm);
    assert.deepEqual(Array.from(interchange.parts[0].mesh.dimensionsMm), api.localDimensions(model));
    await assert.rejects(dispatch("export-model", "exe", exported, "sample"), /format/);
    const bundlePath = join(directory, "sample.3dpart");
    const fileBundle = { title: "Sample reusable box", plate: project.plate, objects: [model], bundles: [], assets: [] };
    choices.push(bundlePath);
    assert.equal(await dispatch("export-part-bundle", fileBundle), "sample.3dpart");
    choices.push(bundlePath);
    const importedBundle = await dispatch("import-part-bundle");
    assert.equal(importedBundle.name, "sample.3dpart");
    assert.deepEqual(importedBundle.bundle, fileBundle);
    choices.push(bundlePath);
    await assert.rejects(dispatch("open-project"), /3dstudio project file/);
    console.log("Desktop IPC exported and imported an editable part bundle through the file service.");
    const sheetPath = join(directory, "sample-drawing.pdf");
    const sheet = api.exportDrawingSheet({ paper: "a4", denominator: 1, title: "Sample drawing" }, [model], {});
    choices.push(sheetPath);
    assert.equal(await dispatch("export-model", "pdf", sheet, "Sample drawing"), "sample-drawing.pdf");
    assert.deepEqual(new Uint8Array(await readFile(sheetPath)), sheet);
    await assert.rejects(dispatch("export-model", "pdf", original, "Wrong bytes"), /valid Drawing Sheet PDF/);
    console.log("Desktop IPC saved the generated vector drawing PDF through the file service.");


    choices.push(projectPath);
    const saved = await dispatch("save-project", project);
    assert.equal(saved.revision, 1);
    choices.push(projectPath);
    const reopened = await dispatch("open-project");
    assert.deepEqual(reopened.project.design, project.design);
    const second = await dispatch("save-project", { ...reopened.project, title: "Renamed" }, reopened.token);
    assert.equal(second.revision, 2);
    assert.equal(api.decodeProject(await readFile(projectPath)).title, "Renamed");
    await writeFile(projectPath, "external modification");
    await assert.rejects(dispatch("save-project", { ...project, revision: 2 }, second.token), /changed outside/);
    assert.equal(await readFile(projectPath, "utf8"), "external modification");
    const bracket = { ...model, name: "Sketch bracket", transform: { ...model.transform, translationMm: [112, 110, 3.5] },
      source: { kind: "extrusion", sketch: {
        outline: { kind: "bracket", width: 64, length: 40, legX: 20, legY: 18 }, depth: 7,
        cutouts: [{ kind: "circle", center: [10, 30], diameter: 6 },
          { kind: "rectangle", center: [46, 9], width: 8, length: 5 }],
      } } };
    const bracketProject = { ...project, design: api.applyEdit(project.design, { op: "update", object: bracket }) };
    const bracketPath = join(directory, "sketched-bracket.3dstudio");
    choices.push(bracketPath);
    await dispatch("save-project", bracketProject);
    choices.push(bracketPath);
    const bracketReopened = (await dispatch("open-project")).project;
    assert.deepEqual(bracketReopened.design.objects[0], bracket);
    const bracketFiles = { stl: api.exportStl(bracketReopened.design.objects, {}),
      "3mf": api.exportThreeMf(bracketReopened.design.objects, {}) };
    for (const [format, bytes] of Object.entries(bracketFiles)) {
      const output = join(directory, `sketched-bracket.${format}`);
      choices.push(output);
      assert.equal(await dispatch("export-model", format, bytes, "sketched-bracket"), `sketched-bracket.${format}`);
      assert.deepEqual(new Uint8Array(await readFile(output)), bytes);
    }
    console.log("Desktop IPC saved and reopened the edited bracket with both cutouts and exported both geometry formats.");
    const custom = { ...api.defaultCustomPrinter, name: "Workshop printer", shape: "circle", origin: "center" };
    const profilePath = join(directory, "workshop.studio-printer.json");
    choices.push(profilePath);
    assert.equal(await dispatch("export-printer-profile", custom), "workshop.studio-printer.json");
    choices.push(profilePath);
    assert.deepEqual({ ...await dispatch("import-printer-profile") }, custom);
    await writeFile(profilePath, JSON.stringify({ ...custom, machine_start_gcode: "G28" }));
    choices.push(profilePath);
    await assert.rejects(dispatch("import-printer-profile"), /version 1 3D Studio FFF profile/);
    console.log("Desktop IPC exported and reimported a portable custom profile and rejected an executable field.");
    if (process.env.STUDIO_BAMBU_TEST) {
      choices.push(process.env.STUDIO_BAMBU_TEST);
      assert.equal((await dispatch("choose-print-engine", "p3c")).ready, true);
      assert.match((await dispatch("print-engine", "h3c")).message, /Bambu Studio 2.9.2 ready/);
      const job = await dispatch("slice-plate", { id: projectId, parts: [original],
        settings: { ...api.defaultPrintSettings, printer: "p3c", supports: "off" } });
      assert.equal(job.version, "02.09.02.62");
      assert.equal(job.connectedPackage, false);
      assert.equal(job.partial, false);
      const layer = await dispatch("preview-layer", job.id, 0);
      assert.ok(layer.segments.length > 0);
      const gcodePath = join(directory, "p3c.gcode");
      choices.push(gcodePath);
      assert.equal(await dispatch("export-gcode", job.id, "p3c"), "p3c.gcode");
      assert.match(await readFile(gcodePath, "utf8"), /^; BambuStudio 02\.09\.02\.62$/m);
      console.log("Desktop IPC selected the P3C/H3C engine and sliced, previewed and exported a real P3C job.");
    }
    if (process.env.STUDIO_PRUSA_TEST) {
      assert.match((await dispatch("print-engine", "mk4smmu3")).message, /PrusaSlicer 2.9.7 ready/);
      choices.push(process.env.STUDIO_PRUSA_TEST);
      assert.equal((await dispatch("choose-print-engine", "xl2")).ready, true);
      const second = { ...model, transform: { ...model.transform, translationMm: [150, 105, 13] } };
      for (const [printer, slots] of [["mk4smmu3", [0, 4]], ["xl2", [0, 1]]]) {
        const settings = { ...api.defaultPrintSettings, printer, supports: "off",
          ...(printer === "xl2" ? { secondPrintTool: "petg" } : {}) };
        const job = await dispatch("slice-plate", { id: projectId, settings,
          parts: [original, api.exportStl([second], {})], prusaTools: slots });
        assert.equal(job.partial, false, JSON.stringify(job.findings.filter(finding => finding.effect === "partial-toolpath").slice(0, 5)));
        assert.equal(job.connectedPackage, false);
        const layer = await dispatch("preview-layer", job.id, 0);
        assert.deepEqual([...new Set(layer.tools)].filter(tool => slots.includes(tool)).sort(), slots);
        const path = join(directory, `${printer}.gcode`);
        choices.push(path);
        assert.equal(await dispatch("export-gcode", job.id, printer), `${printer}.gcode`);
        assert.ok(/^; generated by PrusaSlicer 2\.9\.7 /m.test(await readFile(path, "utf8")));
        console.log(`Desktop IPC sliced, previewed and exported ${printer} through PrusaSlicer.`);
      }
    }
    if (process.env.STUDIO_PRUSA_TEST) {
      await assert.rejects(dispatch("resin-engine", "mono2"), /supported resin printer/);
      const coupon = { ...model, source: { ...model.source, parameters: { widthMm: 16, depthMm: 12, heightMm: 8 } },
        transform: { ...model.transform, translationMm: [41, 33, 4] } };
      const parts = [api.exportStl([coupon], {})];
      choices.push(process.env.STUDIO_PRUSA_TEST);
      assert.equal((await dispatch("choose-resin-engine", "pwmo")).ready, true);
      const abandonedId = randomUUID();
      const cancelled = dispatch("slice-resin", { id: abandonedId, parts, supports: false, format: "pwmo" });
      await assert.rejects(dispatch("slice-resin", { id: randomUUID(), parts, supports: false, format: "pwmo" }), /current resin slice/);
      await dispatch("cancel-resin", abandonedId);
      assert.equal((await cancelled).cancelled, true);
      await assert.rejects(dispatch("export-resin", abandonedId, "cancelled"), /current resin preview/);

      const profiles = [
        { format: "sl1s", printer: "Original Prusa SL1S SPEED", width: 1620, exposure: [2, 25] },
        { format: "sl1", printer: "Original Prusa SL1", width: 1440, exposure: [6, 35] },
        { format: "pwmo", printer: "Anycubic Photon Mono", width: 1620, exposure: [2.5, 40] },
        { format: "pwms", printer: "Anycubic Photon Mono SE", width: 1620, exposure: [2.5, 40] },
        { format: "pwmx", printer: "Anycubic Photon Mono X", width: 3840, height: 2400, exposure: [2.5, 40] },
        { format: "mars4dlp", printer: "ELEGOO Mars 4 DLP", width: 2560, height: 1440, exposure: [2.5, 30] },
      ];
      for (const { format, printer, width, height = 2560, exposure } of profiles) {
        const { extension, writer } = api.resinProfiles[format];
        assert.match((await dispatch("resin-engine", format)).message, /PrusaSlicer 2.9.7 ready/);
        await assert.rejects(dispatch("slice-resin", { id: randomUUID(), parts: [original], supports: false, format }), /outside.*build space/);
        const drains = [-3, 3].map(offset => ({ part: 0, point: [33, 33 + offset, 4],
          inward: [1, 0, 0], diameterMm: 2, depthMm: 4 }));
        if (format === "sl1s") {
          await assert.rejects(dispatch("slice-resin", { id: randomUUID(), parts, supports: false, format,
            hollowing: { wallMm: 1.6, drains: [{ ...drains[0], depthMm: 1 }] } }), /extends? past/);
          await assert.rejects(dispatch("slice-resin", { id: randomUUID(), parts, supports: false, format,
            hollowing: { wallMm: 1.6, drains: [{ ...drains[0], point: [35, 30, 4] }] } }), /off the surface/);
        }
        const resinSetup = { format, supports: false, hollow: { active: true, wallMm: 1.6, drains:
          [-3, 3].map(y => ({ id: randomUUID(), objectId, sourceKey: api.resinSourceKey(coupon.source),
            point: [-8, y, 0], outward: [-1, 0, 0], diameterMm: 2, depthMm: 4 })) } };
        const resinProject = { ...fixture(), design: { revision: 1, objects: [coupon] }, resinSetup };
        const resinProjectPath = join(directory, `resin-${format}.3dstudio`);
        choices.push(resinProjectPath);
        await dispatch("save-project", resinProject);
        choices.push(resinProjectPath);
        const reopenedResin = (await dispatch("open-project")).project;
        assert.equal(JSON.stringify(reopenedResin.resinSetup), JSON.stringify(resinSetup));
        const reopenedParts = [api.exportStl(reopenedResin.design.objects, {})];
        const reopenedDrains = api.resolveResinDrains(reopenedResin.resinSetup.hollow, reopenedResin.design.objects);
        assert.deepEqual(reopenedDrains.map(hole => ({ ...hole, inward: hole.inward.map(n => n || 0) })), drains);
        let solidResin;
        let hollowResin;
        for (const [variant, supports, hollowing] of [
          ["solid", false, undefined], ["supported", true, undefined],
          ["hollow", false, { wallMm: 1.6, drains: [] }], ["drained", false, { wallMm: 1.6, drains }],
        ]) {
          const job = await dispatch("slice-resin", { id: randomUUID(), parts: variant === "drained" ? reopenedParts : parts,
            supports: variant === "drained" ? reopenedResin.resinSetup.supports : supports,
            format: variant === "drained" ? reopenedResin.resinSetup.format : format,
            hollowing: variant === "drained" ? { wallMm: reopenedResin.resinSetup.hollow.wallMm, drains: reopenedDrains } : hollowing });
          assert.equal(job.format, format);
          assert.equal(job.layerMm, 0.05);
          assert.deepEqual([job.exposure, job.initialExposure], exposure);
          assert.ok(job.resinMl > 0 && job.seconds > 0);
          assert.ok(supports ? job.layers > 160 : job.layers === 160);
          await assert.rejects(dispatch("resin-layer", job.id, job.layers), /valid resin layer/);
          const indices = [0, Math.floor(job.layers / 2), job.layers - 1];
          if (variant === "solid") solidResin = job.resinMl;
          if (variant === "hollow") {
            hollowResin = job.resinMl;
            assert.ok(hollowResin < solidResin * 0.85, `${format} did not hollow the coupon`);
          }
          if (variant === "drained") assert.ok(job.resinMl < hollowResin, `${format} did not cut the drains`);
          const name = `${variant}-${format}.${extension}`;
          const path = join(directory, name);
          choices.push(join(directory, "surprise.gcode"), path, join(directory, `copy-${format}.${extension}`));
          await assert.rejects(dispatch("export-resin", job.id, "wrong"), new RegExp(`[.]${extension} extension`));
          assert.equal(await dispatch("export-resin", job.id, "coupon"), name);
          assert.equal(await dispatch("export-resin", job.id, "coupon"), `copy-${format}.${extension}`);
          const bytes = await readFile(path);
          assert.deepEqual(bytes, await readFile(join(directory, `copy-${format}.${extension}`)));
          const archive = writer === "sl1" ? unzipSync(bytes) : null;
          if (archive) {
            assert.equal(Object.keys(archive).filter(name => name.endsWith(".png")).length, job.layers);
            const config = Buffer.from(archive["config.ini"]).toString();
            assert.ok(config.split("\n").includes(`printerProfile = ${printer}`));
            const cfg = Buffer.from(archive["prusaslicer.ini"]).toString();
            assert.match(cfg, new RegExp(`^supports_enable = ${Number(supports)}$`, "m"));
            assert.match(cfg, new RegExp(`^pad_enable = ${Number(supports)}$`, "m"));
          } else if (writer === "goo") {
            assert.equal(bytes.toString("ascii", 0, 4), "V3.0");
            assert.equal(bytes.readUInt32BE(195_310), job.layers);
          } else {
            assert.equal(bytes.toString("ascii", 0, 8), "ANYCUBIC");
            assert.equal(bytes.readUInt32LE(bytes.readUInt32LE(36) + 16), job.layers);
          }
          for (const index of indices) {
            const mask = Buffer.from(await dispatch("resin-layer", job.id, index), "base64");
            assert.deepEqual([mask.readUInt32BE(16), mask.readUInt32BE(20)], [width, height]);
            if (archive) assert.deepEqual(mask, Buffer.from(archive[`plate${String(index).padStart(5, "0")}.png`]));
            else if (writer === "photon") comparePhotonLayer(bytes, mask, index, width, height);
          }
          if (process.env.STUDIO_RESIN_EVIDENCE && !supports) {
            const destination = process.env.STUDIO_RESIN_EVIDENCE;
            if (variant === "drained") await writeFile(join(destination, `resin-${format}.3dstudio`), await readFile(resinProjectPath));
            await writeFile(join(destination, name), bytes);
            const sample = Buffer.from(await dispatch("resin-layer", job.id, 80), "base64");
            await writeFile(join(destination, `${variant}-${format}-layer-81.png`), sample);
          }
          if (format === "pwmo" && variant === "solid") {
            const damaged = Buffer.from(bytes);
            damaged[bytes.readUInt32LE(44)] = 0;
            damaged[bytes.readUInt32LE(44) + 1] = 0;
            const malformed = join(directory, "bad.pwmo");
            await writeFile(malformed, damaged);
            await assert.rejects(inspectResin(malformed, directory, format), /valid Photon Mono/);
            await writeFile(malformed, bytes.subarray(0, -1));
            const scratch = await mkdtemp(join(directory, "truncated-"));
            await assert.rejects(inspectResin(malformed, scratch, format), /valid Photon Mono/);
          }
          assert.throws(() => handlers.get("studio:resin-layer")({
            sender: webContents, senderFrame: { url: frame.url },
          }, job.id, 0), /verified/);
          await dispatch("discard-resin", job.id);
          await assert.rejects(dispatch("resin-layer", job.id, 0), /current resin preview/);
          await assert.rejects(dispatch("export-resin", job.id, "stale"), /current resin preview/);
          console.log(JSON.stringify({ resin: printer, format, variant, supports, reopened: variant === "drained", layers: job.layers, resinMl: job.resinMl,
            seconds: job.seconds, exposure, matchingMasks: indices, sha256: createHash("sha256").update(bytes).digest("hex") }));
        }
      }
    }
    assert.equal(await dispatch("network-status"), null);
    await assert.rejects(dispatch("network-start", projectId), /Connect a printer/);
    assert.throws(() => handlers.get("studio:network-status")({ sender: webContents, senderFrame: { url: frame.url } }), /verified/);
    await assert.rejects(handlers.get("studio:open-project")({
      sender: webContents, senderFrame: { url: frame.url },
    }), /verified/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("point-and-describe picks a nested hole and previews exact local edits without mutating stock", () => {
  const project = fixture();
  const stock = api.createPrimitive("box", project, objectId);
  const hole = {
    ...stock, id: randomUUID(), name: "Through cut", role: "hole",
    source: { kind: "extrusion", sketch: { outline: { kind: "circle", diameter: 8 }, cutouts: [], depth: 5, centered: true } },
    transform: { translationMm: [95, 110, 2.5], scale: [1, 1, 1], rotation: [1, 0, 0, 0] },
  };
  const second = { ...hole, id: randomUUID(), transform: { ...hole.transform, translationMm: [125, 110, 2.5] } };
  const center = [110, 110, 2.5];
  const transform = { ...stock.transform, translationMm: center };
  const nested = { ...stock, id: randomUUID(), transform, group: { centerMm: center, members: [stock, hole] } };
  const root = { ...stock, id: randomUUID(), transform, group: { centerMm: center, members: [nested, second] } };

  assert.deepEqual(api.pickDescribedHole(root, [99, 110, 5]).map(object => object.id), [root.id, nested.id, hole.id]);
  assert.equal(api.pickDescribedHole(root, [121, 110, 5]).at(-1).id, second.id);
  assert.equal(api.pickDescribedHole(root, [110, 110, 5]), undefined);
  assert.equal(api.pickDescribedHole({ ...root, locked: true }, [99, 110, 5]), undefined);

  const draft = api.describeEdit(hole, center, api.describeExample);
  assert.deepEqual(draft.diameter, { before: 8, after: 5 });
  assert.deepEqual(draft.movement, { before: [95, 110, 2.5], after: [98, 110, 2.5] });
  assert.equal(draft.object.source.sketch.depth, 5);
  assert.equal(draft.object.role, "hole");
  assert.equal(hole.source.sketch.outline.diameter, 8);
  assert.deepEqual(api.describeEdit(second, center, "Move 3 mm toward the centre").movement.after, [122, 110, 2.5]);
  assert.deepEqual(api.describeEdit(hole, center, "Move .3 cm along -X and set diameter to 5 mm").movement.after, [92, 110, 2.5]);
  assert.throws(() => api.describeEdit(hole, center, "Move 2 mm along Z"), /sketch plane/);
  assert.throws(() => api.describeEdit(hole, center, "Move 30 mm toward the center"), /past the group center/);
  assert.throws(() => api.describeEdit(hole, center, "Move it a little"), /Include mm/);
  assert.throws(() => api.describeEdit(hole, center, "Make this 5 mm in diameter and delete the rest"), /Include mm/);
});
