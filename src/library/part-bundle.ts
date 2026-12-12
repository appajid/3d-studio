import { randomUUID } from "node:crypto";
import { objectAssetPaths } from "../create/design";
import { partBundleFormat, type PartBundle } from "../create/part-bundle";
import { decodeProject, encodeProject } from "./project";

function checkContents(bundle: PartBundle) {
  const references = new Set(bundle.objects.flatMap(objectAssetPaths));
  if (!bundle.objects.length || references.size !== bundle.assets.length ||
      bundle.assets.some(asset => !references.has(asset.path))) {
    throw new Error("The part bundle must contain objects and their referenced model assets.");
  }
}

export function encodePartBundle(bundle: PartBundle, appVersion: string) {
  checkContents(bundle);
  return encodeProject({
    id: randomUUID(), title: bundle.title, createdAt: new Date().toISOString(), revision: 0,
    plate: bundle.plate, design: { revision: 0, objects: bundle.objects,
      ...(bundle.bundles.length ? { bundles: bundle.bundles } : {}) },
    assets: bundle.assets,
  }, appVersion, partBundleFormat);
}

export function decodePartBundle(bytes: Uint8Array): PartBundle {
  const project = decodeProject(bytes, partBundleFormat);
  if (project.otherPlates || project.design.notes || project.printSetup || project.filamentPlan || project.resinSetup) {
    throw new Error("A part bundle can contain only the selected design objects and their assets.");
  }
  const bundle = { title: project.title, plate: project.plate, objects: project.design.objects,
    bundles: project.design.bundles ?? [], assets: project.assets };
  checkContents(bundle);
  return bundle;
}
