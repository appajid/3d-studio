import { useEffect, useRef, useState } from "react";
import type { PackingSettings } from "../create/packing";
import { NumericField } from "./numeric-field";

export function PackingDialog({ selectable, count, round, busy, failure, apply, close }: {
  selectable: number;
  count: number;
  round: boolean;
  busy: boolean;
  failure?: string;
  apply: (settings: PackingSettings, selected: boolean) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(selectable > 0);
  const [settings, setSettings] = useState<PackingSettings>({ spacingMm: 5, marginMm: 5, quarterTurns: true });
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="pack-parts-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2 id="pack-parts-title">Pack parts</h2>
    {round && <p>Packs within a centered square on the round plate.</p>}
    <fieldset disabled={busy} className="sketch-fields part-fields">
      <div role="radiogroup" aria-label="Parts to pack">
        <label className="part-toggle"><input type="radio" name="pack-scope" checked={selected}
          disabled={!selectable} onChange={() => setSelected(true)} /> Selected ({selectable})</label>
        <label className="part-toggle"><input type="radio" name="pack-scope" checked={!selected}
          onChange={() => setSelected(false)} /> All movable ({count})</label>
      </div>
      <NumericField label="Part spacing (mm)" quantity="length" value={settings.spacingMm} min={0} max={1000}
        onCommit={spacingMm => setSettings(previous => ({ ...previous, spacingMm }))} />
      <NumericField label="Plate edge margin (mm)" quantity="length" value={settings.marginMm} min={0} max={1000}
        onCommit={marginMm => setSettings(previous => ({ ...previous, marginMm }))} />
      <label className="part-toggle"><input type="checkbox" checked={settings.quarterTurns}
        onChange={() => setSettings(previous => ({ ...previous, quarterTurns: !previous.quarterTurns }))} />
        Allow 90° turns around Z
      </label>
    </fieldset>
    <p>Packs part footprints on the active plate. Bundles move together. Locked parts stay in place.</p>
    {failure && <p className="sketch-issue" role="status">{failure}</p>}
    <div className="dialog-buttons">
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={busy} onClick={() => {
        if (!dialog.current?.querySelector('[aria-invalid="true"]')) apply(settings, selected);
      }}>{busy ? "Packing…" : "Apply packing"}</button>
    </div>
  </dialog>;
}
