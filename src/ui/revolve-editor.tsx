import { useEffect, useRef, useState } from "react";
import { defaultRevolve, maxRadius, minSweep, revolveBounds, revolveIssue, type Revolve } from "../create/revolve";
import { maxSketchPoints, maxSketchSize, type Point2 } from "../create/sketch";
import { NumericField } from "./numeric-field";

const width = 440, height = 330, margin = 34;

function RadialProfile({ points, selected }: { points: Point2[]; selected: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const scale = Math.min((width - margin * 2) / Math.max(10, ...points.map(p => p[0])),
      (height - margin * 2) / Math.max(10, ...points.map(p => p[1])));
    const pixel = ([radius, z]: Point2) => [margin + radius * scale, height - margin - z * scale] as const;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = "#f5f5f5";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#858585";
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(margin, 12);
    ctx.lineTo(margin, height - margin);
    ctx.lineTo(width - 12, height - margin);
    ctx.stroke();
    ctx.setLineDash([]);
    if (points.length) {
      ctx.beginPath();
      ctx.moveTo(...pixel(points[0]));
      points.slice(1).forEach(point => ctx.lineTo(...pixel(point)));
      ctx.closePath();
      ctx.fillStyle = "#bdbdbd"; ctx.fill();
      ctx.strokeStyle = "#4a4a4a"; ctx.stroke();
      points.forEach((point, index) => {
        const [x, y] = pixel(point);
        ctx.fillStyle = index === selected ? "#a0522e" : "#3d3d3d";
        ctx.beginPath(); ctx.arc(x, y, index === selected ? 5 : 3, 0, Math.PI * 2); ctx.fill();
        ctx.font = "12px system-ui"; ctx.fillText(String(index + 1), x + 7, y - 6);
      });
    }
    ctx.fillStyle = "#454545";
    ctx.font = "12px system-ui";
    ctx.fillText("Axis", margin - 25, 22);
    ctx.fillText("Radius (mm)", width - 89, height - 12);
  }, [points, selected]);
  return <canvas ref={canvas} width={width * 2} height={height * 2} style={{ cursor: "default" }}
    aria-label="Side profile showing the vertical axis and radial coordinates" />;
}

export function RevolveEditor({ initial, editing, apply, close }: {
  initial: Revolve; editing: boolean; apply: (revolve: Revolve) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initial);
  const [selected, setSelected] = useState(0);
  const [fieldIssue, setFieldIssue] = useState(false);
  const { profile } = draft;
  const point = profile[selected];
  const issue = revolveIssue(draft);
  const dimensions = !issue && revolveBounds(draft).size.map(value => Number(value.toFixed(2))).join(" × ");
  useEffect(() => { dialog.current?.showModal(); }, []);
  function changePoint(axis: number, value: number) {
    setFieldIssue(false);
    setDraft(previous => ({ ...previous, profile: previous.profile.map((item, i) => {
      if (i !== selected) return item;
      return axis === 0 ? [value, item[1]] : [item[0], value];
    }) }));
  }
  function replaceProfile(profile: Point2[]) {
    setDraft(previous => ({ ...previous, profile }));
    setSelected(0);
  }
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="revolve-heading"
    onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="revolve-heading">{editing ? "Edit revolved profile" : "Revolve a profile"}</h2>
      {dimensions && <span>{dimensions} mm</span>}</header>
    <div className="sketch-editor">
      <div className="sketch-preview"><RadialProfile points={profile} selected={selected} />
        <p>The numbered side profile turns around the vertical axis. Keep the profile clear of the axis to leave a centre hole.</p>
      </div>
      <div className="sketch-controls">
        <div className="sketch-buttons">
          <button type="button" onClick={() => replaceProfile(defaultRevolve().profile)}>Bushing profile</button>
          <button type="button" onClick={() => replaceProfile([[0, 0], [20, 0], [15, 18], [0, 18]])}>Solid profile</button>
        </div>
        <NumericField label="Sweep angle" quantity="angle" min={minSweep} max={360} integer value={draft.sweep}
          onCommit={sweep => {
            setFieldIssue(false);
            setDraft(previous => sweep === 360 ? { ...previous, sweep } : { profile: previous.profile, sweep });
          }} />
        {draft.segments !== undefined && <NumericField label="Segments" min={3} max={96} integer value={draft.segments}
          onCommit={segments => setDraft(previous => ({ ...previous, segments }))} />}
        <fieldset><legend>Profile coordinates</legend>
          <label className="print-field">Point<select value={selected} onChange={event => setSelected(Number(event.currentTarget.value))}>
            {profile.map((_, i) => <option key={i} value={i}>Point {i + 1}</option>)}
          </select></label>
          <div className="sketch-fields" key={selected}>
            <NumericField label="Radius" quantity="length" min={0} max={maxRadius} value={point[0]} onCommit={value => changePoint(0, value)} />
            <NumericField label="Height" quantity="length" min={0} max={maxSketchSize} value={point[1]} onCommit={value => changePoint(1, value)} />
          </div>
          <div className="sketch-buttons">
            <button type="button" disabled={profile.length >= maxSketchPoints} onClick={() => {
              const next = profile[(selected + 1) % profile.length];
              const inserted: Point2 = [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2];
              setDraft(previous => ({ ...previous, profile: [...profile.slice(0, selected + 1), inserted, ...profile.slice(selected + 1)] }));
              setSelected(selected + 1);
            }}>Insert point</button>
            <button type="button" disabled={profile.length <= 3} onClick={() => {
              setDraft(previous => ({ ...previous, profile: profile.filter((_, i) => i !== selected) }));
              setSelected(Math.min(selected, profile.length - 2));
            }}>Delete point</button>
          </div>
        </fieldset>
      </div>
    </div>
    {(issue || fieldIssue) && <p className="sketch-issue" role="status">{issue ?? "Correct the highlighted values first."}</p>}
    <div className="dialog-buttons"><button type="button" onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={Boolean(issue)} onClick={() => {
        if (dialog.current?.querySelector('[aria-invalid="true"]')) setFieldIssue(true);
        else apply(draft);
      }}>{editing ? "Apply revolve changes" : "Revolve profile"}</button></div>
  </dialog>;
}
