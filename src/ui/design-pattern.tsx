import { useState } from "react";
import { parseDesignQuantity } from "../create/design-quantity";
import { maxTranslationMm } from "../create/design";
import { maxPatternInstances, type MirrorAxis, type PatternAxis } from "../create/pattern";

export function DesignPattern({ availableCopies, mirror, pattern }: {
  availableCopies: number;
  mirror: (axis: MirrorAxis) => void;
  pattern: (axis: PatternAxis, count: number, spacing: number) => void;
}) {
  const [mirrorAxis, setMirrorAxis] = useState<MirrorAxis>("X");
  const [axis, setAxis] = useState<PatternAxis>("X");
  const [count, setCount] = useState("3");
  const [spacing, setSpacing] = useState("40");
  const maxCount = Math.min(maxPatternInstances, availableCopies + 1);
  const step = parseDesignQuantity(spacing, "length");
  const spaced = step !== undefined && Math.abs(step) >= 0.001 && Math.abs(step) <= maxTranslationMm;
  const valid = Number.isInteger(Number(count)) && Number(count) >= 2 && Number(count) <= maxCount && spaced;
  return <>
    <details className="print-resolved design-alignment">
      <summary>Mirror object</summary>
      <p>Flip the shape along a build-plate axis through its current position.</p>
      <label className="print-field">Mirror direction
        <select value={mirrorAxis} onChange={event => setMirrorAxis(event.currentTarget.value as MirrorAxis)}>
          <option value="X">X (left to right)</option>
          <option value="Y">Y (front to back)</option>
          <option value="Z">Z (bottom to top)</option>
        </select>
      </label>
      <button type="button" onClick={() => mirror(mirrorAxis)}>Apply mirror</button>
    </details>
    {availableCopies > 0 && <details className="print-resolved design-alignment">
      <summary>Linear pattern</summary>
      <form onSubmit={event => {
        event.preventDefault();
        if (valid) pattern(axis, Number(count), step);
      }}>
        <label className="print-field">Pattern direction
          <select value={axis} onChange={event => setAxis(event.currentTarget.value as PatternAxis)}>
            <option value="X">X (left to right)</option>
            <option value="Y">Y (front to back)</option>
          </select>
        </label>
        <div className="inputs">
          <label className="number-field">Objects in row
            <input type="number" min="2" max={maxCount} step="1" required
              value={count} onChange={event => setCount(event.currentTarget.value)} />
          </label>
          <label className="number-field">Center spacing (mm)
            <input type="text" inputMode="text" maxLength={128} required aria-invalid={!spaced}
              value={spacing} onChange={event => setSpacing(event.currentTarget.value)} />
          </label>
        </div>
        <p>Count includes the original. Negative spacing reverses the direction.</p>
        {!spaced && <p role="status">Enter a nonzero spacing, such as 40 mm or 2 in.</p>}
        <button type="submit" disabled={!valid}>Create pattern</button>
      </form>
    </details>}
  </>;
}
