import { useState } from "react";
import type { SliceSummary } from "../print/api";
import { routeName, trays, type Filament, type FilamentRoute, type HandoffRequest, type HandoffResult, type Tray } from "../printer/bambu";

export function BambuHandoff({ job, busy, handoff }: {
  job: SliceSummary;
  busy: boolean;
  handoff: (request: HandoffRequest, finish: (result: HandoffResult) => void) => void;
}) {
  const [source, setSource] = useState<"" | "ams" | "external">("");
  const [tray, setTray] = useState<Tray | "">("");
  const [polymer, setPolymer] = useState<Filament | "empty" | "other" | "">("");
  const [sent, setSent] = useState<FilamentRoute>();
  const route: FilamentRoute | undefined = polymer === job.material ?
    source === "external" ? { source, polymer } :
      source === "ams" && tray ? { source, tray, polymer } : undefined : undefined;
  const expected = job.material.toUpperCase();
  return <section className="bambu-handoff" aria-labelledby="bambu-handoff-heading" inert={busy}>
    <h3 id="bambu-handoff-heading">Print with Bambu Connect</h3>
    <p className="prepare-copy">Plan which spool will feed this P1S job. Check the loaded spool on the printer or in Bambu Connect.</p>
    <label className="print-field">Filament source
      <select value={source} onChange={event => {
        setSource(event.currentTarget.value as typeof source);
        setPolymer("");
        setTray("");
        setSent(undefined);
      }}>
        <option value="">Choose a filament source</option>
        <option value="ams">Original AMS · four slots</option>
        <option value="external">External spool</option>
      </select>
    </label>
    {source === "ams" && <label className="print-field">AMS slot for {expected}
      <select value={tray} onChange={event => {
        setTray(event.currentTarget.value ? Number(event.currentTarget.value) as Tray : "");
        setPolymer("");
        setSent(undefined);
      }}>
        <option value="">Choose a slot</option>
        {trays.map(number => <option value={number} key={number}>Slot {number}</option>)}
      </select>
    </label>}
    {(source === "external" || tray !== "") && <label className="print-field">Material loaded there
      <select value={polymer} onChange={event => { setPolymer(event.currentTarget.value as typeof polymer); setSent(undefined); }}>
        <option value="">Check and choose the loaded material</option>
        <option value="pla">PLA</option>
        <option value="petg">PETG</option>
        <option value="empty">Empty</option>
        <option value="other">Other or unknown</option>
      </select>
    </label>}
    {polymer && polymer !== job.material && <p className="warning-text" role="status">
      This job uses {expected}. Choose a source loaded with {expected}.
    </p>}
    {route && <p className="prepare-detail">Job filament · {expected} → {routeName(route)}</p>}
    <button className="print-cta" disabled={!route || busy} onClick={() => {
      if (!route) return;
      setSent(undefined);
      handoff({ sliceId: job.id, route }, result => {
        if (result.state === "handed-off") setSent(result.route);
      });
    }}>Review and open Bambu Connect</button>
    <p className="prepare-detail">Select the same P1S and filament source in Bambu Connect before you start the print.</p>
    {sent && <p className="prepare-copy" role="status">
      Handed off to Bambu Connect. Verify {routeName(sent)} and press Print there.
    </p>}
  </section>;
}
