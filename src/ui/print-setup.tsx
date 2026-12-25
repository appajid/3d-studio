import { isPrusaModel } from "../print/prusa-routes";
import type { ObjectNode } from "../create/design";
import { ObjectTuningPanel } from "./object-tuning";
import { coreChoices, coreNumbers, coreOverrides, type CoreChoicesField, type CoreControls } from "../print/core-controls";
import { extendedBambuModel, isLocalBambuModel } from "../printer/bambu-models";
import { useState } from "react";
import { CostEstimate } from "./cost-estimate";
import { useLevel } from "./level";
import { BambuHandoff } from "./bambu-handoff";
import type { HandoffRequest, HandoffResult } from "../printer/bambu";
import type { EngineStatus, SliceSummary } from "../print/api";
import { isBambuOfflineModel, defaultPrintSettings, materials, overrideSpecs, printers, printPrinterFor, resolveSettings,
  type OverrideKey, type PrintSettings, type PrinterId } from "../print/setup";

const quantity = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
type IntentField = "detail" | "finish" | "strength" | "speed" | "materialUse" | "supports";
const intentOverrides: Partial<Record<IntentField, OverrideKey>> = {
  detail: "layer_height", finish: "outer_wall_speed", strength: "wall_loops",
  speed: "outer_wall_speed", materialUse: "sparse_infill_density",
};
const choices: { field: IntentField; label: string; plain: string; description: string; values: Record<string, string> }[] = [
  { field: "detail", label: "Surface detail", plain: "How fine should it look?", description: "Finer layers show more detail and usually take longer.",
    values: { draft: "Draft", standard: "Standard", fine: "Fine", "ultra-fine": "Ultra Fine" } },
  { field: "finish", label: "Surface finish", plain: "How smooth should the outside be?", description: "Smoother finishes slow the outer walls and top surfaces.",
    values: { standard: "Standard", smooth: "Smooth", "extra-smooth": "Extra Smooth" } },
  { field: "strength", label: "Strength", plain: "How strong should it be?", description: "More walls and internal fill can make a part stronger.",
    values: { light: "Lightweight", balanced: "Balanced", strong: "Strong", "extra-strength": "Extra Strength" } },
  { field: "speed", label: "Printing pace", plain: "How fast should it print?", description: "Slower paths give the printer more time to place material.",
    values: { quiet: "Quiet", normal: "Normal", fast: "Fast" } },
  { field: "materialUse", label: "Material use", plain: "Save material?", description: "Economical uses less internal fill at the selected strength.",
    values: { balanced: "Balanced", economical: "Economical" } },
  { field: "supports", label: "Supports", plain: "Props under overhanging parts", description: "Temporary structures hold up areas that would otherwise print in mid-air.",
    values: { automatic: "Automatic", "only-where-needed": "Only Where Needed", off: "Off" } },
];

