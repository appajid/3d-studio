import { maxLayoutGuides, type FaceGuide } from "../create/layout-guides";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { parseDesignQuantity } from "../create/design-quantity";
import { faceSketchSize, snapFaceSketchPoint, type FaceSketchProfile, type FaceSketchReference } from "../create/face-sketch";
import { maxSketchSize, minSketchSize, type Point2 } from "../create/sketch";

type FaceOperation = "pull" | "push" | "through" | "profile" | "hole";
export type FaceSketchTool = { profile: FaceSketchProfile; anchor: Point2; size: Point2; depth: number;
  operation: FaceOperation; offset: number; rim: number; addedGuides: FaceGuide[] };
const width = 560, height = 420, margin = 48;

export function FaceSketchEditor({ reference, faceName, guides, guideCount, busy, error, apply, saveGuides, clearGuides, close }: {
  reference: FaceSketchReference; faceName: string; guides: FaceGuide[]; guideCount: number; busy: boolean; error: string;
  apply: (tool: FaceSketchTool) => void; saveGuides: (added: FaceGuide[]) => void; clearGuides: () => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sizeInput = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<FaceSketchProfile>("rectangle");
  const [anchor, setAnchor] = useState<Point2>();
  const [hover, setHover] = useState<ReturnType<typeof snapFaceSketchPoint>>();
  const [sizeText, setSizeText] = useState("");
  const [depthText, setDepthText] = useState("5");
  const [operation, setOperation] = useState<FaceOperation>("pull");
  const [offsetText, setOffsetText] = useState("0");
  const [rimText, setRimText] = useState("0");
  const [addedGuides, setAddedGuides] = useState<FaceGuide[]>([]);
  const [dragMode, setDragMode] = useState(false);
  const drag = useRef<{ id: number; start: number }>(undefined);
  const activeGuides = [...guides, ...addedGuides];
  const [anchorX, setAnchorX] = useState("");
  const [anchorY, setAnchorY] = useState("");
  const [notice, setNotice] = useState("");
  const { min, max } = reference;
  const scale = Math.min((width - 2 * margin) / Math.max(1, max[0] - min[0]),
    (height - 2 * margin) / Math.max(1, max[1] - min[1]));
  const offsetX = (width - (max[0] - min[0]) * scale) / 2 - min[0] * scale;
  const offsetY = (height + (max[1] - min[1]) * scale) / 2 + min[1] * scale;
  const px = ([x, y]: Point2): Point2 => [offsetX + x * scale, offsetY - y * scale];
  const size = faceSketchSize(sizeText, profile);
  const depth = parseDesignQuantity(depthText, "length");
  const offset = parseDesignQuantity(offsetText, "length");
  const rim = parseDesignQuantity(rimText, "length");
  const x = parseDesignQuantity(anchorX, "length"), y = parseDesignQuantity(anchorY, "length");
  const exactAnchor: Point2 | undefined = anchor && x !== undefined && y !== undefined &&
    Math.abs(x) <= maxSketchSize && Math.abs(y) <= maxSketchSize ? [min[0] + x, min[1] + y] : undefined;
  const [cx, cy] = exactAnchor ? px(exactAnchor) : [0, 0];
  const rawSize = size ?? (exactAnchor && hover && !sizeText ? sizeAt(hover.point, exactAnchor) : undefined);
  const previewSize = rawSize && rawSize.map(value => Math.max(0, value + 2 * (offset ?? 0)));
  const rimPreview = rim && previewSize && previewSize.every(value => value > 2 * rim)
    ? previewSize.map(value => value - 2 * rim) : undefined;

  useEffect(() => { dialog.current?.showModal(); }, []);

  function pointer(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = (event.clientX - rect.left) * width / rect.width;
    const localY = (event.clientY - rect.top) * height / rect.height;
    return snapFaceSketchPoint(reference, [(localX - offsetX) / scale, (offsetY - localY) / scale],
      10 * width / rect.width / scale, exactAnchor, activeGuides);
  }
  function setOrigin(point: Point2, kind?: string) {
    setAnchor(point);
    setAnchorX(String(Number((point[0] - min[0]).toFixed(6))));
    setAnchorY(String(Number((point[1] - min[1]).toFixed(6))));
    setNotice(kind ? `Snapped to ${kind.toLowerCase()}.` : "Profile centre placed.");
    sizeInput.current?.focus();
    sizeInput.current?.select();
  }
  function sizeAt(point: Point2, center: Point2): Point2 {
    const dx = Math.abs(point[0] - center[0]), dy = Math.abs(point[1] - center[1]);
    if (profile === "rectangle") return [2 * dx, 2 * dy];
    const diameter = 2 * Math.hypot(dx, dy);
    return [diameter, diameter];
  }
  function setSizeByPoint(point: Point2, center: Point2) {
    const [w, h] = sizeAt(point, center).map(value => Number(value.toFixed(3)));
    setSizeText(profile === "circle" ? String(w) : `${w}, ${h}`);
    sizeInput.current?.focus();
    sizeInput.current?.select();
  }
  function addGuide(kind: "point" | "x" | "y") {
    if (!exactAnchor || guideCount + addedGuides.length >= maxLayoutGuides) return;
    setAddedGuides(previous => [...previous, kind === "point" ? { kind, point: exactAnchor } :
      { kind: "line", point: exactAnchor, along: kind === "x" ? [1, 0] : [0, 1] }]);
    setNotice("Guide placed. Save guides to keep it with this object.");
  }

  function submit() {
    if (busy) return;
    if (!exactAnchor || !size || offset === undefined || rim === undefined || rim < 0 ||
        (operation !== "through" && (depth === undefined || depth < minSketchSize || depth > maxSketchSize))) {
      setNotice("Choose a centre and enter valid profile dimensions, depth and offsets.");
      return;
    }
    apply({ profile, anchor: exactAnchor, size, depth: depth ?? 1, operation, offset, rim, addedGuides });
  }
  const [hx, hy] = hover ? px(hover.point) : [0, 0];
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="face-sketch-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="face-sketch-title">Sketch on face</h2><span>{faceName} · mm</span></header>
    <form onSubmit={event => { event.preventDefault(); submit(); }}>
      <div className="sketch-editor">
        <div className="sketch-preview">
          <svg className="face-sketch-canvas" viewBox={`0 0 ${width} ${height}`} aria-label="Face sketch canvas"
            onPointerMove={event => {
              if (drag.current?.id === event.pointerId) {
                const rect = event.currentTarget.getBoundingClientRect();
                const delta = (drag.current.start - event.clientY) * height / rect.height / scale;
                const signed = delta;
                setOperation(signed < 0 ? "push" : "pull");
                setDepthText(String(Number(Math.min(maxSketchSize, Math.max(minSketchSize, Math.abs(signed))).toFixed(2))));
              } else setHover(pointer(event));
            }} onPointerLeave={() => setHover(undefined)}
            onPointerUp={event => { if (drag.current?.id === event.pointerId) { drag.current = undefined; setDragMode(false); } }}
            onLostPointerCapture={() => { drag.current = undefined; }}
            onPointerDown={event => {
              if (busy || event.button !== 0) return;
              if (dragMode && exactAnchor && size) {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { id: event.pointerId, start: event.clientY };
                return;
              }
              event.preventDefault();
              const snapped = pointer(event);
              if (exactAnchor && !size && Math.hypot(exactAnchor[0] - snapped.point[0], exactAnchor[1] - snapped.point[1]) > 0.1) {
                setSizeByPoint(snapped.point, exactAnchor);
              } else setOrigin(snapped.point, snapped.kind);
            }}>
            <path className="face-sketch-boundary" d={reference.edges.map(([a, b]) => `M${px(a).join(",")}L${px(b).join(",")}`).join(" ")} />
            <g className="face-sketch-guides">
              {activeGuides.map((guide, index) => {
                const [x, y] = px(guide.point);
                if (guide.kind === "point") return <circle key={index} cx={x} cy={y} r="4" />;
                const [u, v] = guide.along;
                const span = Math.hypot(width, height);
                return <line key={index} x1={x - u * span} y1={y + v * span}
                  x2={x + u * span} y2={y - v * span} />;
              })}
            </g>
            {exactAnchor && <g className="face-sketch-profile">
              <circle cx={cx} cy={cy} r="3" />
              {previewSize && (profile === "circle" ? <circle cx={cx} cy={cy} r={previewSize[0] * scale / 2} />
                : <rect x={cx - previewSize[0] * scale / 2} y={cy - previewSize[1] * scale / 2} width={previewSize[0] * scale} height={previewSize[1] * scale} />)}
              {rimPreview && (profile === "circle" ? <circle cx={cx} cy={cy} r={rimPreview[0] * scale / 2} fill="#f5f5f5" />
                : <rect x={cx - rimPreview[0] * scale / 2} y={cy - rimPreview[1] * scale / 2}
                  width={rimPreview[0] * scale} height={rimPreview[1] * scale} fill="#f5f5f5" />)}
            </g>}
            {hover?.kind && <g className="face-sketch-snap">
              {exactAnchor && (hover.kind === "Horizontal" || hover.kind === "Vertical") &&
                <line x1={cx} y1={cy} x2={hx} y2={hy} strokeDasharray="5 4" />}
              <circle cx={hx} cy={hy} r="5" />
              <text x={hx + 10} y={hy - 9}>{hover.kind}</text>
            </g>}
          </svg>
          <p>{anchor ? "Type the size or click a second point to set it. Click again to move the centre after sizing." :
            "Click a centre on the face. Corners, midpoints and the face centre snap when nearby."}</p>
        </div>
        <div className="sketch-controls">
          <label className="print-field">Profile shape<select value={profile} onChange={event => {
            setProfile(event.currentTarget.value as FaceSketchProfile);
            setSizeText("");
          }}><option value="rectangle">Rectangle</option><option value="circle">Circle</option></select></label>
          <button type="button" onClick={() => setOrigin(reference.center, "Face center")}>Use face centre</button>
          <div className="sketch-fields">
            <label className="print-field">Centre X<input disabled={!anchor} value={anchorX} onChange={event => setAnchorX(event.target.value)} /></label>
            <label className="print-field">Centre Y<input disabled={!anchor} value={anchorY} onChange={event => setAnchorY(event.target.value)} /></label>
          </div>
          <p>Centre coordinates are measured from the lower-left of the face bounds.</p>
          <label className="print-field">{profile === "circle" ? "Diameter" : "Width, height"}
            <input ref={sizeInput} value={sizeText} onChange={event => setSizeText(event.target.value)} /></label>
          <label className="print-field">Face operation<select value={operation}
            onChange={event => setOperation(event.currentTarget.value as FaceOperation)}>
            <option value="pull">Pull to add material</option><option value="push">Push to cut a recess</option>
            <option value="through">Cut to opposite face</option>
            <option value="profile">Separate outward profile</option><option value="hole">Separate inward hole</option>
          </select></label>
          {operation !== "through" && <label className="print-field">Depth<input value={depthText}
            onChange={event => setDepthText(event.target.value)} /></label>}
          <button type="button" aria-pressed={dragMode} disabled={!size || !exactAnchor || busy}
            onClick={() => setDragMode(value => !value)}>Drag Push/Pull</button>
          {dragMode && <p>Drag up on the sketch canvas to pull or down to push.</p>}
          <details className="design-alignment print-resolved"><summary>Layout guides</summary>
            <p>Set Centre X and Y, then add a guide at that location.</p>
            <div className="sketch-buttons">
              <button type="button" disabled={!exactAnchor || busy || guideCount + addedGuides.length >= maxLayoutGuides}
                onClick={() => addGuide("point")}>Add guide point</button>
              <button type="button" disabled={!exactAnchor || busy || guideCount + addedGuides.length >= maxLayoutGuides}
                onClick={() => addGuide("x")}>Add horizontal guide</button>
              <button type="button" disabled={!exactAnchor || busy || guideCount + addedGuides.length >= maxLayoutGuides}
                onClick={() => addGuide("y")}>Add vertical guide</button>
              <button type="button" disabled={!addedGuides.length || busy} onClick={() => { saveGuides(addedGuides); setAddedGuides([]); }}>Save guides</button>
              {!!guideCount && <button type="button" disabled={busy} onClick={clearGuides}>Clear object guides</button>}
            </div>
            <p>{guideCount + addedGuides.length} guides on this object</p>
          </details>
          <details className="design-alignment print-resolved"><summary>Profile offset and rim</summary>
            <label className="print-field">Profile offset<input value={offsetText} onChange={event => setOffsetText(event.target.value)} /></label>
            <label className="print-field">Rim thickness<input value={rimText} onChange={event => setRimText(event.target.value)} /></label>
            <p>Positive offset expands each side. Set a rim thickness to leave an opening in the middle.</p>
          </details>
          <p role="status">{notice}</p>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
      <div className="dialog-buttons"><button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="primary" type="submit" disabled={busy}>{operation === "profile" || operation === "hole" ? "Create profile" : "Apply Push/Pull"}</button></div>
    </form>
  </dialog>;
}
