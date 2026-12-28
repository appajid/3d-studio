import { CostEstimate } from "./cost-estimate";
import { useEffect, useState } from "react";
import type { EngineStatus } from "../print/api";
import { From, useLevel } from "./level";
import { NumericField } from "./numeric-field";
import { exposureRange, factoryExposure, resinProfile, resinProfiles, type ResinExposure, type ResinFormat, type ResinSummary } from "../print/resin";

const display = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

const makers = ["Prusa", "Anycubic", "ELEGOO"] as const;
const formats = Object.keys(resinProfiles) as ResinFormat[];

export function ResinOptions({ format, select, supports, change, exposure, expose, disabled }: {
  format: ResinFormat; select: (format: ResinFormat) => void; supports: boolean; change: (value: boolean) => void; disabled: boolean;
  exposure?: ResinExposure; expose: (value?: ResinExposure) => void;
}) {
  const { more } = useLevel();
  const profile = resinProfile(format);
  const factory = factoryExposure(format);
  const current = exposure ?? factory;
  const round = (seconds: number) => Math.round(seconds * 100) / 100;
  return <>
    <div className="panel-kicker">Print Studio</div>
    <h1>Resin printing</h1>
    <label className="print-field">Resin printer
      <select value={format} disabled={disabled} onChange={event => select(event.target.value as ResinFormat)}>
        {makers.map(maker => <optgroup key={maker} label={maker}>
          {formats.filter(key => resinProfiles[key].maker === maker).map(key => <option key={key} value={key}>
            {resinProfiles[key].printer}{key === "pwmo" ? " (original)" : ""}
          </option>)}
        </optgroup>)}
      </select>
    </label>
    <dl className="resin-specs">
      <div><dt>Resin</dt><dd>{profile.resin}</dd></div>
      <div><dt>Layer thickness</dt><dd>{profile.layerMm} mm</dd></div>
      <div><dt>Build space</dt><dd>{profile.bounds.join(" × ")} mm</dd></div>
    </dl>
    <label className="resin-option">
      <input type="checkbox" checked={supports} disabled={disabled} onChange={event => change(event.target.checked)} />
      Add supports and a base pad
    </label>
    <From level="intermediate">
      <fieldset className="local-color-plan resin-hollow" disabled={disabled}>
        <legend>Exposure</legend>
        <NumericField label="Normal layers (seconds)" value={current.layer} {...exposureRange.layer}
          onCommit={layer => expose({ ...current, layer: round(layer) })} />
        <NumericField label="First layers (seconds)" value={current.initial} {...exposureRange.initial}
          onCommit={initial => expose({ ...current, initial: round(initial) })} />
        <p className="prepare-detail">Use the times printed on your resin bottle, or from its maker, for this printer.</p>
        {exposure && <button type="button" onClick={() => expose(undefined)}>Use {profile.resin} times</button>}
      </fieldset>
    </From>
    {!more && <p className="prepare-detail">{exposure ? `Uses your own light times: ${display.format(current.layer)} s, and ${display.format(current.initial)} s for the first layers.`
      : `Set up for ${profile.resin}. Using a different resin? Switch to Intermediate to enter the light times from its bottle.`}</p>}
    {profile.writer === "goo" && <p className="prepare-detail">ELEGOO support is new. Start with a small test print and stay nearby.</p>}
  </>;
}

export function ResinReview({ format, engine, issue, checking, slicing, job, disabled, configure, prepare, slice, cancel, save, projectId, supports, showLayer }: {
  projectId: string; supports: boolean; showLayer: (layer: number) => void; format: ResinFormat; engine?: EngineStatus; issue?: string; checking: boolean; slicing: boolean; disabled: boolean; job?: ResinSummary;
  configure: () => void; prepare: () => void; slice: () => void; cancel: () => void; save: () => void;
}) {
  const { more } = useLevel();
  const duration = job ? Math.ceil(job.seconds / 60) : 0;
  const estimate = duration >= 60 ? `${Math.floor(duration / 60)} hr ${duration % 60} min` : `${duration} min`;
  return <>
    <div className="panel-kicker">Review</div>
    <h2>{resinProfiles[format].printer} job</h2>
    <p className="prepare-detail" role="status">{engine?.message ?? "Checking PrusaSlicer…"}</p>
    {engine?.needs === "engine" && <button type="button" disabled={disabled} onClick={configure}>Choose PrusaSlicer 2.9.7</button>}
    <p className="prepare-detail">This workflow exports a local .{resinProfile(format).extension} file.</p>
    {checking ? <p role="status">Checking build plate fit…</p> : issue ? <p role="status">{issue}</p> : null}
    <button type="button" disabled={disabled} onClick={prepare}>Open resin build space in Arrange</button>
    <div className="resin-actions">
      {slicing ? <button type="button" onClick={cancel}>{more ? "Cancel slicing" : "Stop"}</button> :
        <button type="button" className="primary" disabled={disabled || checking || !!issue || !engine?.ready} onClick={slice}>{more ? "Slice resin plate" : "Prepare my print"}</button>}
      {job && <button type="button" disabled={disabled} onClick={save}>{more ? `Export .${resinProfile(format).extension}` : "Save print file"}</button>}
    </div>
    {job && <dl className="resin-specs">
      <div><dt>Layers</dt><dd>{job.layers}</dd></div>
      <div><dt>Estimated time</dt><dd>{estimate}</dd></div>
      <div><dt>Estimated resin</dt><dd>{display.format(job.resinMl)} mL</dd></div>
      {more && <><div><dt>Exposure per layer</dt><dd>{display.format(job.exposure)} s</dd></div>
        <div><dt>Initial exposure</dt><dd>{display.format(job.initialExposure)} s</dd></div></>}
    </dl>}
    {job && <LooseSpots job={job} supports={supports} show={showLayer} />}
    {job && <CostEstimate usage={{ resinMl: job.resinMl, seconds: job.seconds }} projectId={projectId} />}
  </>;
}

