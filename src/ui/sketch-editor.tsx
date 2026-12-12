import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { cutoutPoints, freehandOutline, maxFreehandPoints, maxFreehandSamples, maxSketchCutouts, maxSketchPoints, maxSketchSize, minSketchSize, outlinePoints, sketchIssue,
  type Point2, type Sketch, type SketchCutout, type SketchOutline } from "../create/sketch";
import { NumericField } from "./numeric-field";

const viewWidth = 560, viewHeight = 420, margin = 34;
type Frame = { scale: number; step: number; maxX: number; maxY: number };
function sketchFrame(outline: SketchOutline): Frame {
  const points = outlinePoints(outline);
  const width = Math.max(40, ...points.map(point => point[0]));
  const height = Math.max(30, ...points.map(point => point[1]));
  const step = Math.max(1, 5 * Math.ceil(Math.max(width, height) / 75));
  const scale = Math.min((viewWidth - margin * 2) / (width + step), (viewHeight - margin * 2) / (height + step));
  return { scale, step, maxX: (viewWidth - margin * 2) / scale, maxY: (viewHeight - margin * 2) / scale };
}
function sketchPixel([x, y]: Point2, frame: Frame): Point2 {
  return [margin + x * frame.scale, viewHeight - margin - y * frame.scale];
}

function SketchCanvas({ sketch, activeCutout, pick, draft, frame, addStroke }: {
  sketch: Sketch; activeCutout: number | null; pick: (point: Point2) => void; draft: Point2[] | null;
  frame: Frame; addStroke: (points: Point2[]) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<{ id: number; points: Point2[] }>(undefined);
  const [live, setLive] = useState<Point2[]>([]);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = "#f5f5f5";
    ctx.fillRect(0, 0, viewWidth, viewHeight);
    const path = (points: Point2[], close = false) => {
      points.forEach((point, i) => {
        const [x, y] = sketchPixel(point, frame);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (close && points.length > 2) ctx.closePath();
    };
    for (let x = 0; x <= frame.maxX; x += frame.step) {
      ctx.beginPath(); path([[x, 0], [x, frame.maxY]]);
      ctx.strokeStyle = x === 0 ? "#858585" : "#d8d8d8"; ctx.stroke();
    }
    for (let y = 0; y <= frame.maxY; y += frame.step) {
      ctx.beginPath(); path([[0, y], [frame.maxX, y]]);
      ctx.strokeStyle = y === 0 ? "#858585" : "#d8d8d8"; ctx.stroke();
    }
    const outer = draft === null ? outlinePoints(sketch.outline) : [];
    ctx.beginPath();
    path(outer, true);
    sketch.cutouts.forEach(cutout => path(cutoutPoints(cutout), true));
    ctx.fillStyle = "#bdbdbd"; ctx.fill("evenodd");
    ctx.strokeStyle = "#4a4a4a"; ctx.lineWidth = 1.8; ctx.stroke();
    if (activeCutout !== null && sketch.cutouts[activeCutout]) {
      ctx.beginPath(); path(cutoutPoints(sketch.cutouts[activeCutout]), true);
      ctx.strokeStyle = "#a0522e"; ctx.lineWidth = 2.5; ctx.stroke();
    }
    if ("points" in sketch.outline && draft === null) outer.forEach((point, i) => {
      const [x, y] = sketchPixel(point, frame);
      ctx.fillStyle = "#3d3d3d"; ctx.beginPath(); ctx.arc(x, y, 3, 0, 2 * Math.PI); ctx.fill();
      if (sketch.outline.kind === "polygon") ctx.fillText(String(i + 1), x + 6, y - 6);
    });
    if (draft !== null) {
      ctx.beginPath();
      path([...draft, ...live]);
      ctx.strokeStyle = "#3e48a5"; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.fillStyle = "#454545"; ctx.font = "12px system-ui"; ctx.textAlign = "left";
    ctx.fillText("0", margin - 14, viewHeight - margin + 15);
    ctx.fillText("X", viewWidth - margin + 7, viewHeight - margin + 4);
    ctx.fillText("Y", margin - 4, margin - 8);
    ctx.fillText(`Grid ${frame.step} mm`, viewWidth - 100, viewHeight - 10);
  }, [sketch, activeCutout, frame, draft, live]);

  function coordinates(clientX: number, clientY: number, rect: DOMRect): Point2 {
    return [((clientX - rect.left) * viewWidth / rect.width - margin) / frame.scale,
      (viewHeight - margin - (clientY - rect.top) * viewHeight / rect.height) / frame.scale];
  }
  const bounded = (point: Point2): Point2 => [
    Math.max(0, Math.min(maxSketchSize, frame.maxX, point[0])),
    Math.max(0, Math.min(maxSketchSize, frame.maxY, point[1])),
  ];
  function down(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || pointer.current) return;
    const [x, y] = coordinates(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    if (x < -0.5 || x > frame.maxX || y < -0.5 || y > frame.maxY) return;
    if (draft === null) {
      pick([Math.max(0, Math.min(maxSketchSize, Math.round(x))), Math.max(0, Math.min(maxSketchSize, Math.round(y)))]);
    } else if (draft.length < maxFreehandSamples) {
      event.currentTarget.setPointerCapture(event.pointerId);
      const points = [bounded([x, y])];
      pointer.current = { id: event.pointerId, points };
      setLive(points);
    }
  }
  function sample(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = pointer.current;
    if (draft === null || !stroke || stroke.id !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const { clientX, clientY } of samples.length ? samples : [event]) {
      if (draft.length + stroke.points.length >= maxFreehandSamples) break;
      const point = bounded(coordinates(clientX, clientY, rect));
      const last = stroke.points.at(-1)!;
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) * frame.scale >= 0.9) stroke.points.push(point);
    }
    setLive([...stroke.points]);
  }
  function finish(event: PointerEvent<HTMLCanvasElement>, cancelled: boolean) {
    const stroke = pointer.current;
    if (!stroke || stroke.id !== event.pointerId) return;
    if (!cancelled) {
      sample(event);
      addStroke(stroke.points);
    }
    pointer.current = undefined;
    setLive([]);
  }
  return <canvas ref={canvas} width={viewWidth * 2} height={viewHeight * 2}
    className={draft !== null ? "freehand-canvas" : undefined}
    aria-label={draft !== null ? "Freehand drawing on an XY workplane in millimetres" : "Sketch preview on an XY workplane in millimetres"}
    onPointerDown={down} onPointerMove={sample} onPointerUp={event => finish(event, false)}
    onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)} />;
}

