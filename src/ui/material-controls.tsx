import type { FilamentChannel } from "../print/filaments";
import { filamentChannels } from "../print/filaments";
import { materialControlSpecs, type MaterialTuning, type PurgeControls } from "../print/material-controls";
import type { PrintSettings } from "../print/setup";

export function MaterialControls({ settings, swatches, change, disabled }: {
  settings: PrintSettings; swatches: FilamentChannel[]; change: (settings: PrintSettings) => void; disabled: boolean;
}) {
  const material = settings.material;
  function update(channel: FilamentChannel, key: keyof MaterialTuning, value?: number) {
    const channels = { ...settings.materialTuning?.[material] };
    const tuning = { ...channels[channel] };
    if (value === undefined) delete tuning[key]; else tuning[key] = value;
    if (Object.keys(tuning).length) channels[channel] = tuning; else delete channels[channel];
    const { materialTuning: previous, ...rest } = settings;
    const all = { ...previous };
    if (Object.keys(channels).length) all[material] = channels; else delete all[material];
    change(Object.keys(all).length ? { ...rest, materialTuning: all } : rest);
  }
  function updatePurge(key: keyof PurgeControls, value?: number) {
    const { purge: previous, ...rest } = settings;
    const purge = { ...previous };
    if (value === undefined) delete purge[key]; else purge[key] = value;
    change(Object.keys(purge).length ? { ...rest, purge } : rest);
  }
  return <details className="print-resolved">
    <summary>Material tuning and prime tower</summary>
    <fieldset disabled={disabled} className="local-color-plan">
      <legend>{material.toUpperCase()} tuning</legend>
      <p className="prepare-detail">Leave a field blank to use the selected filament profile. Temperature applies to both the first layer and later layers.</p>
      {(swatches.length ? swatches : [0 as const]).map(channel => <div key={channel}>
        {swatches.length > 1 && <h3>{filamentChannels[channel].name}</h3>}
        {(Object.entries(materialControlSpecs) as [keyof MaterialTuning, (typeof materialControlSpecs)[keyof MaterialTuning]][]).map(([key, rule]) =>
          <MaterialNumber key={key} label={rule.label} unit={rule.unit}
            min={key === "temperature" && material === "petg" ? 220 : rule.min}
            max={key === "temperature" && material === "pla" ? 235 : rule.max}
            step={rule.step} value={settings.materialTuning?.[material]?.[channel]?.[key]}
            commit={value => update(channel, key, value)} />)}
      </div>)}
    </fieldset>
    {swatches.length > 1 && <fieldset disabled={disabled} className="local-color-plan">
      <legend>Prime tower</legend>
      <MaterialNumber label="Tower width" unit="mm" min={25} max={55} step={1}
        value={settings.purge?.towerWidth} commit={value => updatePurge("towerWidth", value)} />
      <MaterialNumber label="Minimum purge into tower" unit="mm³" min={15} max={80} step={1}
        value={settings.purge?.minimumPrime} commit={value => updatePurge("minimumPrime", value)} />
    </fieldset>}
  </details>;
}

function MaterialNumber({ label, unit, min, max, step, value, commit }: {
  label: string; unit: string; min: number; max: number; step: number; value?: number; commit: (value?: number) => void;
}) {
  return <label className="print-field">{label}{unit && ` (${unit})`}
    <input type="number" key={value ?? "default"} min={min} max={max} step={step} defaultValue={value}
      placeholder="Profile default" onBlur={event => {
        const input = event.currentTarget;
        if (!input.validity.valid) { input.reportValidity(); return; }
        const next = input.value === "" ? undefined : input.valueAsNumber;
        if (next !== value) commit(next);
      }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
  </label>;
}
