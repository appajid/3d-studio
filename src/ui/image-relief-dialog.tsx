import { useEffect, useMemo, useRef, useState } from "react";
import { reliefFootprint, sampleRelief, type ReliefImage, type ReliefMap, type ReliefSettings, type ReliefTone } from "../create/image-relief";
import { NumericField } from "./numeric-field";

const mm = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

export function ImageReliefDialog({ name, image, failure, busy, apply, close }: {
  name: string; image: ReliefImage; failure?: string; busy: boolean;
  apply: (map: ReliefMap, settings: ReliefSettings) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const minimum = 0.1 * Math.max(image.imageWidth, image.imageHeight) / Math.min(image.imageWidth, image.imageHeight);
  const [longestMm, setLongest] = useState(Math.max(minimum, 60));
  const [baseMm, setBase] = useState(2);
  const [heightMm, setHeight] = useState(3);
  const [tone, setTone] = useState<ReliefTone>("dark");
  const [invalidDimensions, setInvalidDimensions] = useState(false);
  const map = useMemo(() => sampleRelief(image, tone), [image, tone]);
  const [width, depth] = reliefFootprint(image, longestMm);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const preview = context.createImageData(image.columns, image.rows);
    for (let i = 0; i < image.columns * image.rows; i++) {
      const shade = Math.round(255 * (map?.levels[i] ?? 0));
      preview.data.set([shade, shade, shade, 255], i * 4);
    }
    context.putImageData(preview, 0, 0);
  }, [image, map]);

  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="image-relief-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="image-relief-title">Image height relief</h2><span>{name}</span></header>
    <div className="sketch-editor">
      <div className="relief-preview">
        <canvas width={image.columns} height={image.rows} ref={canvas} role="img" aria-label="Relief height map, bright areas are higher"
          style={{ aspectRatio: `${image.imageWidth} / ${image.imageHeight}` }} />
      </div>
      <div className="sketch-controls">
        <NumericField label="Longest side" quantity="length" value={longestMm} min={minimum} max={1000} onCommit={setLongest} />
        <NumericField label="Base thickness" quantity="length" value={baseMm} min={0.1} max={100} onCommit={setBase} />
        <NumericField label="Relief height" quantity="length" value={heightMm} min={0.1} max={100} onCommit={setHeight} />
        <label className="print-field">Raised tones
          <select value={tone} onChange={event => setTone(event.currentTarget.value === "light" ? "light" : "dark")}>
            <option value="dark">Darker areas</option><option value="light">Lighter areas</option>
          </select>
        </label>
        <p aria-live="polite">{mm.format(width)} × {mm.format(depth)} × {mm.format(baseMm + heightMm)} mm</p>
        {!map && <p className="sketch-issue" role="status">No height variation. Choose the other tone setting or a higher-contrast image.</p>}
        {invalidDimensions && <p className="sketch-issue" role="status">Enter valid dimensions before creating the relief.</p>}
        {failure && <p className="sketch-issue" role="alert">{failure}</p>}
      </div>
    </div>
    <div className="dialog-buttons"><button type="button" disabled={busy} onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={busy || !map} onClick={() => {
        const invalid = Boolean(dialog.current?.querySelector('[aria-invalid="true"]'));
        setInvalidDimensions(invalid);
        if (!invalid && map) apply(map, { longestMm, baseMm, heightMm });
      }}>{busy ? "Creating relief…" : "Create relief"}</button></div>
  </dialog>;
}
