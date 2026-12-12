import { useEffect, useId, useState } from "react";
import { parseDesignQuantity, type DesignQuantity } from "../create/design-quantity";

const units = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });
const cleanNumber = (value: number) => Number(value.toFixed(6));

export function NumericField({ label, value, min, max, onCommit, quantity, integer }: {
  label: string; value: number; min: number; max: number; onCommit: (value: number) => void;
  quantity?: DesignQuantity;
  integer?: boolean;
}) {
  const [draft, setDraft] = useState(String(cleanNumber(value)));
  const hintId = useId();
  const [issue, setIssue] = useState("");
  useEffect(() => { setDraft(String(cleanNumber(value))); setIssue(""); }, [value]);
  function apply() {
    if (draft === String(cleanNumber(value))) { setIssue(""); return; }
    const parsed = quantity ? parseDesignQuantity(draft, quantity) : Number(draft);
    const range = `${units.format(min)} to ${units.format(max)}`;
    if (!draft.trim() || parsed === undefined || !Number.isFinite(parsed)) {
      setIssue(quantity === "length" ? "Try 25 mm or 1/4 in." : quantity === "angle" ? "Try 45° or 0.5 rad." : range);
      return;
    }
    if (integer && !Number.isInteger(parsed)) { setIssue("Enter a whole number."); return; }
    if (parsed < min || parsed > max) {
      setIssue(quantity ? `Enter ${range}${quantity === "length" ? " mm" : "°"}.` : range);
      return;
    }
    setIssue("");
    if (Math.abs(parsed - value) > 0.0000005) onCommit(parsed);
    setDraft(String(cleanNumber(parsed)));
  }
  return <label className="number-field">
    <span>{label}</span>
    <input type="text" inputMode={quantity ? "text" : "decimal"} aria-label={label} aria-invalid={Boolean(issue)}
      aria-describedby={issue ? hintId : undefined} maxLength={quantity ? 128 : undefined} value={draft}
      onChange={event => { setDraft(event.target.value); setIssue(""); }}
      onBlur={apply} onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") { setDraft(String(cleanNumber(value))); setIssue(""); }
      }} />
    {issue && <small id={hintId} role="status">{issue}</small>}
  </label>;
}

