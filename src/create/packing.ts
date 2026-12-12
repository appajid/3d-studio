import type { DesignBundle, ObjectNode } from "./design";

export type PackingSettings = {
  spacingMm: number;
  marginMm: number;
  quarterTurns: boolean;
};

export function packingUnits(objects: readonly ObjectNode[], bundles: readonly DesignBundle[], selected?: readonly string[]) {
  const byId = new Map(objects.map(object => [object.id, object]));
  const allowed = selected && new Set(selected);
  const assigned = new Set<string>();
  const moving: ObjectNode[][] = [];
  const fixed: ObjectNode[] = [];
  const solid = (object: ObjectNode) => !object.hidden && object.role !== "hole";
  function assign(unit: ObjectNode[]) {
    for (const object of unit) assigned.add(object.id);
    if (unit.every(object => solid(object) && !object.locked && (!allowed || allowed.has(object.id)))) moving.push(unit);
    else fixed.push(...unit.filter(solid));
  }
  // A parent bundle covers any nested bundles whose members are also in the parent.
  for (const bundle of [...bundles].sort((a, b) => b.memberIds.length - a.memberIds.length)) {
    const unit = bundle.memberIds.flatMap(id => {
      const object = byId.get(id);
      return object && !assigned.has(id) ? [object] : [];
    });
    if (unit.length) assign(unit);
  }
  for (const object of objects) if (!assigned.has(object.id)) assign([object]);
  return { moving, fixed };
}
