import { useEffect, useRef, useState } from "react";
import { cutoutPoints, maxSketchSize, minSketchSize, outlinePoints, type Point2 } from "../create/sketch";
import type { SvgProfiles } from "../interchange/svg";
import { NumericField } from "./numeric-field";

export function ArtworkImportDialog({ name, profiles, format, apply, close }: {
  name: string; profiles: SvgProfiles; format: string; apply: (depth: number) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [depth, setDepth] = useState(5);
  const [issue, setIssue] = useState("");
  const [width, height] = profiles.dimensionsMm;
  const margin = Math.max(width, height) * 0.07;
  const mm = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  useEffect(() => { dialog.current?.showModal(); }, []);
  const path = (points: Point2[], origin: Point2) =>
    `M ${points.map(([x, y]) => `${x + origin[0]} ${height - y - origin[1]}`).join(" L ")} Z`;
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="svg-import-title"
    onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="svg-import-title">Import {format} as extrusion</h2><span>{name}</span></header>
    <div className="sketch-editor">
      <svg className="svg-import-preview" role="img" aria-label={`${format} extrusion profiles`}
        viewBox={`${-margin} ${-margin} ${width + 2 * margin} ${height + 2 * margin}`}>
        {profiles.regions.map(({ sketch, origin }, index) =>
          <path key={index} fillRule="evenodd" d={[outlinePoints(sketch.outline), ...sketch.cutouts.map(cutoutPoints)]
            .map(points => path(points, origin)).join(" ")} />)}
      </svg>
      <div className="sketch-controls">
        <p>{mm.format(width)} × {mm.format(height)} mm · {profiles.regions.length} {profiles.regions.length === 1 ? "profile" : "profiles"}</p>
        <NumericField label="Extrusion depth" value={depth} quantity="length" min={minSketchSize} max={maxSketchSize} onCommit={setDepth} />
        {profiles.skipped > 0 && <p>{profiles.skipped} unfilled {profiles.skipped === 1 ? "shape skipped" : "shapes skipped"}.</p>}
        {issue && <p className="sketch-issue" role="status">{issue}</p>}
      </div>
    </div>
    <div className="dialog-buttons"><button type="button" onClick={close}>Cancel</button>
      <button type="button" className="primary" onClick={() => {
        if (dialog.current?.querySelector('[aria-invalid="true"]')) setIssue("Enter a valid extrusion depth.");
        else apply(depth);
      }}>Extrude {format}</button></div>
  </dialog>;
}
