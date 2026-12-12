import { useEffect, useRef, useState } from "react";
import { defaultSweep, maxSweepCoordinate, maxSweepPoints, sweepBounds, sweepIssue, sweepStations, type Sweep } from "../create/sweep";
import type { Point2 } from "../create/sketch";
import { NumericField } from "./numeric-field";

function PathPreview({ sweep, valid, selected }: { sweep: Sweep; valid: boolean; selected: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const width = 460, height = 300, padding = 28;
    const { path } = sweep;
    const xs = path.map(point => point[0]), ys = path.map(point => point[1]);
    const margin = Math.max(5, sweep.width / 2);
    const left = Math.min(...xs) - margin, bottom = Math.min(...ys) - margin;
    const scale = Math.min((width - 2 * padding) / (Math.max(...xs) + margin - left),
      (height - 2 * padding) / (Math.max(...ys) + margin - bottom));
    const pixel = ([x, y]: Point2) => [padding + (x - left) * scale, height - padding - (y - bottom) * scale] as const;
    function drawPath(points: Point2[]) {
      if (!ctx || !points.length) return;
      ctx.beginPath(); ctx.moveTo(...pixel(points[0]));
      points.slice(1).forEach(point => ctx.lineTo(...pixel(point)));
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = "#f5f5f5"; ctx.fillRect(0, 0, width, height);
    if (valid) {
      const stations = sweepStations(sweep);
      const side = ({ point, normal }: typeof stations[number], factor: number): Point2 =>
        [point[0] + normal[0] * factor, point[1] + normal[1] * factor];
      drawPath([...stations.map(station => side(station, sweep.width / 2)),
        ...[...stations].reverse().map(station => side(station, -sweep.width / 2))]);
      ctx.closePath();
      ctx.fillStyle = "#bdbdbd"; ctx.fill();
      ctx.strokeStyle = "#4a4a4a"; ctx.stroke();
      drawPath(stations.map(station => station.point));
      ctx.strokeStyle = "#4a4a4a"; ctx.stroke();
    }
    drawPath(path);
    ctx.setLineDash([4, 5]); ctx.strokeStyle = "#868686"; ctx.stroke(); ctx.setLineDash([]);
    ctx.font = "12px system-ui";
    path.forEach((point, i) => {
      const [x, y] = pixel(point);
      ctx.beginPath(); ctx.arc(x, y, i === selected ? 5 : 3, 0, 2 * Math.PI);
      ctx.fillStyle = i === selected ? "#a0522e" : "#3d3d3d"; ctx.fill();
      ctx.fillText(String(i + 1), x + 7, y - 7);
    });
  }, [sweep, valid, selected]);
  return <canvas ref={canvas} width={920} height={600} style={{ cursor: "default" }}
    aria-label="Top view of the sweep path and part footprint" />;
}

export function SweepEditor({ initial, editing, apply, close }: {
  initial: Sweep; editing: boolean; apply: (sweep: Sweep) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initial);
  const [selected, setSelected] = useState(0);
  const [fieldIssue, setFieldIssue] = useState(false);
  const { path, profile } = draft;
  const issue = sweepIssue(draft);
  const dimensions = !issue && sweepBounds(draft).size.map(value => Number(value.toFixed(2))).join(" × ");
  useEffect(() => { dialog.current?.showModal(); }, []);

  function change(next: Partial<Sweep>) {
    setFieldIssue(false);
    setDraft(previous => ({ ...previous, ...next }));
  }
  function changePoint(axis: number, value: number) {
    change({ path: path.map((point, i) => i === selected ?
      axis === 0 ? [value, point[1]] : [point[0], value] : point) });
  }
  function choosePath(next: Point2[]) {
    change({ path: next });
    setSelected(0);
  }
  function insert() {
    const current = path[selected], next = path[selected + 1];
    const point: Point2 = next ? [(current[0] + next[0]) / 2, (current[1] + next[1]) / 2]
      : [Math.max(-maxSweepCoordinate, Math.min(maxSweepCoordinate, current[0] + 20)), current[1]];
    change({ path: [...path.slice(0, selected + 1), point, ...path.slice(selected + 1)] });
    setSelected(selected + 1);
  }
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="sweep-heading"
    onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="sweep-heading">{editing ? "Edit sweep" : "Sweep a profile"}</h2>
      {dimensions && <span>{dimensions} mm</span>}</header>
    <div className="sketch-editor">
      <div className="sketch-preview"><PathPreview sweep={draft} valid={!issue} selected={selected} />
        <p>The numbered points define the path on the workplane. The profile follows the rounded bends.</p></div>
      <div className="sketch-controls">
        <label className="print-field">Cross-section<select value={profile} onChange={event => {
          const next = event.currentTarget.value as Sweep["profile"];
          change({ profile: next, height: next === "circle" ? draft.width : draft.height });
        }}><option value="circle">Circle</option><option value="rectangle">Rectangle</option></select></label>
        <div className="sketch-fields">
          <NumericField label={profile === "circle" ? "Diameter" : "Width"} quantity="length" min={0.5} max={100}
            value={draft.width} onCommit={width => change(profile === "circle" ? { width, height: width } : { width })} />
          {profile === "rectangle" && <NumericField label="Height" quantity="length" min={0.5} max={100}
            value={draft.height} onCommit={height => change({ height })} />}
          <NumericField label="Wall thickness (0 for solid)" quantity="length" min={0} max={49}
            value={draft.wall} onCommit={wall => change({ wall })} />
          {path.length > 2 && <NumericField label="Bend radius" quantity="length" min={0.5} max={200}
            value={draft.radius} onCommit={radius => change({ radius })} />}
        </div>
        <fieldset><legend>Path points</legend>
          <div className="sketch-buttons">
            <button type="button" onClick={() => choosePath([[0, 0], [48, 0]])}>Straight path</button>
            <button type="button" onClick={() => choosePath(defaultSweep().path)}>Elbow path</button>
          </div>
          <label className="print-field">Point<select value={selected} onChange={event => setSelected(Number(event.currentTarget.value))}>
            {path.map((_, i) => <option key={i} value={i}>Point {i + 1}</option>)}
          </select></label>
          <div className="sketch-fields" key={selected}>
            <NumericField label="Point X" quantity="length" min={-maxSweepCoordinate} max={maxSweepCoordinate}
              value={path[selected][0]} onCommit={value => changePoint(0, value)} />
            <NumericField label="Point Y" quantity="length" min={-maxSweepCoordinate} max={maxSweepCoordinate}
              value={path[selected][1]} onCommit={value => changePoint(1, value)} />
          </div>
          <div className="sketch-buttons">
            <button type="button" disabled={path.length >= maxSweepPoints} onClick={insert}>Insert point</button>
            <button type="button" disabled={path.length <= 2} onClick={() => {
              change({ path: path.filter((_, i) => i !== selected) });
              setSelected(Math.min(selected, path.length - 2));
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
      }}>{editing ? "Apply sweep changes" : "Sweep profile"}</button></div>
  </dialog>;
}
