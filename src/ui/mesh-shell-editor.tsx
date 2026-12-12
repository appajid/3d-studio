import { useEffect, useRef, useState } from "react";
import { shellDiameterRange, shellOpeningAngleRange, shellOpeningEntries, shellWallRange,
  type IndividualShellOpenings, type ShellOpeningAnchor, type ShellOpeningProfile, type SurfaceShellOpenings } from "../create/mesh-shell";
import { NumericField } from "./numeric-field";

type OpeningKind = ShellOpeningProfile["kind"] | "circle";
type OpeningDraft = {
  anchor: ShellOpeningAnchor; kind: OpeningKind; diameterMm: number; widthMm: number; heightMm: number; angleDeg: number;
};
const profileLabels: Record<OpeningKind, string> = {
  circle: "Circle", ellipse: "Ellipse", rectangle: "Rectangle", slot: "Slot",
};

export function MeshShellEditor({ initial, preserveCavities, surface, busy, failure, apply, editPositions, close }: {
  initial: number; preserveCavities?: boolean; surface?: SurfaceShellOpenings; busy: boolean; failure?: string;
  apply: (wallMm: number, openings?: IndividualShellOpenings) => void;
  editPositions?: (wallMm: number, openings: IndividualShellOpenings) => void; close: () => void;
}) {
  const [wallMm, setWallMm] = useState(initial);
  const [openings, setOpenings] = useState<OpeningDraft[]>(() => (surface ? shellOpeningEntries(surface) : [])
    .map(({ anchor, size }) => "diameterMm" in size
      ? { anchor, kind: "circle", diameterMm: size.diameterMm, widthMm: 12, heightMm: 8, angleDeg: 0 }
      : { anchor, diameterMm: 10, ...size }));
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const opening = openings[index];
  const invalidIndex = openings.findIndex(item => item.kind === "slot" && item.widthMm <= item.heightMm);
  const updateOpening = (patch: Partial<Omit<OpeningDraft, "anchor">>) =>
    setOpenings(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  const draft = (): IndividualShellOpenings => ({ entries: openings.map(({ anchor, kind, diameterMm, widthMm, heightMm, angleDeg }) => ({
    anchor, size: kind === "circle" ? { diameterMm } : { kind, widthMm, heightMm, angleDeg },
  })) });
  const hasInvalidInput = () => Boolean(dialog.current?.querySelector('[aria-invalid="true"]'));
  return <dialog ref={dialog} aria-labelledby="mesh-shell-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2 id="mesh-shell-title">Open shell</h2>
    <p>{preserveCavities ? (opening ? "Each opening cuts into an existing cavity. The original walls determine thickness."
      : "Removing the openings restores the original enclosed cavities.") : opening ? "Edit each opening in the order its center was placed."
      : surface ? "The shell will keep its cavity with all openings sealed."
        : "Hollow one closed solid through the selected faces. Concave corners use a faceted offset."}</p>
    <fieldset className="sketch-fields" disabled={busy}>
      {!preserveCavities && <NumericField label="Shell wall thickness" quantity="length" value={wallMm}
        {...shellWallRange} onCommit={setWallMm} />}
      {openings.length > 1 && <label>Opening to edit <select value={index} onChange={event => setIndex(Number(event.target.value))}>
        {openings.map((item, i) => <option key={i} value={i}>Opening {i + 1} · {profileLabels[item.kind]}</option>)}
      </select></label>}
      {opening && <fieldset key={index} className="sketch-fields">
        <legend>Opening {index + 1}</legend>
        <label>Opening profile <select value={opening.kind} onChange={event => updateOpening({ kind: event.target.value as OpeningKind })}>
          {Object.entries(profileLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select></label>
        {opening.kind === "circle" ? <NumericField label="Opening diameter" quantity="length" value={opening.diameterMm}
          {...shellDiameterRange} onCommit={diameterMm => updateOpening({ diameterMm })} /> : <>
          <NumericField label="Opening width" quantity="length" value={opening.widthMm}
            {...shellDiameterRange} onCommit={widthMm => updateOpening({ widthMm })} />
          <NumericField label="Opening height" quantity="length" value={opening.heightMm}
            {...shellDiameterRange} onCommit={heightMm => updateOpening({ heightMm })} />
          <NumericField label="Opening rotation" quantity="angle" value={opening.angleDeg}
            {...shellOpeningAngleRange} onCommit={angleDeg => updateOpening({ angleDeg })} />
        </>}
      </fieldset>}
    </fieldset>
    {invalidIndex >= 0 && <p className="sketch-issue" role="status">Opening {invalidIndex + 1} needs a slot width greater than its height.</p>}
    {failure && <p className="sketch-issue" role="status">{failure}</p>}
    <div className="dialog-buttons">
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
      {surface && editPositions && <button type="button" disabled={busy} onClick={() => {
        if (!hasInvalidInput()) editPositions(wallMm, draft());
      }}>Edit opening positions</button>}
      <button type="button" className="primary" disabled={busy || invalidIndex >= 0} onClick={() => {
        if (!hasInvalidInput()) apply(wallMm, surface ? draft() : undefined);
      }}>{busy ? "Building shell…" : "Apply shell"}</button>
    </div>
  </dialog>;
}
