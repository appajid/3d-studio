import { useEffect, useRef, useState } from "react";
import { describeEdit, describeExample, type DescribedEdit } from "../create/describe-edit";
import type { ObjectNode, Vec3 } from "../create/design";

const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
const point = (position: Vec3) => position.map((value, axis) => `${"XYZ"[axis]} ${format.format(value)}`).join(", ");

export function DescribeEditDialog({ object, center, busy, failure, apply, close }: {
  object: ObjectNode;
  center?: Vec3;
  busy: boolean;
  failure?: string;
  apply: (draft: DescribedEdit) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [instruction, setInstruction] = useState("");
  const [preview, setPreview] = useState<DescribedEdit>();
  const [issue, setIssue] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog className="describe-edit" ref={dialog} aria-labelledby="describe-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2 id="describe-title">Describe an edit</h2>
    <p>{object.name}{object.role === "hole" ? " · Hole" : ""} · {point(object.transform.translationMm)} mm</p>
    <form onSubmit={event => {
      event.preventDefault();
      try {
        setPreview(describeEdit(object, center, instruction));
        setIssue("");
      } catch (caught) {
        setPreview(undefined);
        setIssue(caught instanceof Error ? caught.message : "The edit could not be previewed.");
      }
    }}>
      <label>Edit instruction
        <textarea autoFocus value={instruction} maxLength={240} disabled={busy} aria-describedby="describe-example"
          onChange={event => { setInstruction(event.target.value); setPreview(undefined); setIssue(""); }} />
      </label>
      <p id="describe-example">{object.role && center ? describeExample : "For example, “Move 3 mm along +X.”"}</p>
      {center && <p>Moves toward the middle use the containing group’s center.</p>}
      {preview && <div role="status" aria-label="Edit preview">
        {preview.diameter && <p>Diameter {format.format(preview.diameter.before)} → {format.format(preview.diameter.after)} mm</p>}
        {preview.movement && <p>Center {point(preview.movement.before)} → {point(preview.movement.after)} mm</p>}
      </div>}
      {(issue || failure) && <p role="alert" className="sketch-issue">{issue || failure}</p>}
      <div className="dialog-buttons">
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" disabled={busy || !instruction.trim()}>Preview edit</button>
        <button className="primary" type="button" disabled={busy || !preview} onClick={() => preview && apply(preview)}>Apply edit</button>
      </div>
    </form>
  </dialog>;
}
