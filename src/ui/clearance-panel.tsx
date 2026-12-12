import type { ClearanceReading } from "../geometry/solid";
import { NumericField } from "./numeric-field";

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });

export function ClearancePanel({ names, reading, targetMm, onTarget, onClose }: {
  names: string[];
  reading: ClearanceReading;
  targetMm: number;
  onTarget: (value: number) => void;
  onClose: () => void;
}) {
  const result = reading.kind === "overlapping" ? "Overlapping" : reading.kind === "touching" ? "Touching" : "Separated";
  const meetsTarget = reading.kind === "separated" && reading.gapMm >= targetMm - 0.000001;
  const volume = reading.kind === "overlapping" && reading.volumeMm3 < 0.000001
    ? "< 0.000001" : reading.kind === "overlapping" ? number.format(reading.volumeMm3) : undefined;
  return <section className="ruler-options clearance-panel" aria-label="Clearance analysis">
    <strong>Clearance analysis</strong>
    <span>{names.join(" · ")}</span>
    <output aria-live="polite">
      <strong>{result}</strong>
      <span>Minimum gap {number.format(reading.gapMm)} mm</span>
      {volume && <span>Shared volume {volume} mm³</span>}
      {reading.kind === "separated" && <span>{meetsTarget ? "Meets minimum clearance" : "Below minimum clearance"}</span>}
    </output>
    <NumericField label="Minimum clearance (mm)" value={targetMm} onCommit={onTarget} min={0.001} max={1000} quantity="length" />
    <button type="button" onClick={onClose}>Close clearance</button>
  </section>;
}
