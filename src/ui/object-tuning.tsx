import { useState, type FormEvent } from "react";
import type { ObjectNode } from "../create/design";
import { validateObjectTuning, type ObjectTuning, type ObjectTuningById } from "../print/object-tuning";

function ObjectEditor({ object, tuning, save }: {
  object: ObjectNode; tuning?: ObjectTuning; save: (tuning: ObjectTuning) => void;
}) {
  const [band, setBand] = useState(!!tuning?.band);
  const [error, setError] = useState("");
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const number = (field: string) => data.get(field) ? Number(data.get(field)) : undefined;
    const walls = number("walls"), infill = number("infill");
    const value: ObjectTuning = {
      ...(walls !== undefined ? { walls } : {}),
      ...(infill !== undefined ? { infill } : {}),
      ...(band ? { band: { from: number("from")!, to: number("to")!, infill: number("bandInfill")! } } : {}),
    };
    try {
      validateObjectTuning({ [object.id]: value });
      setError("");
      save(value);
    } catch (failure) { setError((failure as Error).message); }
  }
  return <details className="print-resolved">
    <summary>{object.name}{tuning ? " · Override active" : ""}</summary>
    <form aria-label={`Slicing controls for ${object.name}`} onSubmit={apply}>
      <label className="print-field">Wall count
        <input name="walls" type="number" min={2} max={6} placeholder="Use plate setting" defaultValue={tuning?.walls} />
      </label>
      <label className="print-field">Infill (%)
        <input name="infill" type="number" min={5} max={50} placeholder="Use plate setting" defaultValue={tuning?.infill} />
      </label>
      <label><input type="checkbox" checked={band} onChange={event => setBand(event.target.checked)} /> Add height-range modifier</label>
      {band && <fieldset>
        <legend>Infill within a height range</legend>
        <label className="print-field">Start height from plate (mm)
          <input name="from" type="number" min={0} max={499} step={0.1} required defaultValue={tuning?.band?.from ?? 1} />
        </label>
        <label className="print-field">End height from plate (mm)
          <input name="to" type="number" min={1} max={500} step={0.1} required defaultValue={tuning?.band?.to ?? 2} />
        </label>
        <label className="print-field">Infill within range (%)
          <input name="bandInfill" type="number" min={5} max={50} required defaultValue={tuning?.band?.infill ?? 28} />
        </label>
      </fieldset>}
      {error && <p className="warning-text" role="alert">{error}</p>}
      <button type="submit">Apply object settings</button>
    </form>
  </details>;
}

export function ObjectTuningPanel({ objects, settings, update }: {
  objects: ObjectNode[]; settings?: ObjectTuningById; update: (settings: ObjectTuningById | undefined) => void;
}) {
  return <section className="print-override-section">
    <h2>Object overrides</h2>
    <p className="prepare-copy">Set walls or infill for one object. A height-range modifier applies infill to part of its height.</p>
    {objects.map(object => <ObjectEditor key={object.id} object={object} tuning={settings?.[object.id]} save={value => {
      const next = { ...settings };
      if (Object.keys(value).length) next[object.id] = value; else delete next[object.id];
      update(Object.keys(next).length ? next : undefined);
    }} />)}
  </section>;
}