function LooseSpots({ job, supports, show }: { job: ResinSummary; supports: boolean; show: (layer: number) => void }) {
  const { total, first } = job.looseSpots;
  if (!total) return <p className="prepare-detail" role="status">No loose spots found. Every part starts on something solid.</p>;
  const layers = [...new Set(first.map(spot => spot.layer))];
  return <div className="resin-loose">
    <p role="alert"><strong>{total === 1 ? "1 part starts" : `${total} parts start`} in mid-air</strong></p>
    <p className="prepare-detail">Resin that hardens with nothing under it can break off and stick to the tank. {supports
      ? "Try turning the model a different way." : "Add supports, or turn the model a different way."}</p>
    <div className="resin-loose-layers">{layers.slice(0, 8).map(layer =>
      <button type="button" key={layer} onClick={() => show(layer)}>Layer {layer}</button>)}</div>
    {(layers.length > 8 || total > first.length) && <p className="prepare-detail">Showing the lowest ones first.</p>}
  </div>;
}

export function ResinLayerPreview({ job, number, setNumber }: { job: ResinSummary; number: number; setNumber: (layer: number) => void }) {
  const [frame, setFrame] = useState<{ layer: number; png?: string }>();
  const [decodeFailed, setDecodeFailed] = useState<number>();
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void window.studio.resinLayer(job.id, number - 1).then(png => {
        if (active) setFrame({ layer: number, png });
      }, () => { if (active) setFrame({ layer: number }); });
    }, resinProfile(job.format).writer === "sl1" ? 0 : 45);
    return () => { active = false; window.clearTimeout(timer); };
  }, [job.id, job.format, number]);
  const current = frame?.layer === number ? frame : undefined;
  const spots = job.looseSpots.first.filter(spot => spot.layer === number);
  const [across, down] = resinProfile(job.format).resolution;
  const failed = (current && !current.png) || decodeFailed === number;
  return <div className="layer-preview resin-layer-preview">
    <div className="layer-head">
      <div><strong>Resin layer preview</strong><small>{display.format(number * job.layerMm)} mm · {resinProfiles[job.format].resolution.join(" × ")} pixels</small></div>
    </div>
    <div className="layer-viewport resin-raster">
      {current?.png && !failed ? <img src={`data:image/png;base64,${current.png}`}
        alt={`${resinProfiles[job.format].printer} exposure mask for layer ${number}`} onError={() => setDecodeFailed(number)} /> :
        <span className="layer-note" role="status">{failed ? "This layer could not be displayed." : "Loading resin layer…"}</span>}
      {current?.png && !failed && spots.length > 0 && <svg viewBox={`0 0 ${across} ${down}`} role="img"
        aria-label={`${spots.length} loose ${spots.length === 1 ? "spot" : "spots"} on this layer`}>
        {spots.map((spot, index) => <circle key={index} cx={spot.x * across} cy={spot.y * down} r={across / 60} />)}
      </svg>}
    </div>
    <div className="layer-controls">
      <label className="layer-slider"><span>Layer <strong>{number} / {job.layers}</strong></span>
        <input type="range" aria-label="Preview resin layer" min={1} max={job.layers} value={number}
          onChange={event => { setDecodeFailed(undefined); setNumber(Number(event.currentTarget.value)); }} /></label>
      <input className="layer-jump" key={number} type="number" aria-label="Go to resin layer"
        min={1} max={job.layers} defaultValue={number} onBlur={event => {
          const next = event.currentTarget.valueAsNumber;
          if (Number.isInteger(next) && next >= 1 && next <= job.layers) { setDecodeFailed(undefined); setNumber(next); }
          else event.currentTarget.value = String(number);
        }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <div className="layer-stepper">
        <button type="button" disabled={number === 1} onClick={() => { setDecodeFailed(undefined); setNumber(number - 1); }} aria-label="Previous resin layer">←</button>
        <button type="button" disabled={number === job.layers} onClick={() => { setDecodeFailed(undefined); setNumber(number + 1); }} aria-label="Next resin layer">→</button>
      </div>
    </div>
  </div>;
}