function TuningValue({ value, field, change }: { value?: number; field: OverrideKey; change: (value?: number) => void }) {
  const rule = overrideSpecs[field];
  const [message, setMessage] = useState("");
  return <div className="print-tuning">
    <label>{rule.label}<small>{rule.unit}</small>
      <input key={value ?? "auto"} type="number" min={rule.min} max={rule.max} step={rule.step}
        aria-label={rule.label} defaultValue={value} placeholder="Preset"
        onBlur={event => {
          const raw = event.currentTarget.value.trim();
          const number = Number(raw);
          if (!event.currentTarget.validity.valid || (raw && (number < rule.min || number > rule.max ||
              (rule.whole && !Number.isInteger(number))))) {
            setMessage(`Enter ${rule.min} to ${rule.max} ${rule.unit}.`);
            return;
          }
          setMessage("");
          change(raw ? number : undefined);
        }}
        onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    </label>
    {message && <small role="status" className="warning-text">{message}</small>}
  </div>;
}
export function PrintOptions({ settings, change, disabled, editCustom, importCustom, exportCustom, objects }: {
  settings: PrintSettings; change: (value: PrintSettings) => void; disabled: boolean;
  objects: ObjectNode[]; editCustom: () => void; importCustom: () => void; exportCustom: () => void;
}) {
  const { level, more, all } = useLevel();
  const [query, setQuery] = useState("");
  const printer = printPrinterFor(settings);
  const externalControls = isBambuOfflineModel(settings.printer) || isPrusaModel(settings.printer);
  const catalog = Object.entries(printers).filter(([id, target]) => id === "custom"
    ? Boolean(settings.customPrinter)
    : id === settings.printer || target.label.toLowerCase().includes(query.trim().toLowerCase()));
  const custom = Object.keys(settings.overrides).length;
  const coreCount = Object.keys(settings.core ?? {}).length;
  const tuned = Object.keys(settings.objectTuning ?? {}).length + Object.keys(settings.materialTuning ?? {}).length +
    Object.keys(settings.purge ?? {}).length;
  function updateCore(field: keyof CoreControls, value: string | number | undefined) {
    const core = { ...settings.core, ...(value === undefined ? {} : { [field]: value }) };
    if (value === undefined) delete core[field];
    const { core: previous, ...rest } = settings;
    change(Object.keys(core).length ? { ...rest, core } : rest);
  }
  let resolved: ReturnType<typeof resolveSettings> | undefined;
  try { resolved = settings.printer ? resolveSettings(settings) : undefined; } catch { /* Show error in review panel */ }
  return <div className="print-options" inert={disabled}>
    <div className="panel-kicker"><span className="live-dot" /> Print Studio</div>
    <h1>Set up your print</h1>
    <label className="print-field">Find a printer
      <input type="search" placeholder="Brand or model" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <label className="print-field">Printer · 0.4 mm nozzle
      <select aria-label="Printer" value={settings.printer}
        onChange={event => change({ ...settings, printer: event.target.value as PrinterId | "" })}>
        <option value="">Choose your printer</option>
        {catalog.map(([id, target]) => <option value={id} key={id}>{id === "custom" ? settings.customPrinter!.name : target.label}</option>)}
      </select>
    </label>
    {(more || settings.customPrinter) && <div className="prepare-actions">
      <button type="button" onClick={editCustom}>{settings.customPrinter ? "Edit custom printer" : "Create custom printer"}</button>
      <button type="button" onClick={importCustom}>Import printer profile</button>
      {settings.customPrinter && <button type="button" onClick={exportCustom}>Export printer profile</button>}
    </div>}
    {!!printer?.bed && settings.printer !== "custom" && <p className="prepare-detail">Build surface · {printer.bed}</p>}
    {printer && !isLocalBambuModel(settings.printer) && <p className="prepare-detail">
      {"machineBounds" in printer ? "Offline slicing · primary nozzle" : "Offline slicing and G-code export"}
    </p>}
    {extendedBambuModel(settings.printer) && <p className="prepare-detail">One material on the primary nozzle</p>}
    <label className="print-field">Material
      <select aria-label="Material" value={settings.material}
        onChange={event => change({ ...settings, material: event.target.value as PrintSettings["material"] })}>
        {Object.entries(materials).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select>
    </label>
    {!!printer && <p className="prepare-detail">{printer.materials[settings.material].split(" @")[0]}</p>}
    {!more && custom + coreCount + tuned > 0 && <p className="prepare-copy custom-notice" role="status">Custom settings are in use. Choose Advanced at the top of the window to see them.</p>}
    {more && custom > 0 && <p className="prepare-copy">{custom} custom {custom === 1 ? "value stays" : "values stay"} active at every level.</p>}
    {choices.map(({ field, label, plain, description, values }) =>
      <label className="print-field" key={field}>{more ? label : plain}
        <select aria-label={more ? label : plain} value={settings[field]} onChange={event => change({ ...settings, [field]: event.target.value })}>
          {Object.entries(values).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select>
        {more && <small>{description}</small>}
        {intentOverrides[field] && settings.overrides[intentOverrides[field]] !== undefined &&
          <small>{field === "finish" || field === "strength" || field === "speed"
            ? "A custom value still controls part of this choice." : "A custom value still controls this choice."}</small>}
      </label>)}
    {more && <section className="print-override-section">
      <h2>Custom values</h2>
      <p className="prepare-copy">Leave a field blank to use the selected preset.</p>
      {(Object.keys(overrideSpecs) as OverrideKey[]).map(field =>
        <TuningValue key={field} value={settings.overrides[field]} field={field}
          change={value => {
            if (value === settings.overrides[field]) return;
            const overrides = { ...settings.overrides };
            if (value === undefined) delete overrides[field]; else overrides[field] = value;
            change({ ...settings, overrides });
          }} />)}
      {custom > 0 && <button onClick={() => change({ ...settings, overrides: defaultPrintSettings.overrides })}>Reset custom values</button>}
    </section>}
    {more && <section className="print-override-section">
      <h2>Core slicing controls</h2>
      {externalControls && <p className="prepare-copy">These controls require OrcaSlicer.</p>}
      {(Object.keys(coreChoices) as CoreChoicesField[]).map(field => <label className="print-field" key={field}>
        {coreChoices[field].label}
        <select value={settings.core?.[field] ?? ""} disabled={externalControls || (field === "adaptive" && settings.printer !== "p1s")}
          onChange={event => updateCore(field, event.target.value || undefined)}>
          <option value="">Profile default</option>
          {Object.entries(coreChoices[field].choices).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>)}
      {all && (Object.keys(coreNumbers) as (keyof typeof coreNumbers)[]).map(field => {
        const { label, min, max } = coreNumbers[field];
        return <label className="print-field" key={field}>{label}
          <input type="number" min={min} max={max} step={1} disabled={externalControls}
            key={settings.core?.[field] ?? "auto"} placeholder="Profile default" defaultValue={settings.core?.[field]}
            onBlur={event => {
              if (event.currentTarget.validity.valid) updateCore(field, event.currentTarget.value ? event.currentTarget.valueAsNumber : undefined);
              else event.currentTarget.reportValidity();
            }} />
        </label>;
      })}
      {settings.printer === "p1s" && <p className="prepare-copy">Adaptive layers refine slopes on one object. Height-range modifiers use fixed layer height.</p>}
      {coreCount > 0 && <button type="button" onClick={() => {
        const { core, ...rest } = settings;
        change(rest);
      }}>Reset core controls</button>}
    </section>}
    {more && settings.printer === "p1s" && objects.length > 0 &&
      <ObjectTuningPanel objects={objects} settings={settings.objectTuning} update={objectTuning => {
        const { objectTuning: previous, ...rest } = settings;
        change(objectTuning ? { ...rest, objectTuning } : rest);
      }} />}
    {more && settings.printer !== "p1s" && Object.keys(settings.objectTuning ?? {}).length > 0 &&
      <button type="button" onClick={() => {
        const { objectTuning, ...rest } = settings;
        change(rest);
      }}>Clear P1S object overrides</button>}
    {level === "intermediate" && coreCount > 0 && <p className="prepare-copy">{coreCount} advanced slicing controls active.</p>}
    {!more && resolved && <details className="print-resolved">
      <summary>Show details</summary>
      <dl>
        <div><dt>Layer height</dt><dd>{resolved.layer_height} mm</dd></div>
        <div><dt>Outer walls</dt><dd>{resolved.wall_loops}</dd></div>
        <div><dt>Filled inside</dt><dd>{resolved.sparse_infill_density}%</dd></div>
        <div><dt>Outside speed</dt><dd>{resolved.outer_wall_speed} mm/s</dd></div>
        <div><dt>Supports</dt><dd>{resolved.enable_support ? "Where needed" : "None"}</dd></div>
      </dl>
    </details>}
    {all && resolved && <details className="print-resolved">
      <summary>Effective slicer settings</summary>
      <dl>{Object.entries({ ...resolved, ...coreOverrides(settings.core) }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{String(value)}</dd></div>)}</dl>
    </details>}
  </div>;
}

function timeText(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
function ExpectedOutcomes({ settings }: { settings: PrintSettings }) {
  const custom = settings.overrides;
  const surface = custom.layer_height !== undefined ? "Custom layer detail determines how visible the layers are."
    : settings.detail === "ultra-fine" ? "Ultra Fine shows smaller steps on curves and usually takes longer."
    : settings.detail === "draft" ? "Draft usually saves time and leaves more visible layer lines."
    : settings.detail === "fine" ? "Fine reduces visible layer lines and usually takes longer."
    : "Standard balances visible layer lines and print time.";
  const finish = settings.finish === "standard" ? ""
    : custom.outer_wall_speed !== undefined ? "The selected finish slows top surfaces. Your custom outside speed stays active."
    : "The selected finish slows visible walls and top surfaces and can increase print time.";
  const strength = settings.strength === "extra-strength" && custom.sparse_infill_density === undefined
    ? "Extra Strength adds more internal material and can increase print time." : "";
  const pace = settings.speed === "quiet" ? "Quiet slows the printed paths and can increase print time."
    : settings.speed === "fast" ? "Fast can shorten print time and leave more visible surface marks." : "";
  const material = settings.materialUse === "economical"
    ? custom.sparse_infill_density !== undefined ? "Your custom internal fill sets material use."
    : "Economical reduces internal fill at the selected strength." : "";
  const supports = settings.supports === "off" ? "Without supports, areas hanging over empty space may sag."
    : settings.supports === "only-where-needed" ? "Targeted supports can use less material. Check which overhangs are supported in Review."
    : "Automatic supports can add time and material if the model has overhangs.";
  return <section className="print-expectations">
    <h3>What to expect</h3>
    <ul>{[surface, finish, strength, pace, material, supports].filter(Boolean).map(detail => <li key={detail}>{detail}</li>)}</ul>
    <p>Time, filament and cost estimates are available after slicing.</p>
  </section>;
}

export function PrintReview({ engine, preparing, issue, summarizing, busy, hasObjects, job, displayModel, settings,
  check, configure, usePlate, slice, sliceForBambu, cancel, save, handoff, projectId }: {
  projectId: string; engine?: EngineStatus; preparing: boolean; issue?: string; summarizing: boolean; busy: boolean; hasObjects: boolean;
  job?: SliceSummary; displayModel: boolean; settings: PrintSettings; check: () => void; configure: (value: "engine" | "profiles") => void;
  usePlate: () => void; slice: () => void; sliceForBambu: () => void; cancel: () => void; save: () => void;
  handoff: (request: HandoffRequest, finish: (result: HandoffResult) => void) => void;
}) {
  const { more } = useLevel();
  const slicerName = isPrusaModel(settings.printer) ? "PrusaSlicer" : isBambuOfflineModel(settings.printer) ? "Bambu Studio" : "OrcaSlicer";
  return <div className="print-review">
    <div className="panel-kicker">Review</div>
    <h2>{job ? job.partial ? "Partial toolpath" : "Preview ready" : more ? "Before slicing" : "Ready when you are"}</h2>
    {!engine || (engine.ready && !more) ? null : engine.ready ? <details className="engine-status">
      <summary>Local slicer ready</summary>
      <p>{engine.message}</p>
    </details> : <div className={`engine-status ${engine.updating ? "" : "warning-text"}`}>
      <p role="status">{engine.message}</p>
      {!engine.updating && <div className="prepare-actions">
        {engine.needs && <button disabled={busy} onClick={() => configure(engine.needs!)}>{engine.needs === "profiles" ? "Choose preset folder" : `Find ${slicerName}`}</button>}
        <button disabled={busy} onClick={check}>Check again</button>
      </div>}
    </div>}
    <div className="print-review-status">
      {preparing ? <p role="status">Checking the model against this printer…</p> : issue
        ? <p className="warning-text">{issue}</p> : !job && <p><strong>Verified</strong> · The model fits the selected printer’s build space.</p>}
      {issue && displayModel && hasObjects && <button disabled={busy} onClick={usePlate}>Review in Arrange</button>}
    </div>
    {!job && settings.printer && <ExpectedOutcomes settings={settings} />}
    {job && <>
      {job.plateTitle && <p className="prepare-detail">{job.plateTitle}</p>}
      <dl className="print-estimates"><div><dt>{more ? "Estimated time" : "How long it takes"}</dt><dd>{job.seconds === undefined ? "Unavailable" : timeText(job.seconds)}</dd></div>
        <div><dt>{more ? "Estimated filament" : "Filament it uses"}</dt><dd>{job.grams === undefined ? "Unavailable" : `${quantity.format(job.grams)} g`}</dd></div>
        {more && <><div><dt>Estimated length</dt><dd>{job.filamentMm === undefined ? "Unavailable" : `${quantity.format(job.filamentMm / 1000)} m`}</dd></div>
        <div><dt>Layers</dt><dd>{job.layers}</dd></div></>}</dl>
      <CostEstimate usage={{ grams: job.grams, seconds: job.seconds }} projectId={projectId} />
      {job.partial && <p className="warning-text" role="status">Some moves cannot be shown. Open G-code details to see why. Export is unavailable for this preview.</p>}
      {job.warnings.map(warning => <p key={warning} className="prepare-copy warning-text">{warning}</p>)}
      <p className="prepare-copy">{job.printerPreset} · {(job.filamentNames ?? [job.materialPreset]).map(name => name.split(" @")[0]).join(", ")}.</p>
      {isPrusaModel(job.printer) && <ul className="prepare-detail">{job.materials.map(({ tool }) =>
        <li key={tool}>{job.printer === "mk4smmu3" ? "Slot" : "Tool"} {tool + 1} · {job.filamentNames?.[tool]?.split(" @")[0]}</li>)}</ul>}
      {job.nozzleRoutes && <ul className="prepare-detail">{job.nozzleRoutes.map((nozzle, index) =>
        <li key={nozzle}>PrintTool {nozzle + 1} · {job.filamentNames?.[index]?.split(" @")[0]}</li>)}</ul>}
      <button className="primary print-cta" disabled={busy || job.partial} onClick={save}>{more ? "Export G-code" : "Save print file"} <span aria-hidden="true">↗</span></button>
      <p className="prepare-detail">{more ? "Offline G-code file. Check the selected printer before use." : "Copy this file to your printer’s memory card or USB stick. It only suits the printer you chose."}</p>
      {more && <button disabled={busy} onClick={slice}>Slice again</button>}
      {isLocalBambuModel(job.printer) && !job.partial && !job.connectedPackage &&
        <button className="print-cta" disabled={busy} onClick={sliceForBambu}>{more ? "Prepare connected print package" : "Get ready to print over Wi-Fi"}</button>}
      {job.printer === "p1s" && !job.partial && job.connectedPackage &&
        job.materials.length === 1 && job.materials[0].tool === 0 &&
        <BambuHandoff key={job.id} job={job} busy={busy} handoff={handoff} />}
      {job.connectedPackage && <p className="prepare-detail">Open Printer to choose the source for each filament and review the start.</p>}
    </>}
    {!job && !summarizing && isLocalBambuModel(settings.printer) &&
      <button className="print-cta" disabled={busy || !engine?.ready || preparing || !!issue} onClick={sliceForBambu}>
        {more ? "Prepare connected print package" : "Get ready to print over Wi-Fi"}
      </button>}
    {!job && (summarizing
      ? <button className="print-cta" onClick={cancel}>{more ? "Cancel slicing" : "Stop"}</button>
      : <button className="primary print-cta" disabled={busy || !engine?.ready || preparing || !!issue} onClick={slice}>{more ? "Generate layer preview" : "Prepare my print"} <span aria-hidden="true">→</span></button>)}
  </div>;
}
