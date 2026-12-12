import { useEffect, useRef, useState } from "react";
import { parseDesignQuantity } from "../create/design-quantity";
import type { Vec3 } from "../create/design";

export function AssetPatternTransform({ kind, apply, close }: {
  kind: "linear" | "circular"; apply: (moveMm: Vec3, turnDeg: number) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [fields, setFields] = useState(["0", "0", "0", "0"]);
  const move = fields.slice(0, 3).map(input => parseDesignQuantity(input, "length"));
  const turn = parseDesignQuantity(fields[3], "angle");
  const validMove = move.every((value): value is number => value !== undefined);
  const valid = validMove && turn !== undefined && (move.some(Boolean) || turn % 360 !== 0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="asset-pattern-transform-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); close(); }}>
    <h2 id="asset-pattern-transform-title">Move and rotate pattern</h2>
    <form onSubmit={event => {
      event.preventDefault();
      if (valid) apply(move as Vec3, turn);
    }}>
      <p>Rotate around the {kind === "linear" ? "midpoint of the row" : "center of the circle"}.
        Positive angles turn counterclockwise when viewed from above.</p>
      {["Move X (mm)", "Move Y (mm)", "Move Z (mm)", "Rotate around Z (degrees)"].map((label, index) =>
        <label key={label} className="print-field">{label}<input value={fields[index]} onChange={event => {
          const value = event.currentTarget.value;
          setFields(before => before.map((field, i) => i === index ? value : field));
        }} /></label>)}
      <div className="dialog-buttons"><button type="button" onClick={close}>Cancel</button>
        <button className="primary" type="submit" disabled={!valid}>Apply pattern transform</button></div>
    </form>
  </dialog>;
}
