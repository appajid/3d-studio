import type { ArchiveOperation } from "./files";
import { regenerateDabbleFontText } from "../interchange/dabble-font";
import { parentPort, workerData } from "node:worker_threads";
import { decodePartBundle, encodePartBundle } from "../library/part-bundle";
import { decodeProject, encodeProject, sha256 } from "../library/project";
import { importThreeMf } from "../interchange/import";
import { importStep } from "../interchange/step-import";
import { importDabbleProject } from "../interchange/dabble-project";
import { importPly } from "../interchange/ply-import";
import { importObj } from "../interchange/obj-import";

import { importGltf } from "../interchange/gltf-import";
import { readGltfSidecar } from "./gltf-files";
import { basename } from "node:path";

async function run(request: ArchiveOperation) {
  if (request.kind === "open") {
    parentPort!.postMessage({ value: { project: decodeProject(request.bytes), hash: sha256(request.bytes) } });
  } else if (request.kind === "import-dabble") {
    const value = await importDabbleProject(request.bytes, request.name);
    parentPort!.postMessage({ value }, value.project.assets.map(asset => asset.bytes.buffer as ArrayBuffer));
  } else if (request.kind === "regenerate-dabble-text") {
    const value = await regenerateDabbleFontText(request.recipe);
    parentPort!.postMessage({ value }, [value.bytes.buffer as ArrayBuffer, value.mesh.positions.buffer as ArrayBuffer]);
  } else if (request.kind === "open-part-bundle") {
    const value = decodePartBundle(request.bytes);
    parentPort!.postMessage({ value }, value.assets.map(asset => asset.bytes.buffer as ArrayBuffer));
  } else if (request.kind === "save-part-bundle") {
    const value = encodePartBundle(request.bundle, request.appVersion);
    parentPort!.postMessage({ value }, [value.buffer as ArrayBuffer]);
  } else if (request.kind === "import-three-mf" || request.kind === "import-obj" || request.kind === "import-ply" || request.kind === "import-step" || request.kind === "import-gltf") {
    const value = request.kind === "import-gltf" ?
      await importGltf(request.bytes, request.format, basename(request.path), (uri, limit) => readGltfSidecar(request.path, uri, limit)) :
      request.kind === "import-obj" ? importObj(request.bytes, request.name) :
      request.kind === "import-ply" ? importPly(request.bytes, request.name) :
      request.kind === "import-step" ? await importStep(request.bytes, request.name) : await importThreeMf(request.bytes);
    const transfer = value.parts.flatMap(({ asset, mesh }) =>
      [asset.bytes.buffer as ArrayBuffer, mesh.positions.buffer as ArrayBuffer]);
    parentPort!.postMessage({ value }, transfer);
  } else if (request.kind === "save") {
    const bytes = encodeProject(request.project, request.appVersion);
    parentPort!.postMessage({ value: { bytes, hash: sha256(bytes) } });
  }
}
void run(workerData as ArchiveOperation).catch(error => {
  parentPort!.postMessage({ error: error instanceof Error ? error.message : "The project could not be read." });
});
