import type { ObjectNode } from "../create/design";
import { drainDepth, drainDiameter, hollowWall, maxResinDrains, resinSourceKey, type HollowDraft, type PlacedDrain } from "../print/resin-hollowing";
import { NumericField } from "./numeric-field";

export function ResinHollowControls({ draft, change, disabled, placing, togglePlacement, objects }: {
  draft: HollowDraft; change: (value: HollowDraft) => void; disabled: boolean; placing: boolean;
  togglePlacement: () => void; objects: ObjectNode[];
}) {
  function update(id: string, field: "diameterMm" | "depthMm", value: number) {
    change({ ...draft, drains: draft.drains.map(hole => hole.id === id ? { ...hole, [field]: value } : hole) });
  }
  return <fieldset className="local-color-plan resin-hollow" disabled={disabled}>
    <legend>Hollowing and drain holes</legend>
    <label className="resin-option">
      <input type="checkbox" checked={draft.active} onChange={event => change({ ...draft, active: event.target.checked })} />
      Hollow resin models
    </label>
    {draft.active && <>
      <NumericField label="Wall thickness (mm)" value={draft.wallMm} min={hollowWall.min} max={hollowWall.max}
        onCommit={wallMm => change({ ...draft, wallMm })} />
      <p className="prepare-detail">Use two or more holes to let resin drain and air enter. Check the openings in the sliced preview.</p>
      <button type="button" className={placing ? "primary" : ""} disabled={!objects.length || draft.drains.length >= maxResinDrains}
        onClick={togglePlacement}>{placing ? "Cancel hole placement" : "Place drain hole"}</button>
      {placing && <p role="status" className="prepare-detail">Click a model surface. Rotate the view to reach other sides.</p>}
      {draft.drains.map((hole, index) => {
        const model = objects.find(object => object.id === hole.objectId);
        const name = `Hole ${index + 1}`;
        return <details className="print-resolved" key={hole.id}>
          <summary>{name} · {model?.name ?? "Removed model"}</summary>
          {(!model || resinSourceKey(model.source) !== hole.sourceKey) && <p className="prepare-detail">Model changed. Remove this hole and place it again.</p>}
          <NumericField label={`${name} diameter (mm)`} value={hole.diameterMm} min={drainDiameter.min} max={drainDiameter.max}
            onCommit={value => update(hole.id, "diameterMm", value)} />
          <NumericField label={`${name} depth (mm)`} value={hole.depthMm} min={Math.max(drainDepth.min, draft.wallMm + 0.25)} max={drainDepth.max}
            onCommit={value => update(hole.id, "depthMm", value)} />
          <button type="button" onClick={() => change({ ...draft, drains: draft.drains.filter(item => item.id !== hole.id) })}>
            Remove {name.toLowerCase()}
          </button>
        </details>;
      })}
    </>}
  </fieldset>;
}
