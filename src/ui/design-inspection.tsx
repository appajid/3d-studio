import { inspectionMaterials, solidMassGrams, type DesignMaterial } from "../create/material-mass";
import { rectangularBeamDimensions } from "../create/strength";
import { StrengthDiagnostics } from "./strength-diagnostics";
import { useEffect, useMemo, useState } from "react";
import type { ObjectNode } from "../create/design";
import type { DesignMeasurements, SectionAxis, SectionMeasurement } from "../geometry/design-inspection";
import type { MeshData } from "../geometry/mesh";
import { measureDesign, sectionDesign } from "./geometry-client";
import { NumericField } from "./numeric-field";

export type InspectionCut = { id: string; axis: SectionAxis; offset: number; keepLower: boolean; lines?: Float32Array };
type Result<T> = { object: ObjectNode; mesh?: MeshData; value?: T; error?: string };
const axes = ["X", "Y", "Z"] as const;
const unit = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const coordinate = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });
const formatCoordinate = (value: number) => coordinate.format(Math.abs(value) < 0.0000005 ? 0 : value);

export function useDesignInspection(object?: ObjectNode, mesh?: MeshData) {
  const [axis, setAxis] = useState<SectionAxis>(2);
  const [fraction, setFraction] = useState(0.5);
  const [keepLower, setKeepLower] = useState(true);
  const [cutEnabled, setCutEnabled] = useState(true);
  const [showCenterOfMass, setShowCenterOfMass] = useState(true);
  const [measurement, setMeasurement] = useState<Result<DesignMeasurements>>();
  const [sample, setSample] = useState<Result<SectionMeasurement> & { axis: SectionAxis; offset: number }>();
  const current = object && measurement?.object === object && measurement.mesh === mesh ? measurement : undefined;
  const minimum = current?.value?.min[axis], maximum = current?.value?.max[axis];
  const offset = minimum === undefined || maximum === undefined || maximum <= minimum
    ? undefined : minimum + fraction * (maximum - minimum);
  const readySample = object && sample?.object === object && sample.mesh === mesh &&
    sample.axis === axis && sample.offset === offset ? sample : undefined;
  useEffect(() => {
    if (!object) return;
    let current = true;
    void measureDesign(object, mesh).then(
      value => { if (current) setMeasurement({ object, mesh, value }); },
      error => { if (current) setMeasurement({ object, mesh, error: error.message }); },
    );
    return () => { current = false; };
  }, [object, mesh]);
  useEffect(() => {
    if (!object || !cutEnabled || offset === undefined) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void sectionDesign(object, axis, offset, mesh).then(
        value => { if (current) setSample({ object, mesh, axis, offset, value }); },
        error => { if (current) setSample({ object, mesh, axis, offset, error: error.message }); },
      );
    }, 70);
    return () => { current = false; window.clearTimeout(timer); };
  }, [object, mesh, axis, offset, cutEnabled]);
  const name = object?.id, lines = readySample?.value?.lines;
  const view = useMemo<InspectionCut | undefined>(() =>
    name && cutEnabled && offset !== undefined ? { id: name, axis, offset, keepLower, lines } : undefined,
  [name, cutEnabled, offset, axis, keepLower, lines]);
  return {
    axis, setAxis, minimum, maximum, offset, fraction, setFraction, keepLower, setKeepLower, cutEnabled, setCutEnabled,
    current, sample: readySample, view, showCenterOfMass, setShowCenterOfMass,
    centerOfMass: showCenterOfMass ? current?.value?.centerOfMassMm : undefined,
    reset() { setAxis(2); setFraction(0.5); setKeepLower(true); setCutEnabled(true); setShowCenterOfMass(true); },
  };
}

function MassEstimate({ volumeMm3, assigned }: { volumeMm3?: number; assigned?: DesignMaterial }) {
  const [material, setMaterial] = useState<DesignMaterial | "custom">(assigned ?? "pla");
  const [custom, setCustom] = useState("");
  const density = material === "custom" ? Number(custom) : inspectionMaterials[material].density;
  const invalidDensity = material === "custom" && (!Number.isFinite(density) || density <= 0);
  const mass = solidMassGrams(volumeMm3, density);
  return <fieldset><legend>Material mass estimate</legend>
    {volumeMm3 === undefined ? <p>Available for solids with a verified volume.</p> : <>
      <label className="print-field">Material
        <select value={material} onChange={event => setMaterial(event.currentTarget.value as DesignMaterial | "custom")}>
          {Object.entries(inspectionMaterials).map(([id, entry]) => <option key={id} value={id}>{entry.label}</option>)}
          <option value="custom">Custom density</option>
        </select>
      </label>
      {material === "custom" && <label className="number-field">
        <span>Density (g/cm³)</span>
        <input type="number" step="any" inputMode="decimal" value={custom}
          aria-invalid={invalidDensity}
          onChange={event => setCustom(event.currentTarget.value)} />
      </label>}
      <dl aria-live="polite">
        {material !== "custom" && <><dt>Density</dt><dd>{coordinate.format(density)} g/cm³</dd></>}
        <dt>Estimated solid mass</dt>
        <dd>{mass === undefined ? "Unavailable" : mass < 0.000001 ? "Less than 0.000001 g" : `${coordinate.format(mass)} g`}</dd>
      </dl>
      {invalidDensity && <p>Enter a density greater than zero.</p>}
      <p>Uses the whole model volume at uniform density. Print Studio estimates filament for the sliced job.</p>
    </>}
  </fieldset>;
}

