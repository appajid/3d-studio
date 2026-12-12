import { detachComponentTree } from "./component-links";
import { designTree, objectAssetPaths, reidentifyDesignObject, remapBundles, type Design, type DesignBundle, type ModelAsset, type ObjectNode, type Project } from "./design";

export const partBundleExtension = "3dpart";
export const partBundleFormat = "3d-studio-part-bundle";

export interface PartBundle {
  title: string;
  plate: Project["plate"];
  objects: ObjectNode[];
  bundles: DesignBundle[];
  assets: ModelAsset[];
}

export function collectPartBundle(title: string, plate: Project["plate"], design: Design, selection: readonly string[],
  assets: readonly ModelAsset[]): PartBundle {
  const ids = new Set(selection);
  const objects = design.objects.filter(object => ids.has(object.id)).map(object => detachComponentTree(object, true));
  const references = new Set(objects.flatMap(objectAssetPaths));
  const bundles = (design.bundles ?? []).filter(bundle => bundle.memberIds.every(id => ids.has(id)));
  return { title, plate, objects, bundles, assets: assets.filter(asset => references.has(asset.path)) };
}

export function instantiatePartBundle(bundle: PartBundle, plateId: string, nextId: () => string) {
  const remap = new Map<string, string>();
  const assets = bundle.assets.map(asset => {
    const path = `assets/${nextId()}.stl`;
    remap.set(asset.path, path);
    return { ...asset, path };
  });
  const objects = structuredClone(bundle.objects).map(object => detachComponentTree(object, true));
  const roots = new Map<string, string>();
  for (const root of objects) {
    const previous = root.id;
    reidentifyDesignObject(root, plateId, nextId);
    roots.set(previous, root.id);
    for (const node of designTree([root])) {
      const source = node.source;
      if (source.kind === "mesh") {
        source.assetPath = remap.get(source.assetPath)!;
        if (node.faceSelection) node.faceSelection.meshPath = source.assetPath;
        if (source.repairInputs) source.repairInputs = source.repairInputs.map(path => remap.get(path)!);
        if (source.constructionInputs) source.constructionInputs = source.constructionInputs.map(path => remap.get(path)!);
        if (source.meshShell) source.meshShell.sourcePath = remap.get(source.meshShell.sourcePath)!;
        if (source.meshPattern) source.meshPattern.sourcePath = remap.get(source.meshPattern.sourcePath)!;
      }
    }
  }
  const bundles = remapBundles(bundle.bundles, roots, nextId);
  return { objects, bundles, assets };
}


export function orderPublishedRoots(initialIds: readonly string[], edited: readonly ObjectNode[]): ObjectNode[] {
  const roots = new Map(edited.map(object => [object.id, object]));
  if (roots.size !== initialIds.length || initialIds.some(id => !roots.has(id))) {
    throw new Error("Keep the existing top-level component objects when publishing. Save a new asset if the component layout changes.");
  }
  return initialIds.map(id => roots.get(id)!);
}