export function SketchEditor({ initial, plane, editing, apply, close }: {
  initial: Sketch; plane: string; editing: boolean; apply: (sketch: Sketch) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sketch, setSketch] = useState(initial);
  const [pointIndex, setPointIndex] = useState(0);
  const [activeCutout, setActiveCutout] = useState<number | null>(null);
  const [cutoutPointIndex, setCutoutPointIndex] = useState(0);
  const [submitIssue, setSubmitIssue] = useState("");
  const [strokes, setStrokes] = useState<Point2[][] | null>(
    initial.outline.kind === "freehand" && !initial.outline.points.length ? [] : null);
  const [drawIssue, setDrawIssue] = useState("");
  const draft = useMemo(() => strokes?.flat() ?? null, [strokes]);
  const { outline, cutouts } = sketch;
  const frame = useMemo(() => sketchFrame(outline), [outline]);
  const issue = draft === null ? sketchIssue(sketch) : drawIssue;
  const cutter = activeCutout !== null ? cutouts[activeCutout] : undefined;
  useEffect(() => { dialog.current?.showModal(); }, []);
  const changeOutline = (next: SketchOutline) => setSketch(old => ({ ...old, outline: next }));
  const replaceCutout = (index: number, next: SketchCutout) => setSketch(old => ({ ...old,
    cutouts: old.cutouts.map((hole, i) => i === index ? next : hole) }));
  function chooseOutline(kind: SketchOutline["kind"]) {
    if (kind === "svg") return;
    setPointIndex(0);
    setActiveCutout(null);
    setDrawIssue("");
    setStrokes(kind === "freehand" ? [] : null);
    if (kind === "polygon" || kind === "freehand") { changeOutline({ kind, points: [] }); return; }
    if (kind === "circle") { changeOutline({ kind, diameter: outline.kind === "circle" ? outline.diameter : 20 }); return; }
    const width = "points" in outline ? 60 : outline.kind === "circle" ? outline.diameter : outline.width;
    const length = "points" in outline ? 40 : outline.kind === "circle" ? outline.diameter : outline.length;
    changeOutline(kind === "rectangle" ? { kind, width, length }
      : { kind, width, length, legX: Math.max(minSketchSize, Math.min(20, width / 2)),
        legY: Math.max(minSketchSize, Math.min(18, length / 2)) });
  }
  const pointLimit = outline.kind === "polygon" ? maxSketchPoints : maxFreehandPoints;
  function undoStroke() {
    setStrokes(previous => previous?.slice(0, -1) ?? null);
    setDrawIssue("");
  }
  function closeOutline() {
    if (!draft) return;
    try {
      changeOutline(freehandOutline(draft, 1.25 / frame.scale));
      setStrokes(null);
      setDrawIssue("");
      setPointIndex(0);
    } catch (error) {
      setDrawIssue(error instanceof Error ? error.message : "The outline could not be closed.");
    }
  }
  function addPoint(point: Point2) {
    if (!("points" in outline) || outline.points.length >= pointLimit) return;
    changeOutline({ ...outline, points: [...outline.points, point] });
    setPointIndex(outline.points.length);
  }
  function addCutout(kind: "circle" | "rectangle") {
    if (cutouts.length >= maxSketchCutouts) return;
    const points = outlinePoints(outline);
    const center: Point2 = points.length ? [Math.min(...points.map(p => p[0])) + 9,
      Math.min(...points.map(p => p[1])) + 9] : [9, 9];
    const next: SketchCutout = kind === "circle" ? { kind, center, diameter: 6 } : { kind, center, width: 8, length: 5 };
    setSketch(old => ({ ...old, cutouts: [...old.cutouts, next] }));
    setActiveCutout(cutouts.length);
  }
  const dimension = (label: string, value: number, onCommit: (value: number) => void, min = minSketchSize) =>
    <NumericField label={label} value={value} quantity="length" min={min} max={maxSketchSize} onCommit={onCommit} />;
  const pointFields = (prefix: string, point: Point2, update: (point: Point2) => void) =>
    <div className="sketch-fields">{dimension(`${prefix} X`, point[0], x => update([x, point[1]]), 0)}
      {dimension(`${prefix} Y`, point[1], y => update([point[0], y]), 0)}</div>;

  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="sketch-heading" onCancel={event => { event.preventDefault(); close(); }}
    onKeyDown={event => {
      event.stopPropagation();
      if (draft !== null && (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "z" &&
          !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        undoStroke();
      }
    }}>
    <header><h2 id="sketch-heading">{editing ? "Edit sketch and extrusion" : "Sketch and extrude"}</h2>
      <span>{plane} · mm</span></header>
    <div className="sketch-editor">
      <div className="sketch-preview">
        <SketchCanvas sketch={sketch} activeCutout={activeCutout} frame={frame} draft={draft}
          addStroke={points => {
            setDrawIssue("");
            setStrokes(previous => previous ? [...previous, points] : null);
          }} pick={point => {
          if (cutter && cutter.kind !== "polygon" && activeCutout !== null) replaceCutout(activeCutout, { ...cutter, center: point });
          else if (outline.kind === "polygon") addPoint(point);
        }} />
        {draft !== null && <div className="sketch-buttons freehand-actions">
          <button type="button" disabled={!strokes?.length} onClick={undoStroke}>Undo stroke</button>
          <button type="button" disabled={draft.length < 3} onClick={closeOutline}>Close outline</button>
          {"points" in outline && outline.points.length > 0 &&
            <button type="button" onClick={() => setStrokes(null)}>Cancel redraw</button>}
        </div>}
        <p>{draft !== null ? draft.length >= maxFreehandSamples ? "The outline has reached its sample limit. Close it or undo a stroke."
          : "Trace the outline. You can continue with more strokes and close it when you’re done."
          : cutter?.kind === "polygon" ? "Select and edit a cutout point."
          : cutter ? "Click the grid to move the selected cutout, or enter its exact centre."
          : outline.kind === "polygon" ? "Click points around the outline in order. The last point connects to the first."
          : outline.kind === "freehand" ? "Edit an outline point or redraw the outline."
          : "Profile coordinates start at the lower-left corner."}</p>
      </div>
      <div className="sketch-controls">
        <label className="print-field">Profile outline<select value={outline.kind}
          onChange={event => chooseOutline(event.currentTarget.value as SketchOutline["kind"])}>
          <option value="rectangle">Rectangle</option><option value="circle">Circle</option><option value="bracket">L-shaped bracket</option>
          <option value="polygon">Custom polygon</option>
          <option value="freehand">Freehand</option>
          {outline.kind === "svg" && <option value="svg">SVG profile</option>}
        </select></label>
        {draft === null && ("points" in outline ? <>
          <div className="sketch-buttons">
            {outline.kind === "freehand" && <button type="button" onClick={() => {
              setActiveCutout(null); setDrawIssue(""); setStrokes([]);
            }}>Redraw outline</button>}
            <button type="button" disabled={outline.points.length >= pointLimit}
              onClick={() => { setActiveCutout(null); addPoint([10, 10]); }}>Add outline point</button>
            {outline.points.length > 0 && <button type="button" onClick={() => {
              changeOutline({ ...outline, points: outline.points.filter((_, i) => i !== pointIndex) });
              setPointIndex(Math.max(0, pointIndex - 1));
            }}>Delete point</button>}
          </div>
          {outline.points[pointIndex] && <div key={pointIndex}>
            <label className="print-field">Outline point<select value={pointIndex}
              onChange={event => { setActiveCutout(null); setPointIndex(Number(event.currentTarget.value)); }}>
              {outline.points.map((_, i) => <option key={i} value={i}>Point {i + 1}</option>)}
            </select></label>
            {pointFields("Point", outline.points[pointIndex], point => changeOutline({ ...outline,
              points: outline.points.map((p, i) => i === pointIndex ? point : p) }))}
          </div>}
        </> : outline.kind === "circle" ? dimension("Profile diameter", outline.diameter,
          diameter => changeOutline({ ...outline, diameter })) : <div className="sketch-fields">
          {dimension("Profile width", outline.width, width => changeOutline({ ...outline, width }))}
          {dimension("Profile length", outline.length, length => changeOutline({ ...outline, length }))}
          {outline.kind === "bracket" && <>
            {dimension("Vertical leg width", outline.legX, legX => changeOutline({ ...outline, legX }))}
            {dimension("Horizontal leg width", outline.legY, legY => changeOutline({ ...outline, legY }))}
          </>}
        </div>)}
        <fieldset disabled={draft !== null}><legend>Through cutouts</legend>
          <div className="sketch-buttons">
            <button type="button" disabled={cutouts.length >= maxSketchCutouts} onClick={() => addCutout("circle")}>Add circle</button>
            <button type="button" disabled={cutouts.length >= maxSketchCutouts} onClick={() => addCutout("rectangle")}>Add rectangle</button>
          </div>
          {cutouts.length > 0 && <label className="print-field">Edit cutout<select value={activeCutout ?? ""}
            onChange={event => {
              setCutoutPointIndex(0);
              setActiveCutout(event.currentTarget.value ? Number(event.currentTarget.value) : null);
            }}>
            <option value="">Choose a cutout</option>
            {cutouts.map((hole, i) => <option key={i} value={i}>{i + 1}. {hole.kind === "circle" ? "Circle" : hole.kind === "polygon" ? "SVG cutout" : "Rectangle"}</option>)}
          </select></label>}
          {cutter && activeCutout !== null && <div key={activeCutout}>
            {cutter.kind === "polygon" ? <>
              <label className="print-field">Cutout point<select value={cutoutPointIndex}
                onChange={event => setCutoutPointIndex(Number(event.currentTarget.value))}>
                {cutter.points.map((_, i) => <option key={i} value={i}>Point {i + 1}</option>)}
              </select></label>
              <div key={cutoutPointIndex}>{pointFields("Cutout point", cutter.points[cutoutPointIndex], point =>
                replaceCutout(activeCutout, { ...cutter, points: cutter.points.map((p, i) => i === cutoutPointIndex ? point : p) }))}
              </div>
            </> : <>
              {pointFields("Cutout centre", cutter.center, center => replaceCutout(activeCutout, { ...cutter, center }))}
              {cutter.kind === "circle" ? dimension("Cutout diameter", cutter.diameter,
              diameter => replaceCutout(activeCutout, { ...cutter, diameter }))
              : <div className="sketch-fields">
                {dimension("Cutout width", cutter.width, width => replaceCutout(activeCutout, { ...cutter, width }))}
                {dimension("Cutout length", cutter.length, length => replaceCutout(activeCutout, { ...cutter, length }))}
              </div>}
            </>}
            <button type="button" onClick={() => {
              setSketch(old => ({ ...old, cutouts: old.cutouts.filter((_, i) => i !== activeCutout) }));
              setActiveCutout(null);
            }}>Remove cutout</button>
          </div>}
        </fieldset>
        {dimension("Extrusion depth", sketch.depth, depth => setSketch(old => ({ ...old, depth })))}
      </div>
    </div>
    {(issue || submitIssue) && <p className="sketch-issue" role="status">{issue ?? submitIssue}</p>}
    <div className="dialog-buttons"><button type="button" onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={draft !== null || Boolean(issue)} onClick={() => {
        if (dialog.current?.querySelector('[aria-invalid="true"]')) {
          setSubmitIssue("Correct the highlighted measurements first.");
          return;
        }
        apply(sketch);
      }}>{editing ? "Apply sketch changes" : "Extrude profile"}</button></div>
  </dialog>;
}
