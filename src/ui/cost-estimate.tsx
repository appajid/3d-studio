import { createContext, useContext, useEffect, useRef, useState } from "react";
import { costLabels, costLimit, currencyForLocale, estimateCost, readJob, readRates, type CostJob, type CostRates, type CostUsage, type ProjectCosting } from "../print/cost";
import { useLevel } from "./level";
import { NumericField } from "./numeric-field";
import { readPreference, readProjectNote, writePreference, writeProjectNote } from "./preferences";

const activeGapMs = 60_000;
const tickMs = 15_000;

/** Counts minutes in which someone was really working in Design or AI Studio. */
export function useDesignTime(projectId: string, active: boolean) {
  const lastInput = useRef(0);
  useEffect(() => {
    if (!active) return;
    const touch = () => { lastInput.current = Date.now(); };
    const timer = setInterval(() => {
      if (Date.now() - lastInput.current > activeGapMs) return;
      const seconds = Number(readProjectNote("design-seconds", projectId)) || 0;
      writeProjectNote("design-seconds", projectId, seconds + tickMs / 1000);
    }, tickMs);
    window.addEventListener("pointerdown", touch, true);
    window.addEventListener("keydown", touch, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", touch, true);
      window.removeEventListener("keydown", touch, true);
    };
  }, [projectId, active]);
}

/** Prices kept in the open project. Changing them makes the project unsaved, like any other edit. */
export const CostingContext = createContext<{ costing?: ProjectCosting; change: (costing: ProjectCosting | undefined) => void }>({ change: () => undefined });

export function CostEstimate({ usage, projectId }: { usage: CostUsage; projectId: string }) {
  const { more, all } = useLevel();
  const { costing, change } = useContext(CostingContext);
  const [keep, setKeep] = useState(() => readPreference("cost-private") !== true);
  const [rates, setRates] = useState<CostRates>(() => {
    const saved = costing?.rates ?? readRates(readPreference("cost-rates"));
    return saved.currency ? saved : { ...saved, currency: currencyForLocale(navigator.language) };
  });
  const [job, setJob] = useState<CostJob>(() => readJob(costing?.job ?? readProjectNote("cost-job", projectId)));
  useEffect(() => {
    setJob(readJob(costing?.job ?? readProjectNote("cost-job", projectId)));
    if (costing?.rates) setRates(readRates(costing.rates));
    // Runs when another project opens, not after each price.
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const changeRate = <K extends keyof CostRates>(key: K, value: CostRates[K]) => {
    const next = { ...rates, [key]: value };
    setRates(next);
    // Also the starting prices for the next project.
    writePreference("cost-rates", next);
    if (keep) change({ ...costing, rates: next, job });
  };
  const changeJob = (key: keyof CostJob, value: number) => {
    const next = { ...job, [key]: value };
    setJob(next);
    writeProjectNote("cost-job", projectId, next);
    if (keep) change({ ...costing, rates, job: next });
  };
  const resin = usage.resinMl !== undefined;
  const estimate = estimateCost(usage, rates, job);
  // Stays as the person left it: filling in the first price must not close the list.
  const [open, setOpen] = useState(() => !estimate);
  const money = (amount: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: rates.currency }).format(amount);
  const tracked = Math.round((Number(readProjectNote("design-seconds", projectId)) || 0) / 60);
  const rate = (key: Exclude<keyof CostRates, "currency">, label: string) => {
    const [min, max] = costLimit(key);
    return <NumericField key={key} label={label} value={rates[key]} min={min} max={max} onCommit={value => changeRate(key, value)} />;
  };
  const need = (key: keyof CostJob, label: string) => {
    const [min, max] = costLimit(key);
    return <NumericField key={key} label={label} value={job[key]} min={min} max={max} integer={key === "copies"} onCommit={value => changeJob(key, value)} />;
  };
  const profits = all && (rates.profitPercent > 0 || rates.taxPercent > 0);
  return <section className="cost-estimate" aria-label="Cost estimate">
    <h3>What it costs to make</h3>
    {estimate ? <>
      <p className="cost-total" role="status"><strong>About {money(estimate.each)}</strong>{job.copies > 1 && more && <span> each · {money(estimate.all)} for {job.copies}</span>}</p>
      {more && <dl className="cost-lines">{estimate.lines.map(line => <div key={line.key}><dt>{costLabels[line.key]}</dt><dd>{money(line.amount)}</dd></div>)}</dl>}
      {profits && <dl className="cost-lines cost-price">
        <div><dt>Selling price with {rates.profitPercent}% profit</dt><dd>{money(estimate.price)}</dd></div>
        {rates.taxPercent > 0 && <div><dt>With {rates.taxPercent}% tax</dt><dd>{money(estimate.priceWithTax)}</dd></div>}
      </dl>}
      {estimate.missing.length > 0 && <p className="prepare-detail">Not included: {estimate.missing.join(", ")}.
        {!more && " Choose Intermediate at the top of the window to add them."}</p>}
      {!more && estimate.lines.length > 1 && <p className="prepare-detail">Includes {estimate.lines.map(line => costLabels[line.key].toLowerCase()).join(", ")}.</p>}
    </> : <p className="prepare-detail">{(resin ? usage.resinMl : usage.grams) === undefined ? "The slicer did not report how much material this needs."
      : `Enter what you paid for your ${resin ? "resin" : "filament"} once, and the app will remember it.`}</p>}
    <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Prices{more ? " and time" : ""}</summary>
      <label className="print-field">Currency<select value={rates.currency} onChange={event => changeRate("currency", event.currentTarget.value)}>
        <option value="">Choose a currency</option>
        {Intl.supportedValuesOf("currency").map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>
      <div className="cost-fields">
        {resin ? rate("resinPrice", "Resin price per litre") : <>{rate("spoolPrice", "Price of a spool")}{rate("spoolGrams", "Spool weight (g)")}</>}
        {more && <>
          {rate("powerWatts", "Printer power (W)")}{rate("electricityPrice", "Electricity per kWh")}
          {rate("wearPerHour", "Printer wear per hour")}{rate("failurePercent", "Failed prints (%)")}
          {need("handsOnMinutes", "Setup and clean-up (min)")}{rate("workPerHour", "Your work per hour")}
          {need("designMinutes", "Design time (min)")}{rate("designPerHour", "Your design rate per hour")}
          {need("copies", "How many will you make?")}
        </>}
        {all && <>{need("otherCost", "Other costs")}{rate("profitPercent", "Profit (%)")}{rate("taxPercent", "Tax (%)")}</>}
      </div>
      {more && tracked > 0 && tracked !== job.designMinutes && <button type="button" onClick={() => changeJob("designMinutes", tracked)}>
        Use the {tracked} min you spent designing</button>}
      {more && <p className="prepare-detail">Printing time and your own time are counted separately. Covers everything on this plate.</p>}
      <label className="show-check"><input type="checkbox" checked={keep} onChange={event => {
        const next = event.currentTarget.checked;
        setKeep(next);
        writePreference("cost-private", !next);
        change(next ? { ...costing, rates, job } : undefined);
      }} /> Save these prices in the project file</label>
      {keep && <p className="prepare-detail">Anyone you give the project file to can see them.</p>}
    </details>
  </section>;
}
