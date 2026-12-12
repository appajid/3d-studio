import { useEffect, useRef, useState } from "react";
import { assetPatternAngleStep, isAssetPatternSettings, type AssetPatternSettings } from "../create/asset-pattern";
import { parseDesignQuantity } from "../create/design-quantity";
import { isLinkedPattern, type LinkedPattern } from "../create/linked-pattern";

type PatternEditorProps = { maxCount: number; close: () => void } & (
  | { asset?: false; initial?: LinkedPattern; apply: (pattern: LinkedPattern) => void }
  | { asset: true; initial?: AssetPatternSettings; apply: (pattern: AssetPatternSettings) => void }
);

export function LinkedPatternEditor(props: PatternEditorProps) {
  const { initial, maxCount, close } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const circular = initial && "kind" in initial && initial.kind === "circular" ? initial : undefined;
  const [kind, setKind] = useState<AssetPatternSettings["kind"]>(circular ? "circular" : "linear");
  const [axis, setAxis] = useState(initial && "axis" in initial ? initial.axis : "X");
  const [count, setCount] = useState(String(initial?.count ?? Math.min(3, maxCount)));
  const [spacing, setSpacing] = useState(String(initial && "spacing" in initial ? initial.spacing : 30));
  const [radius, setRadius] = useState(String(circular?.radius ?? 45));
  const [sweep, setSweep] = useState(String(circular?.sweep ?? 360));
  const linear = { axis, count: Number(count), spacing: parseDesignQuantity(spacing, "length") };
  const data = kind === "linear" ? { kind, ...linear } : {
    kind, count: Number(count), radius: parseDesignQuantity(radius, "length"), sweep: parseDesignQuantity(sweep, "angle"),
  };
  const valid = (props.asset ? isAssetPatternSettings(data) : isLinkedPattern(linear)) && data.count <= maxCount;
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="linked-pattern-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); close(); }}>
    <h2 id="linked-pattern-title">{initial ? "Edit linked pattern" : "Create linked pattern"}</h2>
    <form onSubmit={event => {
      event.preventDefault();
      if (!valid) return;
      if (props.asset && isAssetPatternSettings(data)) props.apply(data);
      if (!props.asset && isLinkedPattern(linear)) props.apply(linear);
    }}>
      <p>{props.asset
        ? "Count includes the original. Applying settings places the copies from the original’s position."
        : "Edit the linked source to update every copy. Count includes the source."}</p>
      {props.asset && <label className="print-field">Pattern type<select value={kind}
        onChange={event => setKind(event.currentTarget.value === "circular" ? "circular" : "linear")}>
        <option value="linear">Linear</option><option value="circular">Circular</option>
      </select></label>}
      {kind === "linear" && <label className="print-field">Pattern axis<select value={axis}
        onChange={event => setAxis(event.currentTarget.value === "Y" ? "Y" : "X")}>
        <option value="X">X</option><option value="Y">Y</option>
      </select></label>}
      <label className="print-field">Pattern count<input type="number" min={2} max={maxCount} step={1}
        value={count} onChange={event => setCount(event.currentTarget.value)} /></label>
      {kind === "linear" ? <label className="print-field">Center spacing (mm)<input value={spacing}
        onChange={event => setSpacing(event.currentTarget.value)} /></label> : <>
        <label className="print-field">Radius (mm)<input value={radius}
          onChange={event => setRadius(event.currentTarget.value)} /></label>
        <label className="print-field">Sweep (degrees)<input value={sweep}
          onChange={event => setSweep(event.currentTarget.value)} /></label>
        <p>The original is on the +X side of the circle. A negative sweep runs clockwise.</p>
        {isAssetPatternSettings(data) && data.kind === "circular" &&
          <p>{Number(assetPatternAngleStep(data).toFixed(3))}° between copies</p>}
      </>}
      <div className="dialog-buttons"><button type="button" onClick={close}>Cancel</button>
        <button className="primary" type="submit" disabled={!valid}>{initial ? "Update pattern" : "Create linked copies"}</button></div>
    </form>
  </dialog>;
}
