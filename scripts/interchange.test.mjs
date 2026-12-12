import { MeshStandardMaterial } from "three";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Worker } from "node:worker_threads";
import { build } from "esbuild";
import { strToU8, unzipSync, zipSync } from "fflate";

const { outputFiles } = await build({
  stdin: { contents: [
    "./src/create/design.ts", "./src/create/history.ts", "./src/geometry/mesh.ts", "./src/create/dabble-recipe-catalog.ts",
    "./src/library/project.ts", "./src/ui/viewport-image.ts", "./src/ui/viewport-appearance.ts", "./src/interchange/drawing-sheet.ts", "./src/interchange/drawing-projection.ts", "./src/create/part-bundle.ts", "./src/create/groups.ts", "./src/create/parts.ts", "./src/interchange/obj-export.ts", "./src/interchange/step-export.ts", "./src/interchange/raster-trace.ts", "./src/interchange/raster.ts", "./src/ui/raster-io.ts", "./src/create/sketch.ts", "./src/interchange/ply-export.ts", "./src/interchange/gltf-export.ts", "./src/geometry/topology.ts", "./src/interchange/three-mf.ts", "./src/desktop/slicer.ts",
    "./src/desktop/filament-library.ts", "./src/print/setup.ts",
  ].map(file => 'export * from ' + JSON.stringify(file)).join("\n") + '\nexport { Box3, Vector3, PerspectiveCamera } from "three";', resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "esm",
});
const api = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const core = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
const production = "http://schemas.microsoft.com/3dmanufacturing/production/2015/06";
const relType = "http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel";
const modelFile = "3D/custom.model";
const linkedModel = "3D/Objects/one.model";
const relationships = links => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  links.map((target, i) => '<Relationship Id="r' + i + '" Type="' + relType + '" Target="' + target + '"/>').join("") + '</Relationships>';
const content = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
const mesh = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/>' +
  '<vertex x="0" y="0.5" z="0"/><vertex x="0" y="0" z="0.25"/></vertices><triangles>' +
  '<triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/>' +
  '<triangle v1="1" v2="2" v3="3"/><triangle v1="2" v2="0" v3="3"/></triangles></mesh>';
const object = '<object id="1" name="First &amp; Model">' + mesh + '</object>';
const placed = '<item objectid="1" transform="1 0 0 0 1 0 0 0 1 2 3 0"/>' +
  '<item objectid="2" transform="0 1 0 -1 0 0 0 0 1 5 2 0"/>';
const assembly = '<object id="2" name="Mirrored assembly"><components>' +
  '<component objectid="1" transform="-1 0 0 0 1 0 0 0 1 1 0 0"/></components></object>';
function xml(resources, items, attributes = 'unit="inch"') {
  return '<model xmlns="' + core + '" ' + attributes + '><resources>' + resources + '</resources>' +
    (items === undefined ? "" : '<build>' + items + '</build>') + '</model>';
}
function fixture(model = xml(object + assembly, placed), additional = {}, rootRels = relationships(["/" + modelFile])) {
  return zipSync(Object.fromEntries(Object.entries({
    "[Content_Types].xml": content, "_rels/.rels": rootRels, [modelFile]: model, ...additional,
  }).map(([key, value]) => [key, strToU8(value)])));
}
function archiveJob(kind, input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../dist/archive-worker.cjs", import.meta.url), { workerData: { kind, ...input } });
    worker.once("message", ({ error, value }) => error ? reject(new Error(error)) : resolve(value));
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("Archive worker exited without returning a result.")));
  });
}
const importMf = bytes => archiveJob("import-three-mf", { bytes });
const close = (values, expected, epsilon = 1e-5) => values.forEach((value, index) =>
  assert.ok(Math.abs(value - expected[index]) < epsilon, value + " != " + expected[index]));
function asProject(parts) {
  const project = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
  const nodes = parts.map(({ name, asset, mesh, center }) => ({
    id: randomUUID(), name, plateId: project.plate.id,
    source: { kind: "mesh", assetPath: asset.path, dimensionsMm: mesh.dimensionsMm },
    transform: { translationMm: center, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  }));
  const history = api.commit(api.initialHistory(project.design), { op: "insert-many", objects: nodes });
  return {
    history, nodes,
    project: { ...project, design: history.current, assets: parts.map(part => part.asset) },
    meshes: Object.fromEntries(parts.map(part => [part.asset.path, part.mesh])),
  };
}
function bounds({ center, mesh }) {
  return [
    ...center.map((value, axis) => value - mesh.dimensionsMm[axis] / 2),
    ...center.map((value, axis) => value + mesh.dimensionsMm[axis] / 2),
  ];
}
function volume({ mesh: { positions } }) {
  let volume = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const [a, b, c, d, e, f, g, h, j] = positions.subarray(i, i + 9);
    volume += a * (e * j - f * h) + b * (f * g - d * j) + c * (d * h - e * g);
  }
  return volume / 6;
}

test("OBJ triangulates named polygons and preserves solid geometry and placement across reimport and native saves", async () => {
  const coordinates = [[35, 39], [55, 39], [55, 51], [35, 51]];
  const bracket = [[90, 75], [106, 75], [106, 83], [98, 83], [98, 95], [90, 95]];
  const prism = (name, corners, height, negative = false) => {
    const n = corners.length;
    const vertices = [0, height].flatMap(z => corners.map(([x, y]) => `v ${x} ${y} ${z}`));
    const bottom = Array.from({ length: n }, (_, i) => i);
    const top = bottom.map(i => i + n);
    const sides = bottom.map(i => [i, (i + 1) % n, (i + 1) % n + n, i + n]);
    const faces = [[...bottom].reverse(), top, ...sides].map(face =>
      "f " + face.map(i => negative ? `${i - 2 * n}//1` : String(i + 1)).join(" "));
    return [`o ${name}`, ...vertices, ...faces].join("\n");
  };
  const source = ["# Design Studio OBJ acceptance fixture", "vn 0 0 1",
    prism("Fixture box", coordinates, 6), prism("Fixture bracket", bracket, 8, true), ""].join("\n");
  const bytes = strToU8(source);
  const importObj = buffer => archiveJob("import-obj", { bytes: buffer, name: "fixture.obj" });
  const { parts, warnings } = await importObj(bytes);
  const reference = [
    { name: "Fixture box", dimensions: [20, 12, 6], center: [45, 45, 3], volume: 1440, triangles: 12 },
    { name: "Fixture bracket", dimensions: [16, 20, 8], center: [98, 85, 4], volume: 1792, triangles: 20 },
  ];
  assert.deepEqual(warnings, []);
  const checkParts = parts => {
    assert.deepEqual(parts.map(part => part.name), reference.map(item => item.name));
    parts.forEach((part, i) => {
      close(part.mesh.dimensionsMm, reference[i].dimensions);
      close(part.center, reference[i].center);
      assert.ok(Math.abs(volume(part) - reference[i].volume) < 1e-6);
      const report = api.topology(part.mesh.positions).report;
      assert.equal(report.triangles, reference[i].triangles);
      assert.equal(report.shells, 1);
      assert.equal(report.boundaryEdges + report.nonManifoldEdges + report.windingConflicts +
        report.degenerateFaces + report.duplicateFaces, 0);
    });
  };
  checkParts(parts);
  const { project, history, nodes, meshes } = asProject(parts);
  assert.equal(api.undo(history).current.objects.length, 0);
  const exported = api.exportObj(nodes, meshes);
  const reimported = (await importObj(exported)).parts;
  checkParts(reimported);
  for (let i = 0; i < parts.length; i++) {
    assert.deepEqual(reimported[i].mesh.positions, parts[i].mesh.positions);
    assert.deepEqual(reimported[i].asset.bytes, parts[i].asset.bytes);
  }
  const saved = await archiveJob("save", { project, appVersion: "0.5.61" });
  const reopened = await archiveJob("open", { bytes: saved.bytes });
  assert.deepEqual(reopened.project.design.objects, nodes);
  assert.deepEqual(reopened.project.assets.map(({ path, bytes }) => ({ path, bytes })),
    project.assets.map(({ path, bytes }) => ({ path, bytes })));
  const transformed = { ...nodes[0], transform: {
    translationMm: [-27, 56, 18], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
    scale: [1.5, 0.75, 2], mirroredX: true,
  } };
  const [transformedPart] = (await importObj(api.exportObj([transformed, { ...nodes[1], role: "hole" }], meshes))).parts;
  close(transformedPart.center, [-27, 56, 18]);
  close(transformedPart.mesh.dimensionsMm, [9, 30, 12]);
  assert.ok(Math.abs(volume(transformedPart) - 3240) < 1e-6);
  const withMaterials = await importObj(strToU8("mtllib unavailable.mtl\n" + source));
  assert.match(withMaterials.warnings.join(" "), /materials.*omitted/);
  await assert.rejects(importObj(strToU8(source + "f 9999 2 3\n")), /invalid vertex/);
  const output = process.env.STUDIO_OBJ_EVIDENCE;
  if (output) await Promise.all([
    writeFile(join(output, "input.obj"), bytes),
    writeFile(join(output, "core-round-trip.obj"), exported),
    writeFile(join(output, "expected-geometry.json"), JSON.stringify(reference, null, 2) + "\n"),
  ]);
});