export function DesignInspection({ object, inspection, close, split, busy }: {
  object: ObjectNode; inspection: ReturnType<typeof useDesignInspection>;
  close: () => void; split?: (axis: SectionAxis, offset: number) => void; busy: boolean;
}) {
  const { current, sample, minimum, maximum, offset } = inspection;
  const measurements = current?.value;
  const section = sample?.value;
  const centerOfMass = measurements?.centerOfMassMm;
  const beam = measurements?.volumeStatus === "verified" ? rectangularBeamDimensions(object) : undefined;
  return <div className="design-inspection" aria-label="Design inspection">
    <div className="panel-kicker">Inspect</div>
    <h2>{object.name}</h2>
    {!current && <p role="status">Measuring model…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {measurements && <>
      <dl>
        <dt>Size along X, Y, Z</dt>
        <dd>{measurements.max.map((value, i) => unit.format(value - measurements.min[i])).join(" × ")} mm</dd>
        <dt>Surface area</dt><dd>{unit.format(measurements.areaMm2)} mm²</dd>
        <dt>Whole-part volume</dt><dd>{measurements.volumeMm3 === undefined ? "Unavailable" : `${unit.format(measurements.volumeMm3)} mm³`}</dd>
      </dl>
      {measurements.volumeStatus === "open-or-invalid" && <p>Volume requires a closed, consistently oriented solid. Use Print Studio to inspect the mesh.</p>}
      {measurements.volumeStatus === "limited" && <p>This model is too detailed for a closed-solid volume check.</p>}
      <MassEstimate key={`${object.id}/${object.designMaterial ?? ""}`} assigned={object.designMaterial} volumeMm3={object.role !== "hole" && measurements.volumeStatus === "verified" ? measurements.volumeMm3 : undefined} />
      <fieldset><legend>Center of mass</legend>
        {centerOfMass ? <>
          <p>Whole solid at uniform density. Coordinates are relative to the build plate.</p>
          <dl className="center-of-mass-coordinates" aria-label="Center-of-mass coordinates">
            {axes.map((axis, i) => <div key={axis}><dt>{axis}</dt>
              <dd>{formatCoordinate(centerOfMass[i])} mm</dd></div>)}
          </dl>
          <label className="design-proportions"><input type="checkbox" checked={inspection.showCenterOfMass}
            onChange={event => inspection.setShowCenterOfMass(event.currentTarget.checked)} /> Show center-of-mass marker</label>
        </> : <p>Unavailable without a verified solid volume.</p>}
      </fieldset>
      {beam && <StrengthDiagnostics key={object.id} dimensions={beam} />}
      <fieldset><legend>Section view</legend>
        <label className="design-proportions"><input type="checkbox" checked={inspection.cutEnabled}
          onChange={event => inspection.setCutEnabled(event.currentTarget.checked)} /> Show cutaway</label>
        {inspection.cutEnabled && <>
          <label className="print-field">Cut along axis
            <select value={inspection.axis} onChange={event => {
              inspection.setAxis(Number(event.currentTarget.value) as SectionAxis);
              inspection.setFraction(0.5);
            }}>{axes.map((axis, i) => <option key={axis} value={i}>{axis}</option>)}</select>
          </label>
          {offset !== undefined && minimum !== undefined && maximum !== undefined ? <>
            <label className="print-field">Move section
              <input type="range" min={0} max={1} step={0.001} value={inspection.fraction}
                aria-valuetext={`${unit.format(offset)} mm along ${axes[inspection.axis]}`}
                onChange={event => inspection.setFraction(Number(event.currentTarget.value))} />
            </label>
            <NumericField label="Section position" quantity="length" value={offset} min={minimum} max={maximum}
              onCommit={position => inspection.setFraction((position - minimum) / (maximum - minimum))} />
            <button type="button" onClick={() => inspection.setKeepLower(!inspection.keepLower)}>Flip visible side</button>
            {!sample ? <p role="status">Measuring section…</p> : sample.error ? <p role="alert">{sample.error}</p>
              : section && <dl aria-live="polite">
                <dt>Outline length</dt><dd>{unit.format(section.lengthMm)} mm</dd>
                <dt>Section area</dt><dd>{section.areaMm2 === undefined || measurements.volumeStatus !== "verified"
                  ? "Unavailable" : `${unit.format(section.areaMm2)} mm²`}</dd>
              </dl>}
            {split && measurements.volumeStatus === "verified" && <button type="button"
              disabled={busy || offset <= minimum || offset >= maximum || !section?.areaMm2}
              title="Creates two mesh objects. Undo restores the original."
              onClick={() => split(inspection.axis, offset)}>Split into two meshes</button>}
          </> : <p>Choose an axis with measurable thickness.</p>}
        </>}
      </fieldset>
    </>}
    <button type="button" onClick={close} disabled={busy}>Close inspection</button>
  </div>;
}
