import type { BooleanMode } from "../geometry/solid";
import type { overhangReport } from "../prepare/support";
import { useEffect, useMemo, useState } from "react";
import type { ObjectNode, Vec3 } from "../create/design";
import type { MeshData } from "../geometry/mesh";
import type { IssueEdge, MeshInspection, MeshReport } from "../geometry/topology";
import type { RepairPreview } from "../geometry/worker";
import type { FitReport, Placement } from "../prepare/plate";
import { checkBuildPlate, inspectMesh } from "./geometry-client";
import { NumericField } from "./numeric-field";
import { useLevel } from "./level";

const mm = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const integers = new Intl.NumberFormat();
const emptyFits: FitReport[] = [];
const dimensions = (size: Vec3) => size.map(value => mm.format(value)).join(" × ") + " mm";

export function usePlateReport(enabled: boolean, objects: ObjectNode[], plate: Vec3, meshes: Record<string, MeshData>, diameter?: number) {
  const [scan, setScan] = useState<{ signature: string; fits: FitReport[]; error?: string }>();
  const [recheck, setRecheck] = useState(0);
  const signature = useMemo(() => JSON.stringify([recheck, plate, diameter, objects.map(o => [o.id, o.transform, o.source])]),
    [recheck, plate, diameter, objects]);
  useEffect(() => {
    if (!enabled || !objects.length) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void checkBuildPlate(objects, plate, meshes, diameter).then(fits => {
        if (active) setScan({ signature, fits });
      }, () => {
        if (active) setScan({ signature, fits: [], error: "Could not check the build plate. Try checking again." });
      });
    }, 75);
    return () => { active = false; clearTimeout(timer); };
  }, [enabled, signature, objects, plate, meshes, diameter]);

  const current = enabled && scan?.signature === signature ? scan : undefined;
  return { fits: current?.fits ?? emptyFits, error: current?.error, scanning: enabled && !!objects.length && !current,
    retry: () => setRecheck(value => value + 1) };
}

export function PrepareTools({ plate, change, count, scanning, fitIssues, error, retry }: {
  plate: Vec3; change: (plate: Vec3) => void; count: number; scanning: boolean;
  fitIssues: number; error?: string; retry: () => void;
}) {
  return <>
    <div className="panel-kicker"><span className="live-dot" /> Print Studio</div>
    <h1>Check your model</h1>
    <p className="prepare-intro">Check whether your model fits and look for gaps or other surface issues.</p>
    <fieldset className="plate-fields"><legend>Build space <small>mm</small></legend>
      <div className="inputs">{["Width", "Depth", "Height"].map((axis, i) =>
        <NumericField key={axis} label={axis} value={plate[i]} min={1} max={5000}
          onCommit={value => { const next: Vec3 = [...plate]; next[i] = value; change(next); }} />)}
      </div>
    </fieldset>
    <div className={`plate-summary${fitIssues ? " caution" : ""}`} role="status">
      {!count ? "Add an object to start checking the plate." : scanning ? "Checking build space…" :
        error ? error : fitIssues ? `${fitIssues} of ${count} need positioning or resizing` :
          count === 1 ? "The object is within the build space." : "All objects are within the build space."}
      {error && <button onClick={retry}>Check again</button>}
    </div>
  </>;
}

function labels(report: MeshReport): [number, string, IssueEdge?][] {
  return [
    [report.boundaryEdges, "Open edges", "opening"],
    [report.nonManifoldEdges, "Edges shared by more than two faces", "shared"],
    [report.windingConflicts, "Edges with backwards faces", "winding"],
    [report.degenerateFaces, "Collapsed triangles"],
    [report.duplicateFaces, "Duplicate triangles"],
  ];
}

function Inspection({ report, issue, pickIssue }: {
  report: MeshReport; issue?: IssueEdge | null; pickIssue?: (issue: IssueEdge | null) => void;
}) {
  if (report.limited) return <p className="prepare-copy">Detailed mesh checks are available for models up to 350,000 triangles. Plate fit can still be checked.</p>;
  const issues = labels(report).filter(([count]) => count > 0);
  return <>
    <p className={`prepare-copy${issues.length || report.manifold === "rejected" ? " warning-text" : ""}`}>
      {issues.length ? "This model has surface issues to review." : report.manifold === "solid"
        ? "The solid-mesh check passed."
        : report.manifold === "rejected" ? "The geometry engine could not verify this as a solid." :
          "The edge checks passed. Solid verification is unavailable."}
    </p>
    {issues.length > 0 && <ul className="mesh-issues">{issues.map(([count, label, key]) =>
      <li key={label}>{key && pickIssue
        ? <button className="issue-button" aria-pressed={issue === key} onClick={() => pickIssue(issue === key ? null : key)}>
          <span>{label}</span><strong>{integers.format(count)}</strong>
        </button> : <><span>{label}</span><strong>{integers.format(count)}</strong></>}</li>)}</ul>}
    <p className="prepare-detail">{integers.format(report.triangles)} triangles{report.shells ? ` · ${integers.format(report.shells)} surface ${report.shells === 1 ? "shell" : "shells"}` : ""}</p>
  </>;
}

