import { useState, type FormEvent } from "react";
import { defaultCustomPrinter, firmwareLabels, profileRanges, validateCustomPrinter, type CustomPrinter } from "../print/custom-printer";

const labels: Record<keyof typeof profileRanges, string> = {
  width: "Width (mm)", depth: "Depth (mm)", height: "Build height (mm)", xySpeed: "Maximum XY speed (mm/s)",
  acceleration: "Maximum XY acceleration (mm/s²)", nozzleMax: "Nozzle temperature limit (°C)",
  bedMax: "Bed temperature limit (°C)",
};
export function CustomPrinterEditor({ profile, save, close }: {
  profile?: CustomPrinter; save: (value: CustomPrinter) => void; close: () => void;
}) {
  const [value, setValue] = useState<CustomPrinter>(profile ?? defaultCustomPrinter);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const parsed = { ...value, name: value.name.trim() };
      validateCustomPrinter(parsed);
      save(parsed);
    } catch (error) { setError((error as Error).message); }
  }
  function numberField(key: keyof typeof profileRanges, label = labels[key]) {
    const [min, max] = profileRanges[key];
    return <label className="print-field" key={key}>{label}
      <input type="number" min={min} max={max} step="1" required value={Number.isNaN(value[key]) ? "" : value[key]}
        onChange={event => {
          const number = event.currentTarget.valueAsNumber;
          setError("");
          setValue(previous => ({ ...previous, [key]: number,
            ...(key === "width" && previous.shape === "circle" ? { depth: number } : {}) }));
        }} />
    </label>;
  }
  return <form className="print-options custom-printer" onSubmit={submit} aria-label="Custom FFF printer profile">
    <h2>Custom FFF printer</h2>
    <fieldset>
      <legend>Printer and firmware</legend>
      <label className="print-field">Profile name
        <input required maxLength={60} value={value.name} onChange={event => setValue({ ...value, name: event.target.value })} />
      </label>
      <label className="print-field">Firmware
        <select value={value.firmware} onChange={event => setValue({ ...value, firmware: event.target.value as CustomPrinter["firmware"] })}>
          {Object.entries(firmwareLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <p className="prepare-detail">One extruder · 0.4 mm nozzle · 1.75 mm filament</p>
    </fieldset>
    <fieldset>
      <legend>Build plate</legend>
      <label className="print-field">Bed shape
        <select value={value.shape} onChange={event => {
          const shape = event.target.value as CustomPrinter["shape"];
          setValue({ ...value, shape, ...(shape === "circle" ? { depth: value.width, origin: "center" } : {}) });
        }}>
          <option value="rectangle">Rectangle</option><option value="circle">Round</option>
        </select>
      </label>
      <label className="print-field">Where firmware places X0 Y0
        <select value={value.origin} disabled={value.shape === "circle"}
          onChange={event => setValue({ ...value, origin: event.target.value as CustomPrinter["origin"] })}>
          <option value="front-left">Front-left corner</option><option value="center">Center of the bed</option>
        </select>
      </label>
      {numberField("width", value.shape === "circle" ? "Diameter (mm)" : undefined)}
      {value.shape === "rectangle" && numberField("depth")}
      {numberField("height")}
    </fieldset>
    <fieldset>
      <legend>Machine limits</legend>
      <p className="prepare-detail">Use the limits from your printer’s manual or firmware configuration.</p>
      {(["xySpeed", "acceleration", "nozzleMax", "bedMax"] as const).map(key => numberField(key))}
    </fieldset>
    {error && <p role="alert" className="warning-text">{error}</p>}
    <div className="prepare-actions">
      <button className="primary" type="submit">Use this profile</button>
      <button type="button" onClick={close}>Cancel</button>
    </div>
  </form>;
}