test("3D preview frames the whole model without changing the camera and encodes straight PNG alpha or opaque JPG pixels", async () => {
  const sourceCamera = new api.PerspectiveCamera(38, 16 / 9);
  sourceCamera.up.set(0, 0, 1);
  const min = new api.Vector3(-40, 30, 12);
  const max = new api.Vector3(90, 210, 156);
  const bounds = new api.Box3(min, max);
  const center = bounds.getCenter(new api.Vector3());
  for (const offset of [[1, -2, 1], [0, -1, 0.02], [0, -0.0001, 1]]) {
    sourceCamera.position.copy(center).addScaledVector(new api.Vector3(...offset), 200);
    sourceCamera.lookAt(center);
    const position = sourceCamera.position.toArray();
    const preview = api.framePreview(bounds, sourceCamera);
    assert.equal(preview.aspect, 4 / 3);
    assert.ok(preview.quaternion.angleTo(sourceCamera.quaternion) < 1e-6);
    assert.deepEqual(sourceCamera.position.toArray(), position);
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      const point = new api.Vector3(x, y, z).project(preview);
      assert.ok(Math.abs(point.x) <= 0.850001 && Math.abs(point.y) <= 0.850001);
      assert.ok(Math.abs(point.z) < 1);
    }
  }
  const raw = Uint8Array.from([0, 0, 0, 0, 0, 0, 128, 128, 255, 0, 0, 255, 0, 64, 0, 255]);
  const png = api.previewPixels(raw, 2, 2, "png");
  assert.deepEqual([...png], [255, 0, 0, 255, 0, 137, 0, 255, 0, 0, 0, 0, 0, 0, 255, 128]);
  const jpg = api.previewPixels(raw, 2, 2, "jpg");
  assert.deepEqual([...jpg.subarray(8, 12)], [240, 240, 240, 255]);
  assert.ok(jpg[14] > jpg[12] && jpg[15] === 255);
  assert.throws(() => api.previewPixels(new Uint8Array(16), 2, 2, "png"), /empty/);
  const output = process.env.STUDIO_PREVIEW_EVIDENCE;
  if (output) {
    const project = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
    const shape = (primitive, name, center, size, color) => {
      const object = api.createPrimitive(primitive, project, randomUUID());
      return { ...object, name, color, source: { ...object.source,
        parameters: { ...object.source.parameters, widthMm: size[0], depthMm: size[1], heightMm: size[2] } },
        transform: { ...object.transform, translationMm: center } };
    };
    const plate = { ...shape("box", "Perforated display plate", [106, 107, 6], [66, 44, 12], "#ca582e"),
      source: { kind: "extrusion", sketch: { outline: { kind: "rectangle", width: 66, length: 44 },
        cutouts: [{ kind: "circle", center: [24, 15], diameter: 17 }], depth: 12 } } };
    const crown = { ...shape("sphere", "Blue dome", [124, 112, 22], [22, 22, 22], "#2768bf"), opacityPercent: 78 };
    const ballast = shape("box", "Opaque blue marker", [85, 121, 18], [16, 16, 12], "#285cab");
    const hidden = { ...shape("box", "Hidden green marker", [173, 85, 20], [28, 28, 40], "#00ff00"), hidden: true };
    const hole = { ...shape("box", "Loose subtractor", [53, 115, 16], [15, 18, 32], "#00ff00"), role: "hole" };
    project.title = "Preview fixture";
    project.design = { revision: 1, objects: [plate, crown, ballast, hidden, hole],
      notes: [{ id: randomUUID(), text: "Viewport-only note", point: [92, 95, 35] }] };
    await writeFile(join(output, "preview-fixture.3dstudio"), api.encodeProject(project, "0.5.67"));
  }
});

