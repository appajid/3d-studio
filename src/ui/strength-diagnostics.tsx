import { useId, useState } from "react";
import type { Vec3 } from "../create/design";
import { analyzeCantilever, cantileverSection, type BeamAxis } from "../create/strength";

const axes = [0, 1, 2] as const;
const axisNames = ["X", "Y", "Z"] as const;
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });
const format = (value: number) => value < 0.0001 || value >= 1e8 ? value.toExponential(3) : decimal.format(value);
const optionalYieldLabel = "Bending yield stress (MPa, optional)";

export function StrengthDiagnostics({ dimensions }: { dimensions: Vec3 }) {
  const id = useId();
  const [spanAxis, setSpanAxis] = useState<BeamAxis>(() =>
    axes.reduce((longest, axis) => dimensions[axis] > dimensions[longest] ? axis : longest, 0 as BeamAxis));
  const [forceAxis, setForceAxis] = useState<BeamAxis>(2);
  const loadAxis = forceAxis === spanAxis ? (spanAxis === 2 ? 1 : 2) : forceAxis;
  const [force, setForce] = useState("");
  const [modulus, setModulus] = useState("");
  const [yieldStress, setYieldStress] = useState("");
  const section = cantileverSection(dimensions, spanAxis, loadAxis);
  const result = analyzeCantilever(section, { forceN: Number(force), modulusMPa: Number(modulus),
    yieldMPa: yieldStress === "" ? undefined : Number(yieldStress) });

  return <details className="strength-diagnostics">
    <summary>Strength diagnostics</summary>
    <p>Rectangular cantilever with one fixed end and a transverse point load at the free end. Uses a homogeneous, linearly elastic material and small deflections.</p>
    <fieldset className="beam-axes"><legend>Span along local axis</legend>
      {axes.map(axis => <label key={axis}><input type="radio" name={`${id}-span`} checked={spanAxis === axis}
        onChange={() => setSpanAxis(axis)} />{axisNames[axis]}</label>)}
    </fieldset>
    <fieldset className="beam-axes"><legend>Load along local axis</legend>
      {axes.filter(axis => axis !== spanAxis).map(axis => <label key={axis}><input type="radio" name={`${id}-load`}
        checked={loadAxis === axis} onChange={() => setForceAxis(axis)} />{axisNames[axis]}</label>)}
    </fieldset>
    <p>Span {format(section.spanMm)} mm · width {format(section.widthMm)} mm · bending depth {format(section.depthMm)} mm</p>
    <label className="print-field">Tip force (N)
      <input type="number" min="0" step="any" value={force} onChange={event => setForce(event.currentTarget.value)} />
    </label>
    <label className="print-field">Elastic modulus (MPa)
      <input type="number" min="0" step="any" value={modulus} onChange={event => setModulus(event.currentTarget.value)} />
    </label>
    <label className="print-field">{optionalYieldLabel}
      <input type="number" min="0" step="any" value={yieldStress} onChange={event => setYieldStress(event.currentTarget.value)} />
    </label>
    {result ? <dl aria-label="Cantilever results" aria-live="polite">
      <dt>Maximum bending stress</dt><dd>{format(result.bendingMPa)} MPa</dd>
      <dt>Maximum transverse shear stress</dt><dd>{format(result.shearMPa)} MPa</dd>
      <dt>Free-end deflection</dt><dd>{format(result.tipDeflectionMm)} mm</dd>
      {result.bendingYieldRatio !== undefined && <>
        <dt>Yield-to-bending stress ratio</dt><dd>{format(result.bendingYieldRatio)}×
          {result.bendingYieldRatio < 1 ? " · Bending stress exceeds entered yield" : ""}</dd>
      </>}
    </dl> : <p>Enter a positive tip force and elastic modulus. Leave yield stress blank or enter a positive value.</p>}
  </details>;
}
