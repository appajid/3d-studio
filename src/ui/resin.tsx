import { CostEstimate } from "./cost-estimate";
import { useEffect, useState } from "react";
import type { EngineStatus } from "../print/api";
import { useLevel } from "./level";
import { resinProfiles, type ResinFormat, type ResinSummary } from "../print/resin";

const display = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export function ResinOptions({ format, select, supports, change, disabled }: {
  format: ResinFormat; select: (format: ResinFormat) => void; supports: boolean; change: (value: boolean) => void; disabled: boolean;
}) {
  const profile = resinProfiles[format];
  return <>
    <div className="panel-kicker">Print Studio</div>
    <h1>Resin printing</h1>
    <label className="print-field">Resin printer
      <select value={format} disabled={disabled} onChange={event => select(event.target.value as ResinFormat)}>
        {Object.entries(resinProfiles).map(([key, option]) => <option key={key} value={key}>
          {option.printer}{key === "pwmo" ? " (original)" : ""}
        </option>)}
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
  </>;
}

export function ResinReview({ format, engine, issue, checking, slicing, job, disabled, configure, prepare, slice, cancel, save, projectId }: {
  projectId: string; format: ResinFormat; engine?: EngineStatus; issue?: string; checking: boolean; slicing: boolean; disabled: boolean; job?: ResinSummary;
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
    <p className="prepare-detail">This workflow exports a local .{format} file.</p>
    {checking ? <p role="status">Checking build plate fit…</p> : issue ? <p role="status">{issue}</p> : null}
    <button type="button" disabled={disabled} onClick={prepare}>Open resin build space in Arrange</button>
    <div className="resin-actions">
      {slicing ? <button type="button" onClick={cancel}>{more ? "Cancel slicing" : "Stop"}</button> :
        <button type="button" className="primary" disabled={disabled || checking || !!issue || !engine?.ready} onClick={slice}>{more ? "Slice resin plate" : "Prepare my print"}</button>}
      {job && <button type="button" disabled={disabled} onClick={save}>{more ? `Export .${format}` : "Save print file"}</button>}
    </div>
    {job && <dl className="resin-specs">
      <div><dt>Layers</dt><dd>{job.layers}</dd></div>
      <div><dt>Estimated time</dt><dd>{estimate}</dd></div>
      <div><dt>Estimated resin</dt><dd>{display.format(job.resinMl)} mL</dd></div>
      {more && <><div><dt>Exposure per layer</dt><dd>{display.format(job.exposure)} s</dd></div>
        <div><dt>Initial exposure</dt><dd>{display.format(job.initialExposure)} s</dd></div></>}
    </dl>}
    {job && <CostEstimate usage={{ resinMl: job.resinMl, seconds: job.seconds }} projectId={projectId} />}
  </>;
}

export function ResinLayerPreview({ job }: { job: ResinSummary }) {
  const [number, setNumber] = useState(1);
  const [frame, setFrame] = useState<{ layer: number; png?: string }>();
  const [decodeFailed, setDecodeFailed] = useState<number>();
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void window.studio.resinLayer(job.id, number - 1).then(png => {
        if (active) setFrame({ layer: number, png });
      }, () => { if (active) setFrame({ layer: number }); });
    }, job.format === "pwmo" ? 45 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [job.id, job.format, number]);
  const current = frame?.layer === number ? frame : undefined;
  const failed = (current && !current.png) || decodeFailed === number;
  return <div className="layer-preview resin-layer-preview">
    <div className="layer-head">
      <div><strong>Resin layer preview</strong><small>{display.format(number * job.layerMm)} mm · {resinProfiles[job.format].resolution.join(" × ")} pixels</small></div>
    </div>
    <div className="layer-viewport resin-raster">
      {current?.png && !failed ? <img src={`data:image/png;base64,${current.png}`}
        alt={`${resinProfiles[job.format].printer} exposure mask for layer ${number}`} onError={() => setDecodeFailed(number)} /> :
        <span className="layer-note" role="status">{failed ? "This layer could not be displayed." : "Loading resin layer…"}</span>}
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
