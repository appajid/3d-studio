import { useEffect, useRef, useState } from "react";
import { meshPatternIssue, type MeshPatternSettings } from "../create/mesh-pattern";
import { NumericField } from "./numeric-field";

export function MeshPatternEditor({ initial, busy, failure, apply, close }: {
  initial: MeshPatternSettings;
  busy: boolean;
  failure?: string;
  apply: (settings: MeshPatternSettings) => void;
  close: () => void;
}) {
  const [settings, setSettings] = useState(initial);
  const dialog = useRef<HTMLDialogElement>(null);
  const issue = meshPatternIssue(settings);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="mesh-pattern-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2 id="mesh-pattern-title">Lattice and perforations</h2>
    <fieldset disabled={busy} className="sketch-fields part-fields">
      <div role="radiogroup" aria-label="Pattern">
        <label className="part-toggle"><input type="radio" name="mesh-pattern-kind" checked={settings.kind === "lattice"}
          onChange={() => setSettings({ ...settings, kind: "lattice" })} /> 3D square lattice</label>
        <label className="part-toggle"><input type="radio" name="mesh-pattern-kind" checked={settings.kind === "perforation"}
          onChange={() => setSettings({ ...settings, kind: "perforation" })} /> Round perforations</label>
      </div>
      {settings.kind === "perforation" && <div role="radiogroup" aria-label="Through axis">
        <span>Through axis</span>
        {([0, 1, 2] as const).map(axis => <label className="part-toggle" key={axis}>
          <input type="radio" name="mesh-pattern-axis" checked={settings.axis === axis}
            onChange={() => setSettings({ ...settings, axis })} /> {"XYZ"[axis]}
        </label>)}
      </div>}
      <NumericField label="Pitch" quantity="length" value={settings.pitchMm} min={0.25} max={500}
        onCommit={pitchMm => setSettings(previous => ({ ...previous, pitchMm }))} />
      <NumericField label={settings.kind === "lattice" ? "Opening width" : "Hole diameter"}
        quantity="length" value={settings.openingMm} min={0.25} max={500}
        onCommit={openingMm => setSettings(previous => ({ ...previous, openingMm }))} />
      <NumericField label="Edge margin" quantity="length" value={settings.marginMm} min={0.25} max={500}
        onCommit={marginMm => setSettings(previous => ({ ...previous, marginMm }))} />
    </fieldset>
    <p>{settings.kind === "lattice" ? "Square openings run through all three local axes and leave intersecting ribs."
      : "A centered grid of round holes runs through the selected local axis."}</p>
    {(issue || failure) && <p className="sketch-issue" role="status">{issue ?? failure}</p>}
    <div className="dialog-buttons">
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={busy || Boolean(issue)} onClick={() => {
        if (!dialog.current?.querySelector('[aria-invalid="true"]')) apply(settings);
      }}>{busy ? "Cutting openings…" : "Apply pattern"}</button>
    </div>
  </dialog>;
}
