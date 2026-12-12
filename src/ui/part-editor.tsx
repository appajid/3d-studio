import { useEffect, useRef, useState } from "react";
import { partCatalog, partDimensions, partFields, partIssue, type Part } from "../create/parts";
import { NumericField } from "./numeric-field";

export function PartEditor({ initial, editing, apply, cancel }: {
  initial: Part; editing: boolean; apply: (part: Part) => void; cancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [part, setPart] = useState(initial);
  const [invalidField, setInvalidField] = useState(false);
  const issue = partIssue(part);
  const { values } = part;
  const creatingHinge = part.kind === "hingeLeafA" && !editing;
  const dimensions = partDimensions(part).map(value => Number(value.toFixed(2)));
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="part-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); cancel(); }}>
    <h2 id="part-title">{creatingHinge ? "Hinge" : partCatalog[part.kind].name}</h2>
    <p>{dimensions.join(" × ")} mm</p>
    <div className="sketch-fields part-fields">
      {Object.entries(partFields(part.kind)).map(([key, field]) => {
        const value = values[key] ?? field.initial;
        const update = (next: number) => {
          setInvalidField(false);
          setPart(previous => ({ ...previous, values: { ...previous.values, [key]: next } }));
        };
        if (field.toggle) return <label key={key} className="part-toggle">
          <input type="checkbox" checked={Boolean(value)} onChange={event => update(Number(event.target.checked))} />
          {field.label}
        </label>;
        return <NumericField key={key} label={field.label} quantity={field.integer ? undefined : "length"}
          value={value} min={field.min} max={field.max} integer={field.integer} onCommit={update} />;
      })}
    </div>
    {part.kind === "enclosure" && !issue && <p>Inside space {(values.width - 2 * values.wall).toFixed(2)} × {(values.length - 2 * values.wall).toFixed(2)} × {(values.height - values.floor).toFixed(2)} mm</p>}
    {(part.kind === "gear" || part.kind === "rack") && <p>Use the same tooth module for the gear and rack. Both use a 20° pressure angle.</p>}
    {(part.kind === "rod" || part.kind === "bolt" || part.kind === "nut") &&
      <p>Custom right-hand thread. Use the same major diameter, thread depth and pitch on both parts.</p>}
    {part.kind === "nut" && <p>Radial clearance adds space on each side of the bolt.</p>}
    {part.kind === "wallHook" && <p>Set the hole diameter to zero for a solid mounting plate.</p>}
    {part.kind === "snapClip" && <p>Set the mounting block length to zero for an arm with a flat base.</p>}
    {part.kind === "gridBin" && <p>Each 42 mm cell adds a tapered foot that fits a Grid Base Plate socket.</p>}
    {part.kind === "gridBin" && values.stackingLip === 1 && <p>The 4 mm lip seats a second grid bin with the same footprint.</p>}
    {part.kind === "gridBin" && values.magnetRecesses === 1 && <p>Each foot has four blind recesses, 6.4 mm wide and 2.2 mm deep.</p>}
    {part.kind === "gridBase" && <p>Each through-socket accepts one Grid Bin. Clearance is measured on each side of the foot.</p>}
    {creatingHinge && <p>Adds two independently editable leaves and a separate headed pin.</p>}
    {(issue || invalidField) && <p className="sketch-issue" role="status">{issue ?? "Correct the highlighted values first."}</p>}
    <div className="dialog-buttons"><button type="button" onClick={cancel}>Cancel</button>
      <button type="button" className="primary" disabled={Boolean(issue)} onClick={() => {
        if (dialog.current?.querySelector('[aria-invalid="true"]')) setInvalidField(true);
        else apply(part);
      }}>{editing ? "Apply part changes" : "Add to design"}</button></div>
  </dialog>;
}