test("drawing sheets preserve third-angle outlines, visible cutouts, overall dimensions and physical scale", async () => {
  const project = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
  const plate = { ...api.createPrimitive("box", project, randomUUID()), name: "Index plate",
    source: { kind: "extrusion", sketch: {
      outline: { kind: "rectangle", width: 60, length: 40 },
      cutouts: [{ kind: "rectangle", center: [17, 22], width: 14, length: 10 },
        { kind: "circle", center: [45, 16], diameter: 10 }],
      depth: 12,
    } },
    transform: { translationMm: [83, 102, 6], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const geometry = api.drawingGeometry([plate], {});
  assert.deepEqual(geometry.size, [60, 40, 12]);
  const views = Object.fromEntries(["top", "front", "right"].map(view => [view, api.projectDrawing(geometry, view)]));
  const lineKey = line => line.map(p => p.map(x => Math.round(x * 1e5)).join(",")).sort().join("|");
  const rectangle = [["0,0", "0,1200000"], ["0,0", "6000000,0"], ["0,1200000", "6000000,1200000"], ["6000000,0", "6000000,1200000"]]
    .map(p => p.sort().join("|"));
  assert.deepEqual(views.front.map(lineKey).sort(), rectangle.sort());
  assert.equal(views.right.length, 4);
  assert.ok(views.top.map(lineKey).includes("1000000,1700000|2400000,1700000"));
  assert.ok(views.top.length >= 72);
  const box = { ...api.createPrimitive("box", project, randomUUID()),
    transform: { translationMm: [50, 50, 20], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const behind = { ...box, id: randomUUID(),
    transform: { ...box.transform, translationMm: [50, 50, -20], scale: [0.5, 0.5, 0.5] } };
  assert.equal(api.projectDrawing(api.drawingGeometry([box, behind], {}), "top").length, 4);
  const rotated = { ...box, transform: { ...box.transform, rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
    scale: [2, 1, 1], mirroredX: true } };
  close(api.drawingGeometry([rotated], {}).size, [34, 68, 26]);

  globalThis.self = { postMessage(message) { this.answer = message; } };
  let full, half;
  try {
    await import("../dist/geometry-worker.js?drawing-sheet");
    const exportSheet = async (paper, denominator) => {
      await self.onmessage({ data: { id: 1, op: "drawing-sheet", options: { paper, denominator, title: plate.name },
        objects: [plate], meshes: {} } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    full = await exportSheet("a4", 0);
    half = await exportSheet("a3", 2);
  } finally {
    delete globalThis.self;
  }
  const pdf = bytes => new TextDecoder().decode(bytes);
  for (const [bytes, scale, page] of [[full, 1, "841.88976 595.27559"], [half, 2, "1190.55118 841.88976"]]) {
    const file = pdf(bytes);
    assert.ok(file.startsWith("%PDF-1.7"));
    assert.ok(file.includes(`/MediaBox [0 0 ${page}]`));
    assert.match(file, /\(TOP\).*Tj/);
    assert.match(file, /\(FRONT\).*Tj/);
    assert.match(file, /\(RIGHT\).*Tj/);
    assert.ok(file.includes(`(MODEL SCALE 1:${scale})`));
    assert.ok(["X 60", "Y 40", "Z 12"].every(label => file.includes(`(${label})`)));
    assert.ok(file.includes("2.83465 0 0 2.83465 0 0 cm"));
    assert.ok(file.includes("(25 mm page check)"));
    // The first model stroke spans the full 60 mm width at its declared page scale.
    assert.ok([...file.matchAll(/([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S/g)].some(([, x1, y1, x2, y2]) =>
      Math.abs(Number(x2) - Number(x1)) === 60 / scale && y1 === y2));
  }
  const tooLarge = { ...box, transform: { ...box.transform, scale: [12, 12, 12] } };
  assert.throws(() => api.exportDrawingSheet({ paper: "a4", denominator: 1, title: "Oversize" }, [tooLarge], {}), /does not fit/);
  const output = process.env.STUDIO_DRAWING_EVIDENCE;
  if (output) await Promise.all([
    writeFile(join(output, "a4-actual-size.pdf"), full),
    writeFile(join(output, "a3-half-scale.pdf"), half),
    writeFile(join(output, "index-plate.3dstudio"), api.encodeProject({ ...project, title: "Index plate",
      design: { revision: 1, objects: [plate] } }, "0.5.66")),
  ]);
});

test("part bundles retain editable generators, nested Boolean members and assets across independent imports and reopen", async () => {
  globalThis.self = { postMessage(message) { this.answer = message; } };
  try {
    await import("../dist/geometry-worker.js?part-bundle");
    const request = async data => {
      await self.onmessage({ data: { id: 1, ...data } });
      assert.ifError(self.answer.error);
      return self.answer.value;
    };
    const source = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
    source.title = "Reusable mounting kit";
    const box = (name, x, width, depth, height, z = height / 2) => {
      const object = api.createPrimitive("box", source, randomUUID());
      return { ...object, name, source: { ...object.source, parameters: { widthMm: width, depthMm: depth, heightMm: height } },
        transform: { ...object.transform, translationMm: [x, 80, z] } };
    };
    const stock = { ...box("Plate stock", 85, 40, 24, 6), color: "#4869cf" };
    const hole = api.setHole(box("Mounting hole", 85, 8, 6, 9, 3), true);
    const meshes = {}, assets = [];
    const build = async (name, members) => {
      const result = await request({ op: "solid-group", objects: members, meshes });
      const path = `assets/${randomUUID()}.stl`;
      assets.push({ path, name: `${name}.stl`, bytes: result.bytes });
      meshes[path] = result.mesh;
      return { ...box(name, 85, 40, 24, 6), colorMode: "members",
        source: { kind: "mesh", assetPath: path, dimensionsMm: result.mesh.dimensionsMm },
        transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        group: { members, centerMm: result.centerMm } };
    };
    const inner = await build("Perforated plate", [stock, hole]);
    const group = await build("Nested mounting group", [inner, box("Side tab", 104, 10, 10, 6)]);
    const parameter = { ...box("Editable bracket", 154, 64, 48, 5), source: { kind: "part", part: api.defaultPart("bracket") } };
    const unselected = box("Exclude from bundle", 35, 10, 15, 12);
    const assembled = { id: randomUUID(), memberIds: [parameter.id, group.id] };
    source.design = { revision: 1, objects: [parameter, group, unselected], bundles: [assembled],
      notes: [{ id: randomUUID(), text: "Leave this behind", point: [1, 2, 3] }] };
    source.assets = assets;
    const selection = assembled.memberIds;
    const snapshot = api.collectPartBundle(source.title, source.plate, source.design, selection, assets);
    const bytes = await archiveJob("save-part-bundle", { bundle: snapshot, appVersion: "0.5.65" });
    const decoded = await archiveJob("open-part-bundle", { bytes });
    assert.deepEqual(decoded.objects, [parameter, group]);
    assert.equal(decoded.assets.length, 2);
    assert.deepEqual(decoded.bundles, [assembled]);
    await assert.rejects(archiveJob("open", { bytes }), /project file/);
    const native = api.encodeProject(source, "0.5.65");
    await assert.rejects(archiveJob("open-part-bundle", { bytes: native }), /part bundle/);
    const zip = unzipSync(bytes);
    const corruptPath = snapshot.assets[0].path;
    zip[corruptPath][zip[corruptPath].length - 1] ^= 1;
    await assert.rejects(archiveJob("open-part-bundle", { bytes: zipSync(zip) }), /file integrity/);
    const destination = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
    const imported = api.instantiatePartBundle(decoded, destination.plate.id, randomUUID);
    const second = api.instantiatePartBundle(decoded, destination.plate.id, randomUUID);
    assert.ok([...api.designTree(imported.objects)].every(node => node.plateId === destination.plate.id));
    assert.ok([...api.designTree(imported.objects)].every(node => ![...api.designTree(second.objects)].some(other => other.id === node.id)));
    assert.ok(imported.assets.every(asset => !second.assets.some(other => other.path === asset.path)));
    assert.deepEqual(imported.bundles[0].memberIds, imported.objects.map(node => node.id));
    assert.deepEqual(imported.objects.map(node => node.transform), decoded.objects.map(node => node.transform));
    const history = api.commit(api.initialHistory(destination.design), { op: "insert-many", ...imported });
    assert.equal(api.undo(history).current.objects.length, 0);
    assert.deepEqual(api.redo(api.undo(history)).current.bundles, imported.bundles);
    const released = api.commit(history, { op: "unbundle", ids: [imported.bundles[0].id] });
    assert.equal(released.current.bundles, undefined);
    const [bracket, nested] = released.current.objects;
    const activeAssets = [...imported.assets];
    const activeMeshes = Object.fromEntries(activeAssets.map(asset => [asset.path, api.parseStl(asset.bytes)]));
    const before = await request({ op: "measure-design", object: nested, mesh: activeMeshes[nested.source.assetPath] });
    const editedBracket = { ...bracket, source: { kind: "part", part: { ...bracket.source.part,
      values: { ...bracket.source.part.values, depth: 8 } } } };
    const nestedInner = nested.group.members[0];
    const oldHole = nestedInner.group.members[1];
    const changedHole = { ...oldHole,
      source: { ...oldHole.source, parameters: { ...oldHole.source.parameters, widthMm: 12 } } };
    const path = api.resolveGroupPath(nested, [nestedInner.id, oldHole.id]);
    const rebuilt = await api.rebuildGroupPath(path, changedHole, async group => {
      const result = await request({ op: "solid-group", objects: group.group.members, meshes: activeMeshes });
      const path = `assets/${randomUUID()}.stl`;
      activeAssets.push({ path, name: "Rebuilt group.stl", bytes: result.bytes });
      activeMeshes[path] = result.mesh;
      return api.replaceGroupMesh(group, group.group.members, result.centerMm, path, result.mesh.dimensionsMm);
    });
    const after = await request({ op: "measure-design", object: rebuilt, mesh: activeMeshes[rebuilt.source.assetPath] });
    assert.equal(before.volumeStatus, "verified");
    assert.equal(after.volumeStatus, "verified");
    close([before.volumeMm3 - after.volumeMm3], [144]);
    const edited = api.commit(api.commit(released, { op: "update", object: editedBracket }), { op: "update", object: rebuilt });
    assert.equal(api.undo(edited).current.objects[1].source.assetPath, nested.source.assetPath);
    assert.equal(api.localDimensions(edited.current.objects[0])[2], 8);
    const refs = new Set(edited.current.objects.flatMap(api.objectAssetPaths));
    const document = { ...destination, design: edited.current, assets: activeAssets.filter(asset => refs.has(asset.path)) };
    const saved = await archiveJob("save", { project: document, appVersion: "0.5.65" });
    const reopened = await archiveJob("open", { bytes: saved.bytes });
    assert.deepEqual(reopened.project.design, edited.current);
    assert.equal(reopened.project.design.objects[1].group.members[0].group.members[1].role, "hole");
    const output = process.env.STUDIO_PART_BUNDLE_EVIDENCE;
    if (output) await Promise.all([
      writeFile(join(output, "mounting-kit-source.3dstudio"), native),
      writeFile(join(output, "core-round-trip.3dpart"), bytes),
      writeFile(join(output, "core-edited-project.3dstudio"), saved.bytes),
      writeFile(join(output, "geometry-comparison.json"), JSON.stringify({
        importedRoots: decoded.objects.map(object => object.name), assetCount: decoded.assets.length,
        bracketThicknessBeforeMm: api.localDimensions(bracket)[2], bracketThicknessAfterMm: api.localDimensions(editedBracket)[2],
        nestedHoleWidthBeforeMm: oldHole.source.parameters.widthMm, nestedHoleWidthAfterMm: changedHole.source.parameters.widthMm,
        volumeBeforeMm3: before.volumeMm3, volumeAfterMm3: after.volumeMm3,
      }, null, 2) + "\n"),
    ]);
  } finally {
    delete globalThis.self;
  }
});

test("STEP imports CAD units and curved faces and round-trips placed faceted solids through Open CASCADE", async () => {
  const fromStep = (bytes, name) => archiveJob("import-step", { bytes, name });
  const fixtures = "node_modules/occt-import-js/test/testfiles/";
  const inch = await readFile(fixtures + "cube-units/cube-in.step");
  assert.match(inch.toString(), /CONVERSION_BASED_UNIT\('INCH'/);
  const [inchPart] = (await fromStep(inch, "cube-in.step")).parts;
  close(inchPart.mesh.dimensionsMm, [1000, 1000, 1000]);
  close(inchPart.center, [500, 500, 500]);
  const curved = await readFile(fixtures + "rounded-cube/rounded-cube.step");
  const [curvedPart] = (await fromStep(curved, "rounded-cube.step")).parts;
  close(curvedPart.mesh.dimensionsMm, [10, 10, 10]);
  assert.ok(curvedPart.mesh.positions.length / 9 > 12);
  const project = api.newProject(randomUUID(), randomUUID(), new Date().toISOString());
  const primitive = api.createPrimitive("box", project, randomUUID());
  const referenceSize = [20, 12, 12];
  const stock = { ...primitive, name: "STEP reference box", transform: { ...primitive.transform,
    translationMm: [40, 35, 6], scale: referenceSize.map((size, i) => size / api.localDimensions(primitive)[i]) } };
  const plate = { ...primitive, id: randomUUID(), name: "STEP perforated plate",
    source: { kind: "extrusion", sketch: { outline: { kind: "rectangle", width: 28, length: 20 },
      cutouts: [{ kind: "rectangle", width: 8, length: 6, center: [14, 10] }], depth: 5 } },
    transform: { translationMm: [85, 100, 2.5], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
  const image = api.rasterProjection(api.exportStl([stock, plate], {}));
  assert.equal(image.minX, 30);
  assert.equal(image.minY, 29);
  assert.equal(image.maxX, 99);
  assert.equal(image.maxY, 110);
  const document = api.exportStep([stock, plate], {});
  assert.match(new TextDecoder().decode(document), /FACETED_BREP_SHAPE_REPRESENTATION/);
  const { parts } = await fromStep(document, "step-fixture.step");
  const expected = [
    { name: stock.name, center: [40, 35, 6], dimensions: referenceSize, volume: 2880, rasterVolume: 1200, holes: 0 },
    { name: plate.name, center: [85, 100, 2.5], dimensions: [28, 20, 5], volume: 2560, rasterVolume: 2560, holes: 1 },
  ];
  assert.deepEqual(parts.map(part => part.name), expected.map(part => part.name));
  for (const [i, part] of parts.entries()) {
    close(part.mesh.dimensionsMm, expected[i].dimensions);
    close(part.center, expected[i].center);
    assert.ok(Math.abs(volume(part) - expected[i].volume) < 0.00001);
    const report = api.topology(part.mesh.positions).report;
    assert.equal(report.shells, 1);
    assert.equal(report.boundaryEdges + report.nonManifoldEdges + report.windingConflicts, 0);
  }
  const state = asProject(parts);
  const saved = await archiveJob("save", { project: state.project, appVersion: "0.5.64" });
  const reopened = await archiveJob("open", { bytes: saved.bytes });
  assert.deepEqual(reopened.project.design.objects, state.nodes);
  await assert.rejects(fromStep(strToU8("invalid STEP"), "bad.step"), /Part 21/);
  const output = process.env.STUDIO_STEP_RASTER_EVIDENCE;
  if (output) await Promise.all([
    writeFile(join(output, "step-fixture.step"), document),
    writeFile(join(output, "expected-models.json"), JSON.stringify(expected, null, 2) + "\n"),
  ]);
});

test("raster masks trace separate editable outlines and cutouts with plate scale and placement", () => {
  const width = 48, height = 34;
  const color = new Uint8ClampedArray(width * height * 4).fill(255);
  const alpha = new Uint8ClampedArray(color.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const box = x >= 2 && x < 14 && y >= 18 && y < 30;
    const frame = x >= 20 && x < 44 && y >= 4 && y < 28 && !(x >= 26 && x < 38 && y >= 10 && y < 22);
    if (box || frame) {
      alpha[(y * width + x) * 4 + 3] = 255;
      color.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  const location = { x: 10, y: 70, pixelsPerMm: 2 };
  const transparent = api.traceRaster(alpha, width, height, location);
  const monochrome = api.traceRaster(color, width, height, location);
  assert.deepEqual(transparent, monochrome);
  assert.deepEqual(transparent.placement, [11, 55]);
  assert.deepEqual(transparent.profiles.dimensionsMm, [21, 13]);
  const objects = transparent.profiles.regions.map(({ sketch }) => ({
    cutouts: sketch.cutouts.length,
    area: Math.abs(api.signedSketchArea(api.outlinePoints(sketch.outline))) -
      sketch.cutouts.reduce((total, cutout) => total + Math.abs(api.signedSketchArea(api.cutoutPoints(cutout))), 0),
  })).sort((a, b) => a.area - b.area);
  assert.deepEqual(objects, [{ area: 36, cutouts: 0 }, { area: 108, cutouts: 1 }]);
  assert.throws(() => api.traceRaster(new Uint8ClampedArray(color.length).fill(255), width, height), /No silhouette/);
});

test("PLY reads ASCII and both binary byte orders and preserves transformed geometry, scale and placement", async () => {
  function prism(outline, bottom, top) {
    const n = outline.length;
    const vertices = [bottom, top].flatMap(z => outline.map(([x, y]) => [x, y, z]));
    const lower = outline.map((_, i) => i);
    const upper = lower.map(i => i + n);
    const sides = lower.map(i => [i, (i + 1) % n, (i + 1) % n + n, i + n]);
    return { vertices, faces: [[...lower].reverse(), upper, ...sides] };
  }
  function header(format, mesh, singular = false) {
    return ["ply", `format ${format} 1.0`, "comment colour and custom properties are optional",
      `element vertex ${mesh.vertices.length}`, "property double z", "property uchar red", "property double x",
      "property double y", `element face ${mesh.faces.length}`, "property uint material",
      `property list uchar int ${singular ? "vertex_index" : "vertex_indices"}`, "end_header", ""].join("\r\n");
  }
  const bracket = prism([[90, 75], [106, 75], [106, 83], [98, 83], [98, 95], [90, 95]], 2, 10);
  const box = prism([[35, 39], [55, 39], [55, 51], [35, 51]], 0, 6);
  const ascii = strToU8(header("ascii", bracket) + [
    ...bracket.vertices.map(([x, y, z]) => `${z} 200 ${x} ${y}`),
    ...bracket.faces.map(face => `1 ${face.length} ${face.join(" ")}`), "",
  ].join("\n"));
  const binaryHeader = Buffer.from(header("binary_big_endian", box, true));
  const payload = Buffer.alloc(box.vertices.length * 25 + box.faces.reduce((length, face) => length + 5 + face.length * 4, 0));
  let offset = 0;
  for (const [x, y, z] of box.vertices) {
    offset = payload.writeDoubleBE(z, offset);
    offset = payload.writeUInt8(200, offset);
    offset = payload.writeDoubleBE(x, offset);
    offset = payload.writeDoubleBE(y, offset);
  }
  for (const face of box.faces) {
    offset = payload.writeUInt32BE(1, offset);
    offset = payload.writeUInt8(face.length, offset);
    for (const index of face) offset = payload.writeInt32BE(index, offset);
  }
  const binary = Buffer.concat([binaryHeader, payload]);
  const fromPly = (bytes, name) => archiveJob("import-ply", { bytes, name });
  const a = await fromPly(ascii, "Concave bracket.ply"), b = await fromPly(binary, "Box placed left.ply");
  assert.match(a.warnings.join(" "), /vertex colors were omitted/);
  close(bounds(a.parts[0]), [90, 75, 2, 106, 95, 10]);
  close(bounds(b.parts[0]), [35, 39, 0, 55, 51, 6]);
  const parts = [...a.parts, ...b.parts];
  const { project, nodes, meshes } = asProject(parts);
  const binaryLittle = api.exportPly(nodes, meshes);
  const reopened = await fromPly(binaryLittle, "Round-trip.ply");
  assert.deepEqual(reopened.parts.map(part => part.name), ["Concave bracket", "Box placed left"]);
  const expected = [{ volume: 1792, dimensions: [16, 20, 8], center: [98, 85, 6], triangles: 20 },
    { volume: 1440, dimensions: [20, 12, 6], center: [45, 45, 3], triangles: 12 }];
  reopened.parts.forEach((part, i) => {
    close(part.center, expected[i].center);
    close(part.mesh.dimensionsMm, expected[i].dimensions);
    assert.deepEqual(part.mesh.positions, parts[i].mesh.positions);
    assert.equal(volume(part), expected[i].volume);
    const report = api.topology(part.mesh.positions).report;
    assert.equal(report.triangles, expected[i].triangles);
    assert.equal(report.shells, 1);
    assert.equal(report.boundaryEdges + report.windingConflicts + report.nonManifoldEdges, 0);
  });
  const transformed = { ...nodes[1], name: "Étui",
    transform: { translationMm: [-27, 56, 18], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      scale: [1.5, 0.75, 2], mirroredX: true } };
  const [result] = (await fromPly(api.exportPly([transformed, { ...nodes[0], role: "hole" }], meshes), "part.ply")).parts;
  assert.equal(result.name, "Étui");
  close(result.center, [-27, 56, 18]);
  close(result.mesh.dimensionsMm, [9, 30, 12]);
  assert.equal(volume(result), 3240);
  const saved = await archiveJob("save", { project, appVersion: "0.5.63" });
  const loaded = await archiveJob("open", { bytes: saved.bytes });
  assert.deepEqual(loaded.project.design.objects, nodes);
  await assert.rejects(fromPly(binary.subarray(0, -1), "truncated.ply"), /ended before/);
  const badIndex = Buffer.from(binary);
  badIndex.writeInt32BE(999, binaryHeader.length + 25 * box.vertices.length + 5);
  await assert.rejects(fromPly(badIndex, "bad.ply"), /invalid or repeated vertex index/);
  const output = process.env.STUDIO_PLY_EVIDENCE;
  if (output) await Promise.all([
    writeFile(join(output, "Concave bracket.ply"), ascii),
    writeFile(join(output, "Box placed left.ply"), binary),
    writeFile(join(output, "core-round-trip.ply"), binaryLittle),
    writeFile(join(output, "expected-geometry.json"), JSON.stringify(expected, null, 2) + "\n"),
  ]);
});

test("glTF and GLB preserve named triangle meshes, metre scale, nested transforms and mirrored winding", async () => {
  const positions = [[-10, -6, -3], [10, -6, -3], [10, 6, -3], [-10, 6, -3],
    [-10, -6, 3], [10, -6, 3], [10, 6, 3], [-10, 6, 3]];
  const triangles = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  const offset = positions.length * 16;
  const buffer = Buffer.alloc(offset + triangles.length * 2);
  positions.forEach(([x, y, z], i) => {
    [x / 1000, z / 1000, -y / 1000].forEach((value, axis) => buffer.writeFloatLE(value, i * 16 + axis * 4));
  });
  triangles.forEach((value, i) => buffer.writeUInt16LE(value, offset + i * 2));
  const source = {
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: "glTF reference box", mesh: 0, translation: [0.045, 0.008, -0.045] },
      { name: "Assembly", translation: [0.09, 0.002, -0.1], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], children: [2] },
      { name: "glTF mirrored box", mesh: 0, translation: [0.035, 0.004, -0.015], scale: [-1, 1.5, 2] },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: buffer.length, uri: "scene%20geometry.bin" }],
    bufferViews: [
      { buffer: 0, byteLength: offset, byteStride: 16, target: 34962 },
      { buffer: 0, byteOffset: offset, byteLength: triangles.length * 2, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length, type: "VEC3", min: [-0.01, -0.003, -0.006], max: [0.01, 0.003, 0.006] },
      { bufferView: 1, componentType: 5123, count: triangles.length, type: "SCALAR" },
    ],
  };
  const expected = [
    { name: "glTF reference box", center: [45, 45, 8], size: [20, 12, 6], volume: 1440, triangles: 12 },
    { name: "glTF mirrored box", center: [75, 135, 6], size: [24, 20, 9], volume: 4320, triangles: 12 },
  ];
  const directory = await mkdtemp(join(tmpdir(), "studio-gltf-"));
  try {
    const model = join(directory, "model");
    await mkdir(model);
    const path = join(model, "fixture.gltf");
    const readScene = (bytes, format = "gltf") => archiveJob("import-gltf", { bytes, format, path });
    const json = strToU8(JSON.stringify(source));
    await writeFile(join(model, "scene geometry.bin"), buffer);
    const imported = await readScene(json);
    assert.deepEqual(imported.warnings, []);
    const verify = parts => {
      assert.deepEqual(parts.map(part => part.name), expected.map(part => part.name));
      for (const [i, part] of parts.entries()) {
        close(part.center, expected[i].center, 0.00005);
        close(part.mesh.dimensionsMm, expected[i].size, 0.00005);
        assert.ok(Math.abs(volume(part) - expected[i].volume) < 0.01);
        const report = api.topology(part.mesh.positions).report;
        assert.equal(report.triangles, 12);
        assert.equal(report.shells, 1);
        assert.equal(report.boundaryEdges + report.nonManifoldEdges + report.windingConflicts, 0);
      }
    };
    verify(imported.parts);
    const { project, nodes, meshes } = asProject(imported.parts);
    const output = process.env.STUDIO_GLTF_EVIDENCE;
    for (const format of ["glb", "gltf"]) {
      const result = api.exportGltf(format, nodes, meshes);
      const reimported = await readScene(result, format);
      verify(reimported.parts);
      reimported.parts.forEach((part, i) => {
        close(part.mesh.positions, imported.parts[i].mesh.positions, 0.00005);
      });
      if (output) await writeFile(join(output, `core-round-trip.${format}`), result);
    }
    const saved = await archiveJob("save", { project, appVersion: "0.5.62" });
    const reopened = await archiveJob("open", { bytes: saved.bytes });
    assert.deepEqual(reopened.project.design.objects, nodes);
    const original = source.buffers[0].uri;
    for (const uri of ["../geometry.bin", "file:///geometry.bin", "https://example.invalid/a.bin", "%2e%2e/a.bin"]) {
      source.buffers[0].uri = uri;
      await assert.rejects(readScene(strToU8(JSON.stringify(source))), /next to the model/);
    }
    const outside = join(directory, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "geometry.bin"), buffer);
    await symlink(outside, join(model, "outside-link"), "junction");
    source.buffers[0].uri = "outside-link/geometry.bin";
    await assert.rejects(readScene(strToU8(JSON.stringify(source))), /outside the model folder/);
    source.buffers[0].uri = original;
    source.extensionsRequired = ["KHR_draco_mesh_compression"];
    await assert.rejects(readScene(strToU8(JSON.stringify(source))), /unsupported extension/);
    if (output) await Promise.all([
      writeFile(join(output, "fixture.gltf"), json),
      writeFile(join(output, "scene geometry.bin"), buffer),
      writeFile(join(output, "expected-geometry.json"), JSON.stringify(expected, null, 2) + "\n"),
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("3MF preserves names, inch dimensions, mirrored component winding and rotated placement across export and native saves", async () => {
  const bytes = fixture();
  const { parts, warnings } = await importMf(bytes);
  assert.deepEqual(warnings, []);
  assert.deepEqual(parts.map(part => part.name), ["First & Model", "Mirrored assembly"]);
  close(bounds(parts[0]), [50.8, 76.2, 0, 76.2, 88.9, 6.35]);
  close(bounds(parts[1]), [114.3, 50.8, 0, 127, 76.2, 6.35]);
  assert.ok(volume(parts[0]) > 0 && volume(parts[1]) > 0);
  const { project, history, nodes, meshes } = asProject(parts);
  assert.equal(api.undo(history).current.objects.length, 0);
  assert.equal(api.redo(api.undo(history)).current.objects.length, 2);
  const exported = api.exportThreeMf(nodes, meshes);
  const files = unzipSync(exported);
  const model = new TextDecoder().decode(files["3D/3dmodel.model"]);
  assert.match(model, /unit="millimeter"/);
  assert.match(model, /First &amp; Model/);
  assert.equal((model.match(/<item /g) ?? []).length, 2);
  const fromExport = await importMf(exported);
  for (let i = 0; i < 2; i++) {
    close(bounds(fromExport.parts[i]), bounds(parts[i]));
    assert.ok(Math.abs(volume(fromExport.parts[i]) - volume(parts[i])) < 1e-6);
  }
  const saved = await archiveJob("save", { project, appVersion: "0.5.5" });
  const reopened = await archiveJob("open", { bytes: saved.bytes });
  assert.deepEqual(reopened.project.design.objects, nodes);
  assert.equal(reopened.project.assets.length, 2);
  assert.deepEqual(reopened.project.assets[0].bytes, parts[0].asset.bytes);
  for (const primitive of ["box", "sphere", "cylinder"]) {
    const node = api.createPrimitive(primitive, project, randomUUID());
    const rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const item = { ...node, transform: { translationMm: [30, 60, 50], rotation, scale: [1.5, 0.75, 2] } };
    const [recovered] = (await importMf(api.exportThreeMf([item], {}))).parts;
    close(recovered.center, item.transform.translationMm);
    const size = api.localDimensions(node);
    close(recovered.mesh.dimensionsMm, [size[1] * 0.75, size[0] * 1.5, size[2] * 2]);
  }
  const output = process.env.STUDIO_3MF_EVIDENCE;
  if (output) {
    await access(output);
    await Promise.all([writeFile(join(output, "inch-assembly.3mf"), bytes),
      writeFile(join(output, "core-roundtrip.3mf"), exported)]);
  }
});

test("3MF imports package-relative Production links and reports slicer metadata or optional materials", async () => {
  const model = xml('<object id="2" name="Linked"><components><component objectid="1" p:path="/' + linkedModel +
    '"/></components></object><basematerials id="9"><base name="Red" displaycolor="#FF0000"/></basematerials>',
  '<item objectid="2"/>', 'xmlns:p="' + production + '" requiredextensions="p"');
  const related = { "3D/_rels/custom.model.rels": relationships(["Objects/one.model"]),
    [linkedModel]: xml(object, undefined, 'unit="centimeter"'), "Metadata/project_settings.config": "{}" };
  const imported = await importMf(fixture(model, related));
  assert.equal(imported.parts[0].name, "Linked");
  close(bounds(imported.parts[0]), [0, 0, 0, 10, 5, 2.5]);
  assert.match(imported.warnings.join(" "), /materials.*omitted/);
  assert.match(imported.warnings.join(" "), /Slicer settings/);
  await assert.rejects(importMf(fixture(model, { ...related,
    "3D/_rels/custom.model.rels": relationships(["missing.model"]) })), /no internal relationship/);
});

test("3MF reports unsupported and malformed files before applying any project edit", async () => {
  const inputs = [
    [fixture(xml(object, '<item objectid="1"/>', 'xmlns:x="urn:test" requiredextensions="x"')), /unsupported required 3MF extension/i],
    [fixture(undefined, { "Metadata/plate_1.gcode": "G28" }), /sliced G-code/],
    [fixture(undefined, { "Metadata/model_settings.config": "<config><plate/><plate/></config>" }), /multiple build plates/],
    [fixture(undefined, { "Metadata/model_settings.config": '<config><object><part subtype="negative_part"/></object></config>' }), /modifier parts/],
    [fixture(undefined, {}, relationships(["https://example.test/model.model"])), /inside the package/],
    [fixture(xml(object, '<item objectid="99"/>')), /missing object/],
    [fixture(xml(object.replace('v3="3"', 'v3="90"'), '<item objectid="1"/>')), /invalid model data/],
    [fixture(xml(assembly.replace('objectid="1"', 'objectid="2"'), '<item objectid="2"/>')), /cyclic/],
    [fixture('<!DOCTYPE model>' + xml(object, '<item objectid="1"/>')), /document type declarations/],
    [fixture('<model>'), /invalid 3MF XML/i],
    [fixture(undefined, { "../model.model": "out of package" }), /relative path|invalid.*path/i],
  ];
  for (const [bytes, message] of inputs) await assert.rejects(importMf(bytes), message);
});

test("P1S offline and connected previews use the G-code height for a final layer without extrusion",
  { skip: !process.env.STUDIO_ORCA_TEST }, async () => {
    const root = await mkdtemp(join(process.cwd(), ".qa-3mf-slice-"));
    const slicer = new api.Slicer({ display: process.cwd(), workspace: root,
      filamentLibrary: new api.FilamentLibrary(join(root, "filaments")),
      preferences: join(root, "preferences.json"), worker: resolve("dist/slice-worker.cjs") });
    try {
      const status = await slicer.chooseBinary(process.env.STUDIO_ORCA_TEST);
      assert.equal(status.ready, true, status.message);
      const { parts } = await importMf(fixture());
      const { nodes, meshes } = asProject(parts);
      for (const packageForBambu of [false, true]) {
        const id = randomUUID();
        const summary = await slicer.start({ id, settings: { ...api.defaultPrintSettings, printer: "p1s" },
          parts: nodes.map(node => api.exportStl([node], meshes)), packageForBambu });
        assert.equal(summary.connectedPackage, packageForBambu);
        assert.equal(summary.partial, false, JSON.stringify(summary.findings));
        assert.equal(summary.layers, 31);
        const last = slicer.layer(id, summary.layers - 1);
        assert.equal(last.z, 6.2);
        assert.ok(last.segments.every((value, index) => index % 5 !== 4 || value === 10));
      }
    } finally {
      await slicer.close();
      await rm(root, { recursive: true, force: true });
    }
  });

test("legacy DabbleCAD rebuilds placed editable groups, preserves faceted profiles and validates the input", async () => {
  const plate = [240, 160, 220];
  const matrix = (x, y, z, sx = 1, sy = 1, sz = 1) =>
    [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1];
  const doc = {
    app: "DabbleCAD", version: 1, name: "Legacy test", workplane: { width: 240, length: 160, units: "in" },
    nodes: [{ type: "group", name: "Cut plate", mode: "union",
      matrix: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, -25, 12, 4, 1], children: [
        { type: "shape", kind: "box", name: "Stock", matrix: matrix(0, 0, 0, 2, 1.5, 0.5) },
        { type: "shape", kind: "cylinder", name: "Cutter", hole: true, params: { sides: 24 },
          matrix: matrix(8, 0, -2, 0.4, 0.4, 0.7) },
      ] }, { type: "shape", kind: "box", name: "Datum", locked: true, matrix: matrix(33, -19, 6, -0.5, 1, 0.6) }],
    notes: [{ id: "note1", pos: [-25, 12, 14], text: "Bracket datum" }],
  };
  const read = value => archiveJob("import-dabble", { name: "test.dabble", bytes: strToU8(JSON.stringify(value)) });
  const { project } = await read(doc);
  assert.deepEqual(project.plate.sizeMm, plate);
  assert.deepEqual(project.design.notes[0].point, [95, 92, 14]);
  const [group, datum] = project.design.objects;
  assert.deepEqual(group.source.dimensionsMm, [30, 40, 10]);
  assert.deepEqual(group.transform.translationMm, [95, 92, 9]);
  assert.deepEqual(datum.transform.translationMm, [153, 61, 12]);
  assert(datum.locked && datum.transform.mirroredX);
  const [stock, hole] = group.group.members;
  assert.equal(stock.source.primitive, "box");
  assert.equal(hole.role, "hole");
  assert.equal(hole.source.revolve.segments, 24);
  assert.deepEqual(hole.transform.translationMm, [95, 100, 9]);
  const mesh = api.parseStl(project.assets[0].bytes);
  assert.equal(api.topology(mesh.positions).report.boundaryEdges, 0);
  const { bytes } = await archiveJob("save", { project, appVersion: "0.5.68" });
  assert.equal(JSON.parse(Buffer.from(unzipSync(bytes)["manifest.json"])).schemaVersion, 31);
  assert.deepEqual((await archiveJob("open", { bytes })).project.design, JSON.parse(JSON.stringify(project.design)));
  await assert.rejects(read({ ...doc, version: 2 }), /version 1/);
  await assert.rejects(read({ ...doc, nodes: [{ ...doc.nodes[1], kind: "thread" }] }), /unsupported shape/);
  const collapsed = matrix(0, 0, 0, 0);
  await assert.rejects(read({ ...doc, nodes: [{ ...doc.nodes[1], matrix: collapsed }] }), /collapses an axis/);
});

test("legacy rounding, shear and nested bundles stay editable and preserve geometry across archive reopen", async () => {
  const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const frame = (x, y, z, scale = 1) => [scale,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1];
  const shape = (name, kind, matrix, params = {}) => ({ name, type: "shape", kind, matrix, params });
  const bundle = (name, matrix, children) => ({ name, mode: "bundle", type: "group", matrix, children });
  const stock = shape("Rounded box", "box", frame(-20,0,0,2), { radius: 3, steps: 4 });
  const column = shape("Rounded column", "cylinder", frame(18,0,0,1.5), { bevel: 2, sides: 24, segments: 4 });
  const skew = shape("Sheared mirror", "box", [-1,0,0,0, 0.5,1,0,0, 0.25,-0.2,1,0, 0,-34,0,1]);
  const body = { app: "DabbleCAD", version: 1, name: "Geometry fixture", meshGroups: {}, nodes: [
    bundle("Outer", frame(5,7,0), [bundle("Inner", frame(-4,6,0), [stock,column]), skew]),
    { type: "group", name: "Bundled union", mode: "union", matrix: frame(0,35,0), children: [
      bundle("Boolean input", identity, [shape("Left", "box", frame(-6,0,0)), shape("Right", "box", frame(6,0,0))]),
      shape("Back", "box", frame(0,5,0)),
    ] },
  ] };
  const { project } = await archiveJob("import-dabble", { name: "geometry.dabble", bytes: strToU8(JSON.stringify(body)) });
  const [box, cylinder, shear, union] = project.design.objects;
  assert.deepEqual(box.source.rounding.basisMm, [40,20,20]);
  assert.deepEqual(cylinder.source.rounding.basisMm, [30,20,20]);
  assert.equal(cylinder.source.rounding.sides, 24);
  assert.equal(shear.source.primitive, "box");
  assert.deepEqual(shear.transform.shear, [0.5,0.25,-0.2]);
  assert.equal(shear.transform.mirroredX, true);
  assert.deepEqual(shear.transform.translationMm, [107.5,71,10]);
  const { positions } = api.parseStl(api.exportStl([shear], {}));
  const placed = api.trianglePositions(shear);
  const corners = new Set();
  for (let i = 0; i < placed.length; i += 3) corners.add(Array.from(placed.slice(i,i+3)).join(","));
  assert.equal(corners.size, 8);
  for (const x of [-10,10]) for (const y of [-10,10]) for (const z of [-10,10]) {
    assert(corners.has([-x + 0.5*y + 0.25*z, y - 0.2*z, z].join(",")));
  }
  for (const item of [box, cylinder]) {
    const mesh = api.parseStl(api.exportStl([item], {}));
    assert.equal(api.topology(mesh.positions).report.boundaryEdges, 0);
    assert(mesh.positions.length > positions.length);
  }
  const [inside, outside] = project.design.bundles;
  assert.deepEqual(inside.memberIds, [box.id,cylinder.id]);
  assert.deepEqual(outside.memberIds, [box.id,cylinder.id,shear.id]);
  assert.equal(union.group.bundles[0].memberIds.length, 2);
  const history = api.initialHistory(project.design);
  const unbundle = api.commit(history, { op: "unbundle", ids: [outside.id] });
  assert.deepEqual(unbundle.current.bundles, [inside]);
  const changed = { ...box, source: { ...box.source, rounding: { ...box.source.rounding, radiusMm: 4 } } };
  assert.notDeepEqual(api.trianglePositions(changed), api.trianglePositions(box));
  project.design = api.applyEdit(unbundle.current, { op: "update", object: changed });
  const { bytes } = await archiveJob("save", { project, appVersion: "0.5.69" });
  assert.equal(JSON.parse(Buffer.from(unzipSync(bytes)["manifest.json"])).schemaVersion, 32);
  const reopened = (await archiveJob("open", { bytes })).project;
  assert.deepEqual(reopened.design, JSON.parse(JSON.stringify(project.design)));
  const part = api.collectPartBundle("Nested", project.plate, reopened.design, reopened.design.objects.map(item => item.id), reopened.assets);
  const copy = api.instantiatePartBundle(part, project.plate.id, randomUUID);
  const copiedGroup = copy.objects.at(-1).group;
  assert.deepEqual(copiedGroup.bundles[0].memberIds, copiedGroup.members.slice(0,2).map(item => item.id));
});

test("legacy edge-specific rounds, inside fillets and finished Booleans preserve editable inputs and placement", async () => {
  const pose = (x, y, z) => [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1];
  const box = (name,x,y,z) => ({ type: "shape", name, kind: "box", params: { radius: 0 }, matrix: pose(x,y,z) });
  const top = { ...box("Rotated top rim",0,0,0), matrix: [1,0,0,0, 0,0,1,0, 0,-1,0,0, -40,-23,23,1],
    round: 2, roundEdges: "top", roundSegs: 2 };
  const group = (name,x,y,z,children) => ({ type:"group", mode:"union", name, matrix:pose(x,y,z), children });
  const fillet = { ...group("Inside L",30,-31,2,[box("Long",0,0,0),box("Short",14,10,0)]), fillet:1.5, roundSegs:2 };
  const rounded = { ...group("Rounded union",-8,37,3,[box("Main",0,0,0),box("Second",13,0,0)]),
    round:2, roundEdges:"all", roundSegs:2 };
  const convert = async nodes => (await archiveJob("import-dabble", { name:"Round.dabble",
    bytes:strToU8(JSON.stringify({app:"DabbleCAD",version:1,meshGroups:{},nodes})) })).project;
  const project = await convert([top,fillet,rounded]);
  const untreated = await convert([{ ...fillet, fillet:0 }, { ...rounded, round:0 }]);
  const [rim, inside, outside] = project.design.objects;
  assert.deepEqual(rim.transform.translationMm,[60,67,23]);
  assert.deepEqual(inside.transform.translationMm,[137,74,12]);
  assert.deepEqual(outside.transform.translationMm,[98.5,137,13]);
  assert.equal(rim.group.members[0].source.primitive,"box");
  assert.equal(rim.group.finish.edges,"top");
  assert.equal(inside.group.finish.insideMm,1.5);
  assert.equal(outside.group.members.length,2);
  function inspect(object, source) {
    const asset = source.assets.find(asset => asset.path === object.source.assetPath);
    const mesh = api.parseStl(asset.bytes);
    const report = api.topology(mesh.positions).report;
    assert.equal(report.boundaryEdges,0);
    assert.equal(report.nonManifoldEdges,0);
    return mesh.positions;
  }
  function volume(points) {
    let result=0;
    for (let i=0;i<points.length;i+=9) {
      const [a,b,c,d,e,f,g,h,j] = points.subarray(i,i+9);
      result += a*(e*j-f*h) - b*(d*j-f*g) + c*(d*h-e*g);
    }
    return result/6;
  }
  const rimPoints=inspect(rim,project);
  assert(volume(rimPoints) < 8000);
  const spanAtY = (points,y) => Math.max(...Array.from({length:points.length/3},(_,i)=>i*3)
    .filter(i=>Math.abs(points[i+1]-y)<1e-5).map(i=>Math.abs(points[i])));
  assert(spanAtY(rimPoints,-10) < 9);
  assert.equal(spanAtY(rimPoints,10),10);
  assert(volume(inspect(inside,project)) > volume(inspect(untreated.design.objects[0],untreated)));
  assert(volume(inspect(outside,project)) < volume(inspect(untreated.design.objects[1],untreated)));
  const edited = await convert([{ ...top, round:3 }, { ...fillet, fillet:2 }, { ...rounded,
    children:[rounded.children[0],box("Second",15,0,0)] }]);
  assert.deepEqual(edited.design.objects[0].transform.translationMm,rim.transform.translationMm);
  assert.notDeepEqual(inspect(edited.design.objects[0],edited),rimPoints);
  assert(volume(inspect(edited.design.objects[1],edited)) > volume(inspect(inside,project)));
  assert.deepEqual(edited.design.objects[2].transform.translationMm,[99.5,137,13]);
  for (const edge of ["bottom","upper","sides"]) {
    const variants = await convert([{ ...top, roundEdges:edge }]);
    const object = variants.design.objects[0];
    assert.equal(object.group.finish.edges,edge);
    assert(volume(inspect(object,variants)) < 8000);
  }
  const { bytes } = await archiveJob("save", { project:edited, appVersion:"0.5.70" });
  assert.equal(JSON.parse(Buffer.from(unzipSync(bytes)["manifest.json"])).schemaVersion,33);
  const restored=(await archiveJob("open",{bytes})).project;
  assert.deepEqual(restored.design,JSON.parse(JSON.stringify(edited.design)));
});

test("legacy treatments on bundles keep separate shells, editable members, and Boolean operand behavior", async () => {
  const pose = (x, y, z) => [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1];
  const box = (name,x,y,z) => ({ type:"shape",kind:"box",name,params:{radius:0},matrix:pose(x,y,z) });
  const first = box("Amber", -20, 0, 0), second = box("Blue", 20, 0, 0);
  const bundle = { type:"group",mode:"bundle",name:"Treated pair",
    matrix:[0,1,0,0,-1,0,0,0,0,0,1,0,12,-17,4,1], children:[first,second], round:2, roundEdges:"top", roundSegs:2 };
  const convert = async node => (await archiveJob("import-dabble",{name:"Bundle.dabble",
    bytes:strToU8(JSON.stringify({app:"DabbleCAD",version:1,meshGroups:{},nodes:[node]}))})).project;
  const project = await convert(bundle);
  const root = project.design.objects[0];
  assert.equal(root.group.operation,"bundle");
  assert.equal(root.group.finish.outsideMm,2);
  assert.deepEqual(root.transform.translationMm,[112,83,14]);
  assert.deepEqual(root.group.members.map(item=>item.transform.translationMm),[[112,63,14],[112,103,14]]);
  assert(root.group.members.every(item=>item.source.primitive==="box"));
  const inspect = (model, item) => {
    const mesh = api.parseStl(model.assets.find(asset=>asset.path===item.source.assetPath).bytes);
    const report = api.topology(mesh.positions).report;
    assert.equal(report.boundaryEdges,0);
    assert.equal(report.nonManifoldEdges,0);
    return { mesh, report };
  };
  const initial = inspect(project,root);
  assert.equal(initial.report.shells,2);
  const edited = await convert({ ...bundle, round:3, children:[first,box("Blue",23,0,0)] });
  const changed = edited.design.objects[0];
  const result = inspect(edited,changed);
  assert.equal(result.report.shells,2);
  assert.notDeepEqual(result.mesh.positions,initial.mesh.positions);
  assert.deepEqual(changed.transform.translationMm,[112,84.5,14]);
  assert.equal(changed.group.members[1].transform.translationMm[1],106);
  const { bytes } = await archiveJob("save",{project:edited,appVersion:"0.5.71"});
  assert.equal(JSON.parse(Buffer.from(unzipSync(bytes)["manifest.json"])).schemaVersion,34);
  const restored = (await archiveJob("open",{bytes})).project;
  assert.deepEqual(restored.design,JSON.parse(JSON.stringify(edited.design)));
  for (const [memberX, expectedDepth] of [[0,40],[-5,35]]) {
    const contact = await convert({ ...bundle, children:[first,box("Contact",memberX,0,0)] });
    const item = contact.design.objects[0];
    assert.deepEqual(item.source.dimensionsMm,[20,expectedDepth,20]);
    assert.equal(inspect(contact,item).report.shells,1);
    assert.equal(item.group.members[1].transform.translationMm[1],83+memberX);
    assert.equal(item.group.members[1].source.primitive,"box");
  }
  for (const [position, expected] of [
    [[0,0,0],[20,20,20]], [[20,20,0],[40,40,20]], [[20,20,20],[40,40,40]],
  ]) {
    const contact = await convert({ ...bundle, roundEdges:"bottom", matrix:pose(0,0,0),
      children:[box("Base",0,0,0),box("Contact",...position)] });
    const item = contact.design.objects[0];
    assert.deepEqual(item.source.dimensionsMm,expected);
    const report = inspect(contact,item).report;
    assert(report.shells >= 1);
    assert.equal(item.group.members.length,2);
  }
  const inner = { ...bundle, round:0, matrix:pose(0,0,0) };
  const nested = await convert({ ...bundle, children:[inner,box("Third",54,0,0)] });
  assert.deepEqual(nested.design.objects[0].group.bundles[0].memberIds,
    nested.design.objects[0].group.members.slice(0,2).map(member=>member.id));
  const asUnion = child => ({ type:"group", mode:"union", name:"Outer Boolean", matrix:pose(0,0,0),
    children:[child,box("Other body",-40,10,0)] });
  const withFinish = await convert(asUnion(bundle));
  const withoutFinish = await convert(asUnion({ ...bundle, round:0 }));
  assert.deepEqual(inspect(withFinish,withFinish.design.objects[0]).mesh.positions,
    inspect(withoutFinish,withoutFinish.design.objects[0]).mesh.positions);
  assert.equal(withFinish.design.objects[0].group.members[0].group.finish.outsideMm,2);
});

test("DabbleCAD primitives and generators retain their recipes and placement across native project reopen", async () => {
  const compactRevolves = new Set(["sphere", "halfsphere", "paraboloid", "torus"]);
  const kinds = Object.keys(api.dabbleRecipeCatalog).filter(kind => !compactRevolves.has(kind));
  assert.equal(kinds.length, 46);
  const matrix = [0, 2, 0, 0, -1.25, 0.3, 0, 0, 0.2, 0, 1.5, 0, -3, 15, 7, 1];
  const outline = { outer: [[0, 0], [20, 0], [20, 12], [0, 12]],
    holes: [[[3, 3], [3, 9], [10, 9], [10, 3]]] };
  const parameters = { text: { text: "A8\nStudio", bevel: 0.25, segments: "auto" },
    tube: { wall: 2.4, bevel: 0.8, segments: "auto" },
    extrusion: { polys: [outline], depth: 4, mode: "extrude", twist: 30, taper: 110 } };
  const nodes = kinds.map(kind => ({ type: "shape", kind, name: kind, matrix, params: parameters[kind] }));
  const fixture = { app: "DabbleCAD", version: 1, meshGroups: {}, nodes };
  const importLegacy = doc => archiveJob("import-dabble", { name: "Primitives.dabble", bytes: strToU8(JSON.stringify(doc)) });
  const { project } = await importLegacy(fixture);
  const encoded = api.encodeProject(project, "0.5.73");
  const reopened = api.decodeProject(encoded);
  assert.deepEqual(reopened.design, project.design);
  assert.equal(reopened.assets.length, kinds.length);
  assert.equal(reopened.design.objects.length, kinds.length);
  const meshes = Object.fromEntries(reopened.assets.map(asset => [asset.path, api.parseStl(asset.bytes)]));
  for (const [index, object] of reopened.design.objects.entries()) {
    const { source, transform } = object;
    const recipe = source.dabbleRecipe;
    assert.equal(recipe.kind, kinds[index]);
    const floor = 0.5 * source.dimensionsMm[2];
    close(transform.translationMm, [97 + 0.2 * floor, 115, 7 + 1.5 * floor]);
    const mesh = meshes[source.assetPath];
    close(mesh.dimensionsMm, source.dimensionsMm);
    assert.ok(mesh.positions.length >= 36);
    const exported = api.parseStl(api.exportStl([object], meshes));
    assert.equal(exported.positions.length, mesh.positions.length);
  }
  const before = reopened.design.objects.find(object => object.name === "extrusion");
  assert.deepEqual(before.source.dabbleRecipe.params.polys, [outline]);
  const legacyTube = (await importLegacy({ app: "DabbleCAD", version: 1,
    nodes: [{ ...nodes.find(node => node.kind === "tube"), params: { wall: 2.4, bevel: 0.8 } }] }))
    .project.design.objects[0];
  assert.equal(legacyTube.source.dabbleRecipe.legacy, true);
  assert.equal(legacyTube.source.dabbleRecipe.sizing, undefined);
  await assert.rejects(importLegacy({ ...fixture, nodes: [{ type: "shape", kind: "text", params: { font: "Local font" } }] }), /Install the “Local font” TrueType or OpenType font/);
  await assert.rejects(importLegacy({ ...fixture, nodes: [{ type: "shape", kind: "gear", params: { teeth: 900 } }] }), /Invalid Teeth/);
  await assert.rejects(importLegacy({ ...fixture, nodes: [{ type: "shape", kind: "extrusion",
    params: { polys: [{ outer: [[1, 2], [3, 4], [5, "bad"]] }] } }] }), /invalid Scribble recipe/i);
  assert.throws(() => api.encodeProject({ ...project, design: { ...project.design,
    objects: [{ ...before, source: { ...before.source, dabbleRecipe: { ...before.source.dabbleRecipe, sizing: [1, 1, 1] } } }] } }, "0.5.73"),
  /invalid design data/i);

  const priorSelf = globalThis.self;
  let respond;
  globalThis.self = { postMessage: result => respond(result) };
  try {
    await import("../dist/geometry-worker.js");
    const recipe = { ...before.source.dabbleRecipe, params: { ...before.source.dabbleRecipe.params, depth: 9 } };
    const regenerated = await new Promise(resolve => {
      respond = resolve;
      void self.onmessage({ data: { id: 1, op: "dabble-recipe", recipe } });
    });
    assert.equal(regenerated.error, undefined);
    close([regenerated.value.mesh.dimensionsMm[2]], [9]);
    assert.notDeepEqual(regenerated.value.mesh.positions, meshes[before.source.assetPath].positions);
  } finally {
    globalThis.self = priorSelf;
  }
});

test("legacy DabbleCAD installed-font text regenerates after reopen with the same outline face", async t => {
  const font = process.platform === "darwin" ? "Arial" : process.platform === "win32" ? "arial" : "DejaVuSans";
  const faces = process.platform === "darwin" ? [font, "STIXGeneral"] : [font];
  const matrix = [0, 1.25, 0, 0, -0.8, 0.1, 0, 0, 0.2, 0, 1.5, 0, 16, 10, 7, 1];
  const importText = (font, legacy, text = "R8\nStudio") => {
    const doc = { app: "DabbleCAD", version: 1, ...(legacy ? {} : { meshGroups: {} }),
      nodes: [{ type: "shape", kind: "text", matrix, params: { font, text, align: "center", bevel: 0.25, segments: 3 } }] };
    return archiveJob("import-dabble", { name: "Installed font.dabble", bytes: strToU8(JSON.stringify(doc)) });
  };
  for (const face of faces) {
    for (const legacy of [true, false]) {
      let project;
      try { ({ project } = await importText(face, legacy)); }
      catch (error) {
        if (process.platform !== "darwin" && /^DabbleCAD project:.*Install the /.test(error.message)) {
          t.skip(`Test font ${face} is unavailable on this host.`);
          return;
        }
        throw error;
      }
      const archived = api.encodeProject(project, "0.5.74");
      const entries = unzipSync(archived);
      assert.equal(JSON.parse(new TextDecoder().decode(entries["manifest.json"])).schemaVersion, 36);
      assert.deepEqual(Object.keys(entries).sort(), ["design/objects.json", "manifest.json", project.assets[0].path].sort());
      assert.ok(!new TextDecoder().decode(entries["design/objects.json"]).includes(".ttf"));
      const reopened = api.decodeProject(archived);
      assert.deepEqual(reopened.design, project.design);
      const [object] = reopened.design.objects;
      const recipe = object.source.dabbleRecipe;
      assert.equal(recipe.params.font, face);
      assert.equal(recipe.params.text, "R8\nStudio");
      assert.match(recipe.systemFontSha256, /^[a-f0-9]{64}$/);
      const halfHeight = object.source.dimensionsMm[2] / 2;
      close(object.transform.translationMm, [116 + 0.2 * halfHeight, 110, 7 + 1.5 * halfHeight]);
      const regenerate = next => archiveJob("regenerate-dabble-text", { recipe: next });
      const restored = await regenerate(recipe);
      assert.deepEqual(restored.bytes, reopened.assets[0].bytes);
      const edited = await regenerate({ ...recipe, params: { ...recipe.params, text: "Stage 74" } });
      assert.notDeepEqual(edited.mesh.positions, restored.mesh.positions);
      await assert.rejects(regenerate({ ...recipe, systemFontSha256: "0".repeat(64) }), /Install the original.*saved geometry/);
      await assert.rejects(regenerate({ ...recipe, params: { ...recipe.params, font: "../../Arial" } }), /Choose text imported with a system font/);
      assert.deepEqual(api.decodeProject(archived).design, reopened.design);
    }
  }
});

test("legacy DabbleCAD sketch elements stay editable across reopen and regenerate cuts and a revolve profile", async () => {
  const items = [{ type: "rect", x: -8, y: -10, w: 24, h: 20, cut: false },
    { type: "circle", cx: 4, cy: 0, r: 3, cut: true },
    { type: "poly", pts: [[16, -4], [21, 0], [16, 4]], cut: false }];
  const matrix = [0, 1.25, 0, 0, -0.8, 0.1, 0, 0, 0.2, 0, 1.5, 0, 16, 10, 7, 1];
  const savedOutline = [{ outer: [[-14.5, -10], [9.5, -10], [9.5, -4], [14.5, 0], [9.5, 4], [9.5, 10], [-14.5, 10]],
    holes: [[[-4.5, -2], [-4.5, 2], [-0.5, 2], [-0.5, -2]]] }];
  const sketch = { items, sheet: 60, depth: 8 };
  const importSketch = (construction, polys = savedOutline) => {
    const doc = { app: "DabbleCAD", version: 1, meshGroups: {},
      nodes: [{ type: "shape", kind: "extrusion", matrix, params: { sketch: construction, polys } }] };
    return archiveJob("import-dabble", { name: "Construction.dabble", bytes: strToU8(JSON.stringify(doc)) });
  };
  const { project } = await importSketch(sketch);
  const encoded = api.encodeProject(project, "0.5.75");
  const entries = unzipSync(encoded);
  assert.equal(JSON.parse(new TextDecoder().decode(entries["manifest.json"])).schemaVersion, 37);
  const reopened = api.decodeProject(encoded);
  const object = reopened.design.objects[0];
  const recipe = object.source.dabbleRecipe;
  assert.deepEqual(recipe.sketch, { items, sheet: 60 });
  assert.deepEqual(recipe.params.polys, savedOutline);
  assert.equal(recipe.params.depth, 8);
  close(object.transform.translationMm, [116.8, 110, 13]);
  const noOutline = (await importSketch(sketch, [])).project.design.objects[0].source.dabbleRecipe;
  assert.equal(noOutline.params.polys[0].holes.length, 1);
  await assert.rejects(importSketch({ ...sketch, items: [{ type: "circle", cx: 0, cy: 0, r: -1 }] }), /Invalid or oversized sketch construction history/);

  const priorSelf = globalThis.self;
  let respond;
  globalThis.self = { postMessage: result => respond(result) };
  try {
    await import("../dist/geometry-worker.js?sketch-construction");
    const rebuild = (next, rebuildSketch) => new Promise(resolve => {
      respond = resolve;
      void self.onmessage({ data: { id: 7, op: "dabble-recipe", recipe: next, rebuildSketch } });
    });
    const edited = { ...recipe, sketch: { ...recipe.sketch, items: [items[0], { ...items[1], r: 4 }, items[2]] } };
    const changed = await rebuild(edited, true);
    assert.equal(changed.error, undefined);
    const [profile] = changed.value.recipe.params.polys;
    assert.equal(profile.holes.length, 1);
    const cut = profile.holes[0];
    close([Math.min(...cut.map(([x]) => x)), Math.max(...cut.map(([x]) => x))], [-6.5, 1.5]);
    close(changed.value.mesh.dimensionsMm, [29, 20, 8]);
    assert.notDeepEqual(changed.value.bytes, reopened.assets[0].bytes);
    assert.equal(changed.value.recipe.sketch.items[1].r, 4);

    const revolved = await rebuild({ ...edited, params: { ...edited.params, mode: "revolve", angle: 270 } }, true);
    assert.equal(revolved.error, undefined);
    const loop = revolved.value.recipe.params.polys[0].outer;
    assert.equal(Math.min(...loop.map(([x]) => x)), 0);
    assert.equal(Math.min(...loop.map(([, y]) => y)), 0);
    close([revolved.value.mesh.dimensionsMm[2]], [20]);
    const empty = await rebuild({ ...edited, sketch: { ...edited.sketch, items: edited.sketch.items.map(item => ({ ...item, cut: true })) } }, true);
    assert.match(empty.error, /Add a solid sketch element/);
  } finally {
    globalThis.self = priorSelf;
  }
});

test("high-detail DabbleCAD treatments preserve dense editable operands, high steps and placement", async () => {
  const placement = (x, y, z) => [0,1,0,0, -1,0,0,0, 0,0,1,0, x,y,z,1];
  const shape = (kind, params, matrix, name) => ({ type: "shape", kind, params, matrix, name });
  const ring = { ...shape("ring", { wall: 2.1, sides: 64 }, placement(-27,-19,4), "Dense ring"),
    round: 0.5, roundEdges: "top", roundSegs: 16 };
  const gear = { ...shape("gear", { teeth: 46, depth: 2, bore: 3 }, placement(21,15,2), "Gear"),
    round: 0.6, roundEdges: "sides", roundSegs: 35 };
  const box = { ...shape("box", {}, placement(0,0,0), "120-step box"),
    round: 2, roundEdges: "all", roundSegs: 120 };
  const inside = { ...shape("bowl", { steps: 72, wall: 2 }, placement(0,50,1), "Dense bowl"),
    fillet: 0.5, roundSegs: 2 };
  const sphere = { ...shape("sphere", { steps: 96 }, placement(0,-55,3), "Dense sphere"),
    round: 0.8, roundEdges: "all", roundSegs: 2 };
  const convert = async nodes => (await archiveJob("import-dabble", { name: "Detailed.dabble",
    bytes: strToU8(JSON.stringify({ app: "DabbleCAD", version: 1, meshGroups: {}, nodes })) })).project;
  const project = await convert([ring, gear, box, inside, sphere]);
  await assert.rejects(convert([{ ...box, roundSegs: 121 }]), /invalid rounding steps/);
  const encoded = api.encodeProject(project, "0.5.76");
  assert.equal(JSON.parse(Buffer.from(unzipSync(encoded)["manifest.json"])).schemaVersion, 38);
  const reopened = api.decodeProject(encoded);
  assert.deepEqual(reopened.design, project.design);
  const checked = object => {
    const mesh = api.parseStl(reopened.assets.find(asset => asset.path === object.source.assetPath).bytes);
    const report = api.topology(mesh.positions).report;
    for (const key of ["boundaryEdges", "nonManifoldEdges", "windingConflicts", "degenerateFaces"]) assert.equal(report[key], 0);
    return { mesh, report };
  };
  const [rim, cog, full, fillet, denseRound] = reopened.design.objects;
  assert.equal(rim.group.finish.steps, 16);
  assert.ok(checked(rim.group.members[0]).report.triangles > 1200);
  assert.ok(checked(rim).report.triangles > 1200);
  assert.equal(cog.group.finish.steps, 35);
  checked(cog);
  assert.equal(full.group.finish.steps, 120);
  assert.ok(checked(full).report.triangles > 6000);
  assert.equal(fillet.group.finish.insideMm, 0.5);
  assert.ok(checked(fillet.group.members[0]).report.triangles > 5000);
  checked(fillet);
  assert.equal(denseRound.group.members[0].source.dabbleRecipe.params.steps, 96);
  assert.ok(checked(denseRound.group.members[0]).report.triangles > 9000);
  checked(denseRound);
  const visibleMeshes = Object.fromEntries([rim, cog].map(object => [object.source.assetPath, checked(object).mesh]));
  const placedStl = api.parseStl(api.exportDesignStl([rim, cog], visibleMeshes));
  const placedReport = api.topology(placedStl.positions).report;
  for (const key of ["boundaryEdges", "nonManifoldEdges", "windingConflicts", "degenerateFaces"]) assert.equal(placedReport[key], 0);

  const priorSelf = globalThis.self;
  let respond;
  globalThis.self = { postMessage: result => respond(result) };
  try {
    await import("../dist/geometry-worker.js?high-detail-treatments");
    const member = api.memberOnPlate(rim, rim.group.members[0]);
    const result = await new Promise(resolve => {
      respond = resolve;
      void self.onmessage({ data: { id: 1, op: "solid-group", objects: [member],
        meshes: { [member.source.assetPath]: checked(rim.group.members[0]).mesh },
        finish: { ...rim.group.finish, outsideMm: 0.6 } } });
    });
    assert.equal(result.error, undefined);
    const { centerMm, mesh } = result.value;
    close(centerMm.slice(0, 2), [73, 81], 0.01);
    close([centerMm[2] - mesh.dimensionsMm[2] / 2], [4], 0.01);
    assert.notDeepEqual(mesh.positions, checked(rim).mesh.positions);
    assert.equal(api.topology(mesh.positions).report.boundaryEdges, 0);
  } finally {
    globalThis.self = priorSelf;
  }
});

test("legacy dense concave rounds and near-tangent rims reopen with their holes and editable treatments", async () => {
  const torus = { type: "shape", kind: "torus", name: "Concave torus",
    params: { radius: 8, tube: 2.5, sides: 72, steps: 36 }, round: 0.4, roundEdges: "all", roundSegs: 1,
    matrix: [0,1,0,0,-1,0,0,0,0,0,1,0,-29,-21,4,1] };
  const ring = { type: "shape", kind: "ring", name: "Near-tangent rim",
    params: { wall: 4, sides: 64 }, round: 0.3, roundEdges: "top", roundSegs: 24,
    matrix: [1,0,0,0,0,1,0,0,0,0,1,0,24,13,3,1] };
  const pose = (x, y, z) => [1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1];
  const inside = { type: "group", mode: "union", name: "Mixed curved fillet", matrix: pose(0, 50, 0),
    fillet: 1.5, roundSegs: 15, children: [
      { type: "shape", kind: "box", matrix: pose(-8, 0, 0) },
      { type: "shape", kind: "cylinder", params: { sides: 96 }, matrix: pose(8, 5, 0) },
    ] };
  const importObjects = nodes => archiveJob("import-dabble", { name: "Tangent solids.dabble",
    bytes: strToU8(JSON.stringify({ app: "DabbleCAD", version: 1, meshGroups: {}, nodes })) });
  const { project } = await importObjects([torus, ring, inside]);
  const reopened = api.decodeProject(api.encodeProject(project, "0.5.77"));
  const meshByPath = Object.fromEntries(reopened.assets.map(asset => [asset.path, api.parseStl(asset.bytes)]));
  const inspectRing = mesh => {
    const data = api.topology(mesh.positions);
    const { report } = data;
    for (const key of ["boundaryEdges", "nonManifoldEdges", "windingConflicts", "degenerateFaces", "duplicateFaces"]) assert.equal(report[key], 0);
    assert.equal(report.shells, 1);
    assert.equal(data.points.length / 3 - data.edges.size + data.faces.length, 0, "The central opening must remain through");
  };
  const [a, b, filleted] = reopened.design.objects;
  close(a.transform.translationMm, [71, 79, 6.5], 1e-3);
  close(b.transform.translationMm.slice(0, 2), [124, 113], 1e-3);
  assert.equal(a.group.members[0].source.dabbleRecipe.params.steps, 36);
  assert.equal(b.group.members[0].source.dabbleRecipe.params.wall, 4);
  assert.equal(b.group.finish.steps, 24);
  [a,b].forEach(object => inspectRing(meshByPath[object.source.assetPath]));
  assert.equal(filleted.group.finish.insideMm, 1.5);
  assert.equal(filleted.group.finish.steps, 15);
  assert.equal(filleted.group.members.length, 2);
  const resultReport = api.topology(meshByPath[filleted.source.assetPath].positions).report;
  for (const key of ["boundaryEdges", "nonManifoldEdges", "windingConflicts", "degenerateFaces"]) assert.equal(resultReport[key], 0);
  const raw = (await importObjects([{ ...inside, fillet: 0 }])).project;
  const rawMesh = api.parseStl(raw.assets.find(asset => asset.path === raw.design.objects[0].source.assetPath).bytes);
  const volume = mesh => {
    const [a, b, c] = [new api.Vector3(), new api.Vector3(), new api.Vector3()];
    let total = 0;
    for (let i = 0; i < mesh.positions.length; i += 9) {
      a.fromArray(mesh.positions, i); b.fromArray(mesh.positions, i + 3); c.fromArray(mesh.positions, i + 6);
      total += a.dot(b.cross(c));
    }
    return total / 6;
  };
  assert.ok(volume(meshByPath[filleted.source.assetPath]) > volume(rawMesh));

  const priorSelf = globalThis.self;
  let respond;
  globalThis.self = { postMessage: result => respond(result) };
  try {
    await import("../dist/geometry-worker.js?concave-treatments");
    for (const [object, outsideMm, floor] of [[a, 0.45, 4], [b, 0.35, 3]]) {
      const member = api.memberOnPlate(object, object.group.members[0]);
      const result = await new Promise(resolve => {
        respond = resolve;
        void self.onmessage({ data: { id: 1, op: "solid-group", objects: [member], meshes: meshByPath,
          finish: { ...object.group.finish, outsideMm } } });
      });
      assert.equal(result.error, undefined);
      const { mesh, centerMm } = result.value;
      inspectRing(mesh);
      assert.notDeepEqual(mesh.positions, meshByPath[object.source.assetPath].positions);
      close(centerMm.slice(0, 2), object.transform.translationMm.slice(0, 2), 1e-3);
      close([centerMm[2] - mesh.dimensionsMm[2] / 2], [floor], 1e-3);
    }
  } finally {
    globalThis.self = priorSelf;
  }
});

test("viewport display modes restore shaded appearance and isolate preview exports", () => {
  const material = new MeshStandardMaterial({ color: "#c64741" });
  const state = value => [value.opacity, value.transparent, value.depthWrite, value.wireframe];
  const color = material.color.getHexString();
  api.applyViewportAppearance(material, "shaded", 1);
  assert.deepEqual(state(material), [1, false, true, false]);
  api.applyViewportAppearance(material, "wireframe", 1);
  assert.deepEqual(state(material), [1, false, true, true]);
  api.applyViewportAppearance(material, "xray", 1);
  assert.deepEqual(state(material), [0.32, true, false, false]);
  const opaqueExport = material.clone();
  api.applyShadedPreviewAppearance(opaqueExport);
  assert.deepEqual(state(opaqueExport), [1, false, true, false]);

  api.applyViewportAppearance(material, "xray", 0.2);
  assert.deepEqual(state(material), [0.2, true, false, false]);
  api.applyViewportAppearance(material, "wireframe", 0.6);
  assert.deepEqual(state(material), [0.6, true, false, true]);
  const transparentExport = material.clone();
  api.applyShadedPreviewAppearance(transparentExport);
  assert.deepEqual(state(transparentExport), [0.6, true, false, false]);
  api.applyViewportAppearance(material, "shaded", 0.6);
  assert.deepEqual(state(material), [0.6, true, false, false]);
  api.applyViewportAppearance(material, "shaded", 1, true);
  assert.deepEqual(state(material), [1, false, true, true]);
  api.applyViewportAppearance(material, "shaded", 1);
  assert.deepEqual(state(material), [1, false, true, false]);
  assert.equal(material.color.getHexString(), color);
});
