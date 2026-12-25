import { useEffect, useRef, useState } from "react";
import type { SliceSummary } from "../print/api";
import { features, travel, type LayerView } from "../print/preview";
import { customBed } from "../print/custom-printer";
import { printers } from "../print/setup";
import { useLevel } from "./level";
import type {} from "../desktop/bridge";

const colors = ["#17624e", "#489074", "#aa642e", "#906334", "#426da0", "#875293",
  "#b36ea5", "#617d3a", "#a04d52", "#53675e", "#627971", "#b85326", "#276aa7"];
const toolColors = ["#126449", "#9c451e", "#416da1", "#875293", "#8a6d1a", "#428283"];
function filamentColor(tool: SliceSummary["materials"][number]) {
  return tool.color && tool.color.toLowerCase() !== "#ffffff" ? tool.color : toolColors[tool.tool % toolColors.length];
}
const onlyTravel = [travel];
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
export function LayerPreview({ job }: { job: SliceSummary }) {
  const channelLabel = job.printer === "mk4smmu3" ? "Slot" : job.printer === "xl2" ? "Tool" : "Filament";
  const [number, setNumber] = useState(1);
  const [path, setPath] = useState<{ number: number; through: boolean; layer?: LayerView; error?: string }>();
  const [through, setThrough] = useState(false);
  const { more } = useLevel();
  const [pickedByMaterial, setByMaterial] = useState(false);
  const [pickedHidden, setHiddenFeatures] = useState<number[]>(onlyTravel);
  // Beginner has no filters, so it always shows the ordinary picture.
  const byMaterial = more && pickedByMaterial, hiddenFeatures = more ? pickedHidden : onlyTravel;
  const [hiddenTools, setHiddenTools] = useState<number[]>([]);
  const [showPlate, setShowPlate] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const printer = job.customPrinter ? { ...customBed(job.customPrinter), offset: [0, 0] as const } : printers[job.printer];
  const diameter = job.customPrinter?.shape === "circle" ? job.customPrinter.width : undefined;
  const currentPath = path?.number === number && path.through === through ? path : undefined;
  const layer = currentPath?.layer;
  const error = currentPath?.error;
  useEffect(() => {
    let active = true;
    const frame = requestAnimationFrame(() => {
      void window.studio.previewLayer(job.id, number - 1, through).then(layer => {
        if (active) setPath({ number, through, layer });
      }, () => {
        if (active) setPath({ number, through, error: "This layer is no longer available. Generate the preview again." });
      });
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [job.id, number, through]);

  function jump(raw: string) {
    const value = Number(raw);
    if (Number.isSafeInteger(value) && value >= 1 && value <= job.layers) setNumber(value);
  }

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const paths = [layer?.context, layer].filter(entry => entry !== undefined);
    function draw() {
      if (!target) return;
      const context = target.getContext("2d");
      if (!context) return;
      const width = target.clientWidth, height = target.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      target.width = Math.max(1, Math.round(width * dpr));
      target.height = Math.max(1, Math.round(height * dpr));
      context.scale(dpr, dpr);
      context.fillStyle = "#f0f0f0";
      context.fillRect(0, 0, width, height);
      const [bedWidth, bedHeight] = printer.bounds;
      const [offsetX, offsetY] = printer.offset;
      let left = 0, right = bedWidth, bottom = 0, top = bedHeight;
      if (layer && !showPlate) {
        left = bottom = Infinity; right = top = -Infinity;
        for (const { segments } of paths) {
          for (let i = 0; i < segments.length; i += 5) {
            if (segments[i + 4] === travel) continue;
            left = Math.min(left, segments[i] + offsetX, segments[i + 2] + offsetX);
            right = Math.max(right, segments[i] + offsetX, segments[i + 2] + offsetX);
            bottom = Math.min(bottom, segments[i + 1] + offsetY, segments[i + 3] + offsetY);
            top = Math.max(top, segments[i + 1] + offsetY, segments[i + 3] + offsetY);
          }
        }
        if (!Number.isFinite(left)) [left, bottom, right, top] = [0, 0, bedWidth, bedHeight];
      }
      const scale = Math.max(0.1, Math.min((width - 72) / Math.max(8, right - left), (height - 62) / Math.max(8, top - bottom)));
      const sx = (x: number) => width / 2 + (x - (left + right) / 2) * scale;
      const sy = (y: number) => height / 2 - (y - (bottom + top) / 2) * scale;
      context.fillStyle = "#e6e6e6";
      context.save();
      context.beginPath();
      if (diameter) context.arc(sx(bedWidth / 2), sy(bedHeight / 2), diameter * scale / 2, 0, 2 * Math.PI);
      else context.rect(sx(0), sy(bedHeight), bedWidth * scale, bedHeight * scale);
      context.fill();
      context.clip();
      const spacing = scale > 12 ? 2 : scale > 4 ? 5 : 10;
      context.strokeStyle = "#cecece";
      context.lineWidth = 1;
      context.beginPath();
      for (let x = 0; x <= bedWidth; x += spacing) {
        if (sx(x) < 0 || sx(x) > width) continue;
        context.moveTo(sx(x), sy(0)); context.lineTo(sx(x), sy(bedHeight));
      }
      for (let y = 0; y <= bedHeight; y += spacing) {
        if (sy(y) < 0 || sy(y) > height) continue;
        context.moveTo(sx(0), sy(y)); context.lineTo(sx(bedWidth), sy(y));
      }
      context.stroke();
      context.restore();
      for (const entry of paths) {
        context.globalAlpha = entry === layer ? 1 : 0.22;
        const { segments, tools } = entry;
        const batches = new Map<string, Path2D>();
        for (let i = 0; i < segments.length; i += 5) {
          const category = segments[i + 4], tool = tools[i / 5];
          if (hiddenFeatures.includes(category) || (category !== travel && hiddenTools.includes(tool))) continue;
          const key = category === travel ? "travel" : byMaterial ? `m${tool}` : `f${category}`;
          let path = batches.get(key);
          if (!path) { path = new Path2D(); batches.set(key, path); }
          path.moveTo(sx(segments[i] + offsetX), sy(segments[i + 1] + offsetY));
          path.lineTo(sx(segments[i + 2] + offsetX), sy(segments[i + 3] + offsetY));
        }
        const travelPath = batches.get("travel");
        if (travelPath) {
          context.strokeStyle = colors[travel];
          context.lineWidth = 0.9;
          context.setLineDash([4, 3]);
          context.stroke(travelPath);
          context.setLineDash([]);
          batches.delete("travel");
        }
        context.lineWidth = Math.min(4, Math.max(1, scale * 0.32));
        for (const [key, path] of batches) {
          const id = Number(key.slice(1));
          const material = job.materials.find(value => value.tool === id);
          context.strokeStyle = key[0] === "m" && material ? filamentColor(material) : colors[id] ?? colors[0];
          context.stroke(path);
        }
      }
    }
    const resize = new ResizeObserver(draw);
    resize.observe(target);
    draw();
    return () => resize.disconnect();
  }, [layer, printer, showPlate, hiddenFeatures, hiddenTools, byMaterial, job.materials]);

  return <div className="layer-preview">
    <div className="layer-head">
      <div><strong>Layer preview</strong><small>{layer ? `Height ${format.format(layer.z)} mm · Thickness ${format.format(layer.thickness)} mm` : "Looking down on the plate"}
        {layer?.context?.sampled ? " · Earlier layers simplified" : ""}</small></div>
      <label><input type="checkbox" checked={showPlate} onChange={event => setShowPlate(event.target.checked)} /> Show full plate</label>
    </div>
    <div className="layer-viewport"><canvas ref={canvas} aria-label={`Toolpaths for layer ${number}`} />
      {layer && layer.changes.length > 0 && <div className="layer-change" role="status">
        {layer.changes.slice(0, 3).map(change => <div key={change.line}>{channelLabel} {change.tool + 1} · line {change.line}</div>)}
        {layer.changes.length > 3 && <div>{layer.changes.length - 3} more changes on this layer</div>}
      </div>}
      {(!layer || error) && <span className="layer-note" role="status">{error ?? "Loading toolpaths…"}</span>}
    </div>
    <div className="layer-controls">
      <label className="layer-slider"><span>Layer <strong>{number} / {job.layers}</strong></span>
        <input type="range" aria-label="Preview layer" min={1} max={job.layers} value={number}
          onChange={event => setNumber(Number(event.target.value))} /></label>
      <input className="layer-jump" key={number} type="number" aria-label="Go to layer"
        min={1} max={job.layers} defaultValue={number}
        onBlur={event => { jump(event.currentTarget.value); event.currentTarget.value = String(number); }}
        onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <div className="layer-stepper">
        <button type="button" disabled={number === 1} onClick={() => setNumber(number - 1)} aria-label="Previous layer">←</button>
        <button type="button" disabled={number === job.layers} onClick={() => setNumber(number + 1)} aria-label="Next layer">→</button>
      </div>
    </div>
    <div>
      <div className="layer-display">
        <label>Layers <select aria-label="Visible layer range" value={through ? "through" : "one"}
          onChange={event => setThrough(event.currentTarget.value === "through")}>
          <option value="one">Only this layer</option><option value="through">Up to this layer</option>
        </select></label>
        {more && <label>Colour by <select aria-label="Colour toolpaths by" value={byMaterial ? "material" : "feature"}
          onChange={event => setByMaterial(event.currentTarget.value === "material")}>
          <option value="feature">Feature</option><option value="material">Filament</option>
        </select></label>}
        {(more || job.partial) && (job.findings.length > 0 || job.omittedFindings > 0) && <details className="layer-findings">
          <summary>G-code details</summary>
          <div className="finding-list">
            <p>Commands outside the model preview stay in the G-code. A command marked “Partial toolpath” can hide or change printed paths.</p>
            {[...job.findings].sort((a, b) => Number(b.effect === "partial-toolpath") - Number(a.effect === "partial-toolpath"))
              .map((finding, index) => <div className="command-finding" key={index}>
                <strong>{finding.command} · {finding.effect === "partial-toolpath" ? "Partial toolpath" : "Outside toolpath"}</strong>
                <span>Line {finding.line}{finding.count > 1 ? ` · First of ${finding.count}` : ""}</span>
                <span>{finding.explanation}</span>
                {finding.layer !== undefined && <button type="button" onClick={() => setNumber(finding.layer!)}>
                  Show layer {finding.layer}
                </button>}
              </div>)}
            {job.omittedFindings > 0 && <p>{job.omittedFindings} more occurrences omitted.</p>}
          </div>
        </details>}
      </div>
      {more && <div className="layer-legend" aria-label="Path filters">
        {features.map((label, index) => <label key={label}>
          <input type="checkbox" checked={!hiddenFeatures.includes(index)}
            onChange={event => setHiddenFeatures(event.currentTarget.checked
              ? hiddenFeatures.filter(value => value !== index) : [...hiddenFeatures, index])} />
          {!byMaterial && <i className="swatch" style={{ background: colors[index] }} />}
          {label}
        </label>)}
      </div>}
      {byMaterial && <div className="layer-legend" aria-label="Logical filament filters">
        {job.materials.map(material => <label key={material.tool}>
          <input type="checkbox" checked={!hiddenTools.includes(material.tool)}
            onChange={event => setHiddenTools(event.currentTarget.checked
              ? hiddenTools.filter(value => value !== material.tool) : [...hiddenTools, material.tool])} />
          <i className="swatch" style={{ background: filamentColor(material) }} /> {channelLabel} {material.tool + 1}
        </label>)}
      </div>}
    </div>
  </div>;
}
