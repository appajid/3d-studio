import type { DesignBundle } from "./design";

export function expandBundleSelection(ids: readonly string[], bundles: ReadonlyMap<string, DesignBundle>) {
  const expanded = new Set<string>();
  for (const id of ids) {
    for (const memberId of bundles.get(id)?.memberIds ?? [id]) expanded.add(memberId);
  }
  return [...expanded];
}

export function updateSelection(selected: readonly string[], hits: readonly string[], mode: "replace" | "add" | "toggle") {
  const ids = new Set(mode === "replace" ? [] : selected);
  for (const id of hits) {
    if (mode === "toggle" && ids.has(id)) ids.delete(id);
    else ids.add(id);
  }
  return [...ids];
}
