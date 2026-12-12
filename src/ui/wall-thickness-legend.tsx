import type { WallThicknessMap } from "../geometry/wall-thickness-map";
import { NumericField } from "./numeric-field";

export const thicknessColors = ["#d3444c", "#3983c7", "#a0a0a0"] as const;

export function thicknessBand(distanceMm: number, targetMm: number) {
  if (!Number.isFinite(distanceMm)) return 2;
  return distanceMm < targetMm - 0.00001 ? 0 : 1;
}

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });

export function WallThicknessLegend({ map, targetMm, onTarget, onClose }: {
  map: WallThicknessMap;
  targetMm: number;
  onTarget: (value: number) => void;
  onClose: () => void;
}) {
  let thinCount = 0;
  for (const distance of map.distancesMm) {
    if (thicknessBand(distance, targetMm) === 0) thinCount++;
  }
  const counts = [thinCount, map.distancesMm.length - thinCount - map.unmeasured, map.unmeasured];
  const labels = [`Below ${number.format(targetMm)} mm`, `${number.format(targetMm)} mm or thicker`, "No clear reading"];
  return <section className="ruler-options thickness-legend" aria-label="Wall thickness map legend">
    <strong>Wall thickness map</strong>
    <NumericField label="Minimum wall (mm)" value={targetMm} onCommit={onTarget} min={0.01} max={500} quantity="length" />
    <output aria-live="polite">{map.minMm !== undefined && map.maxMm !== undefined
      ? `Sampled range ${number.format(map.minMm)}–${number.format(map.maxMm)} mm`
      : "No clear wall readings"}</output>
    <ul>
      {labels.map((label, i) => <li key={i}>
        <span className="thickness-swatch" aria-hidden="true" style={{ background: thicknessColors[i] }} />
        {label} · {number.format(counts[i])} patches
      </li>)}
    </ul>
    <button type="button" onClick={onClose}>Close map</button>
  </section>;
}