export function useSurfaceReport(mesh?: MeshData) {
  const [outcome, setOutcome] = useState<{ mesh: MeshData; inspection?: MeshInspection }>();
  useEffect(() => {
    if (!mesh) return;
    let active = true;
    void inspectMesh(mesh).then(inspection => {
      if (active) setOutcome({ mesh, inspection });
    }, () => {
      if (active) setOutcome({ mesh });
    });
    return () => { active = false; };
  }, [mesh]);
  return outcome?.mesh === mesh ? outcome : undefined;
}

export type ActiveRepair = { result: RepairPreview; showAfter: boolean };
export function PreparePanel({ selected, mesh, fit, scanning, activeRepair, preview, place,
  showAfter, apply, discard, surface, issue, pickIssue, booleanOptions, support }: {
  selected?: ObjectNode; mesh?: MeshData; fit?: FitReport; scanning: boolean;
  activeRepair: ActiveRepair | null; preview: (extended?: boolean) => void; place: (action: Placement) => void;
  showAfter: (value: boolean) => void; apply: () => void; discard: () => void;
  surface?: ReturnType<typeof useSurfaceReport>; issue: IssueEdge | null;
  pickIssue: (issue: IssueEdge | null) => void;
  booleanOptions: { objects: ObjectNode[]; tool: string; choose: (id: string) => void; apply: (mode: BooleanMode) => void };
  support: { angle: number; changeAngle: (angle: number) => void; report?: ReturnType<typeof overhangReport>;
    scan: () => void; clear: () => void; setup: () => void };

}) {
  const { more } = useLevel();
  const report = surface?.inspection?.report;
  if (!selected) return <div className="no-selection"><h2>Select an object</h2>
    <p>Choose a model on the plate or in the object list to check its shape and placement.</p></div>;

  if (activeRepair) {
    const { result } = activeRepair;
    const scaled = (size: Vec3) => dimensions(size.map((value, i) => value * selected.transform.scale[i]) as Vec3);
    const sizeChanged = !!mesh && mesh.dimensionsMm.some((value, i) =>
      Math.abs(value - result.mesh.dimensionsMm[i]) * selected.transform.scale[i] > 0.001);
    return <div className="prepare-checks">
      <h2>Review the repair</h2>
      <p className="prepare-copy">Use the 3D preview to compare both versions. Your original model will be kept.</p>
      <div className="preview-toggle" aria-label="Repair comparison">
        <button aria-pressed={!activeRepair.showAfter} onClick={() => showAfter(false)}>Before</button>
        <button aria-pressed={activeRepair.showAfter} onClick={() => showAfter(true)}>After</button>
      </div>
      <div className="compare-size"><span>Before <strong>{mesh ? scaled(mesh.dimensionsMm) : "—"}</strong></span>
        <span>After <strong>{scaled(result.mesh.dimensionsMm)}</strong></span></div>
      {sizeChanged && <p className="prepare-copy warning-text">This repair changes the model’s overall size.</p>}
      <ul className="mesh-issues">
        {result.changes.closedHoles > 0 && <li>Closed {result.changes.closedHoles} planar {result.changes.closedHoles === 1 ? "opening" : "openings"}</li>}
        {result.changes.removed > 0 && <li>Removed {result.changes.removed} collapsed or duplicate triangles</li>}
        {result.changes.reversed > 0 && <li>Corrected {result.changes.reversed} face directions</li>}
      </ul>
      <Inspection report={activeRepair.showAfter ? result.after : result.before} />
      <div className="prepare-actions"><button className="primary" onClick={apply}>Apply repair</button>
        <button onClick={discard}>Discard preview</button></div>
    </div>;
  }

  const outside = fit?.outside.some(Boolean);
  const tooLarge = fit?.exceeds.some(Boolean);
  const size = fit?.size;
  return <div className="prepare-checks">
    <h2>{selected.name}</h2>
    <section>
      <h3>Build-space fit</h3>
      {scanning ? <p className="prepare-copy" role="status">Checking placement…</p> :
        !fit ? <p className="prepare-copy">Fit information is unavailable.</p> : <>
          <p className={`prepare-copy${outside || fit.floatingMm ? " warning-text" : ""}`}>
            {tooLarge ? "The model is too large in this orientation. Try turning it or changing its size in Design." :
              outside ? "Part of the model is outside the build space. Move or drop it onto the plate." :
                fit.floatingMm ? `The model is ${mm.format(fit.floatingMm)} mm above the plate.` : "The model fits and touches the plate."}
          </p>
          {size && <p className="prepare-detail">{dimensions(size)}</p>}
        </>}
      <div className="prepare-actions"><button onClick={() => place("drop")}>Drop onto plate</button>
        <button onClick={() => place("center")}>Center on plate</button></div>
    </section>
    <section>
      <h3>Orientation</h3>
      <p className="prepare-copy">Lay flat looks for a broad face that fits. You can also turn the model yourself.</p>
      <div className="prepare-actions"><button className="primary" onClick={() => place("lay-flat")}>Lay flat</button>
        <button title="Rotate 90 degrees around the X axis" onClick={() => place("turn-x")}>{more ? "Turn X" : "Tip forward"}</button>
        <button title="Rotate 90 degrees around the Y axis" onClick={() => place("turn-y")}>{more ? "Turn Y" : "Tip sideways"}</button>
        <button title="Rotate 90 degrees around the Z axis" onClick={() => place("turn-z")}>{more ? "Turn Z" : "Spin"}</button></div>
    </section>
    {more && booleanOptions.objects.length > 1 && <section>
      <h3>Combine solids</h3>
      <label className="print-field">Second object
        <select value={booleanOptions.tool === selected.id ? "" : booleanOptions.tool}
          onChange={event => booleanOptions.choose(event.currentTarget.value)}>
          <option value="">Choose an object</option>
          {booleanOptions.objects.filter(object => object.id !== selected.id)
            .map(object => <option key={object.id} value={object.id}>{object.name}</option>)}
        </select>
      </label>
      <p className="prepare-detail">Subtract removes the second object from {selected.name}. Undo restores both objects.</p>
      <div className="prepare-actions">
        {([["union", "Join"], ["difference", "Subtract"], ["intersection", "Keep overlap"]] as const)
          .map(([mode, label]) => <button key={mode} disabled={!booleanOptions.objects.some(object =>
            object.id === booleanOptions.tool && object.id !== selected.id)} onClick={() => booleanOptions.apply(mode)}>{label}</button>)}
      </div>
    </section>}
    {more && <section>
      <h3>Support preparation</h3>
      <label className="print-field">Overhang angle from horizontal
        <select value={support.angle} onChange={event => support.changeAngle(Number(event.currentTarget.value))}>
          {[20, 30, 45, 55, 65].map(angle => <option key={angle} value={angle}>{angle}°</option>)}
        </select>
      </label>
      <div className="prepare-actions">
        <button onClick={support.scan}>Check overhangs</button>
        {support.report && <button onClick={support.clear}>Clear highlight</button>}
      </div>
      {support.report && <p className="prepare-detail" role="status">{support.report.faces ?
        `${mm.format(support.report.areaMm2)} mm² of downward-facing surface${support.report.clipped ? " (partial highlight)" : ""}.` :
        "No overhangs found at this angle."}</p>}
      <p className="prepare-detail">Review the generated supports in the layer preview after slicing.</p>
      <button onClick={support.setup}>Enable automatic supports in Slice and print</button>
    </section>}
    <section>
      <h3>Model surface</h3>
      {!mesh ? <p className="prepare-copy">This shape was created from a built-in solid.</p> :
        !surface ? <p className="prepare-copy" role="status">Checking the model surface…</p> :
          !report ? <p className="prepare-copy">Could not inspect this model.</p> : <>
            <Inspection report={report} issue={issue} pickIssue={pickIssue} />
            {surface.inspection?.clipped && <p className="prepare-detail">The viewport shows a subset of the affected edges.</p>}
            {!report.limited && <div className="prepare-actions">
              <button onClick={() => preview()}>Preview a repair</button>
              {report.boundaryEdges > 0 && <button onClick={() => preview(true)}>Preview extended repair</button>}
            </div>}
          </>}
      {!!selected.source && selected.source.kind === "mesh" && !!selected.source.repairInputs?.length &&
        <p className="prepare-detail">Original and previous repair versions retained.</p>}
    </section>
  </div>;
}
