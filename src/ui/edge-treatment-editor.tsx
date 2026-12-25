import { useEffect, useRef, useState } from "react";
import { defaultEdgeTreatment, edgeAxes, edgeChoices, edgeSection, edgeTreatmentIssue, minEdgeSize,
  treatedSection, type EdgePrimitive, type EdgeTreatment } from "../create/edge-treatment";
import type { Point2 } from "../create/sketch";
import { useLevel } from "./level";
import { NumericField } from "./numeric-field";

function EdgeSectionPreview({ source, treatment, valid }: { source: EdgePrimitive; treatment: EdgeTreatment; valid: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const corners = edgeSection(source, treatment.axis);
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    const extentX = Math.max(...xs) - Math.min(...xs), extentY = Math.max(...ys) - Math.min(...ys);
    const scale = Math.min(330 / extentX, 200 / extentY);
    const pixel = ([x, y]: Point2) => [225 + (x - Math.min(...xs) - extentX / 2) * scale,
      135 - (y - Math.min(...ys) - extentY / 2) * scale] as const;
    function draw(points: Point2[]) {
      if (!ctx) return;
      ctx.beginPath();
      ctx.moveTo(...pixel(points[0]));
      points.slice(1).forEach(point => ctx.lineTo(...pixel(point)));
      ctx.closePath();
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = "#f5f5f5"; ctx.fillRect(0, 0, 450, 265);
    if (valid) {
      draw(treatedSection(source, treatment));
      ctx.fillStyle = "#bdbdbd"; ctx.fill();
      ctx.strokeStyle = "#4a4a4a"; ctx.lineWidth = 2; ctx.stroke();
    }
    draw(corners);
    ctx.lineWidth = 1; ctx.strokeStyle = "#8e8e8e"; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = "13px system-ui";
    edgeChoices(source.primitive, treatment.axis).forEach(({ id }) => {
      const [x, y] = pixel(corners[id]);
      ctx.fillStyle = treatment.edges.includes(id) ? "#a0522e" : "#626262";
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(String(id + 1), x + (id === 0 || id === 3 ? -16 : 9), y + 4);
    });
  }, [source, treatment, valid]);
  return <canvas ref={canvas} width={900} height={530} style={{ cursor: "default" }}
    aria-label="Cross-section with numbered edges and a preview of the treatment" />;
}

export function EdgeTreatmentEditor({ source, scaled, apply, close }: {
  source: EdgePrimitive; scaled: boolean;
  apply: (source: EdgePrimitive) => void; close: () => void;
}) {
  const { more } = useLevel();
  const dialog = useRef<HTMLDialogElement>(null);
  const [treatment, setTreatment] = useState<EdgeTreatment>(source.edgeTreatment ??
    { ...defaultEdgeTreatment(source), ...(more ? {} : { mode: "fillet" as const }) });
  const [bore, setBore] = useState(source.parameters.borePercent ?? 60);
  const [fieldIssue, setFieldIssue] = useState(false);
  const withBore: EdgePrimitive = source.primitive === "tube"
    ? { ...source, parameters: { ...source.parameters, borePercent: bore } } : source;
  const issue = edgeTreatmentIssue(withBore, treatment);
  useEffect(() => { dialog.current?.showModal(); }, []);
  function change(next: Partial<EdgeTreatment>) {
    setFieldIssue(false);
    setTreatment(previous => ({ ...previous, ...next }));
  }
  function remove() {
    const { edgeTreatment, ...plain } = source;
    apply(plain);
  }
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="treatment-heading"
    onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="treatment-heading">{more ? "Edge treatment" : "Round the edges"}</h2></header>
    <div className="sketch-editor">
      <div className="sketch-preview"><EdgeSectionPreview source={withBore} treatment={treatment} valid={!issue} />
        <p>{source.primitive === "box" ? !more ? "This is the box seen end-on. The numbers match the corners in the list." : "View along the chosen edge direction to select the corners."
          : "The side profile shows the top and bottom rims. Inner rims face the bore."}</p>
        {scaled && <p>Dimensions in this editor apply before the object's current scaling.</p>}
      </div>
      <div className="sketch-controls">
        <label className="print-field">{more ? "Treatment" : "Style"}<select value={treatment.mode}
          onChange={event => change({ mode: event.currentTarget.value as EdgeTreatment["mode"] })}>
          <option value="chamfer">{more ? "Chamfer" : "Slanted"}</option><option value="fillet">{more ? "Fillet" : "Rounded"}</option>
        </select></label>
        {source.primitive === "box" && <label className="print-field">{more ? "Edge direction" : "Which edges?"}<select value={treatment.axis}
          onChange={event => change({ axis: Number(event.currentTarget.value) as 0 | 1 | 2 })}>
          {edgeAxes.map((axis, i) => <option key={axis} value={i}>{more ? `Parallel to ${axis}` : ["Left to right", "Front to back", "Upright"][i]}</option>)}
        </select></label>}
        <NumericField label={!more ? "How much (mm)" : treatment.mode === "fillet" ? "Fillet radius" : "Chamfer setback"} quantity="length"
          min={minEdgeSize} max={1000} value={treatment.sizeMm} onCommit={sizeMm => change({ sizeMm })} />
        {source.primitive === "tube" && <NumericField label="Opening width (%)" integer min={10} max={90} value={bore}
          onCommit={value => { setFieldIssue(false); setBore(value); }} />}
        <fieldset><legend>{more ? "Edges" : "Corners to change"}</legend>
          {edgeChoices(source.primitive, treatment.axis).map(({ id, label }) =>
            <label className="design-proportions" key={id}><input type="checkbox" checked={treatment.edges.includes(id)}
              onChange={event => change({ edges: event.currentTarget.checked ? [...treatment.edges, id].sort((a, b) => a - b)
                : treatment.edges.filter(edge => edge !== id) })} /> {!more && source.primitive === "box" ? `Corner ${id + 1}` : `${id + 1}. ${label}`}</label>)}
        </fieldset>
      </div>
    </div>
    {(issue || fieldIssue) && <p className="sketch-issue" role="status">{issue ?? "Correct the highlighted values first."}</p>}
    <div className="dialog-buttons">
      {source.edgeTreatment && <button type="button" onClick={remove}>{more ? "Remove treatment" : "Make it sharp again"}</button>}
      <button type="button" onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={Boolean(issue)} onClick={() => {
        if (dialog.current?.querySelector('[aria-invalid="true"]')) setFieldIssue(true);
        else apply({ ...withBore, edgeTreatment: treatment });
      }}>{more ? "Apply edge treatment" : "Apply"}</button>
    </div>
  </dialog>;
}
