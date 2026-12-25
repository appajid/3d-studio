import { plainError } from "./preferences";
import { NetworkPrinterPanel } from "./network-printer";
import type { PrintSettings } from "../print/setup";
import type { NetworkProtocol } from "../printer/network";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { filamentChannels } from '../print/filaments';
import { feederLabel } from "../printer/bambu-models";
import { printers } from "../print/setup";
import type { LocalFeed, LocalProgress, LocalStatus } from "../printer/local";
import type { SliceSummary } from "../print/api";

const sourceName = (active: LocalStatus["active"]) =>
  active === "external" ? "External spool" : active === "unloaded" ? "No filament loaded" :
    active === null ? "Unavailable" : `AMS A${active}`;

export function LocalPrinterPanel({ job, settings, disabled }: { job: SliceSummary | undefined; settings: PrintSettings; disabled: boolean }) {
  const panel = useRef<HTMLDialogElement>(null);
  const accessCode = useRef<HTMLInputElement>(null);
  const [host, setHost] = useState("");
  const [open, setOpen] = useState(false);
  const [connection, setConnection] = useState<"bambu" | NetworkProtocol>("bambu");
  const [networkBusy, setNetworkBusy] = useState(false);
  const [status, setStatus] = useState<LocalStatus>();
  const [progress, setProgress] = useState<LocalProgress | null>(null);
  const [selection, setSelection] = useState<{ job?: string; trays: (LocalFeed | undefined)[] }>({ trays: [] });
  const [camera, setCamera] = useState(false);
  const [frame, setFrame] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState("");
  const paired = Boolean(status);
  useEffect(() => {
    if (!open || !paired) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const next = await window.studio.localPrinterStatus();
        if (!cancelled) { setStatus(next.status); setProgress(next.progress); }
      } catch (error) {
        if (!cancelled) { setNote(plainError(error)); setStatus(undefined); setCamera(false); }
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 1400);
    return () => { cancelled = true; clearInterval(timer); };
  }, [open, paired]);
  useEffect(() => {
    if (!open || !camera) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const image = await window.studio.localCameraFrame();
        if (!cancelled) setFrame(image);
      } catch {
        if (!cancelled) setFrame(null);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 450);
    return () => { cancelled = true; clearInterval(timer); };
  }, [open, camera]);

  async function action(work: () => Promise<void>) {
    if (working) return;
    setWorking(true);
    setNote("");
    try { await work(); } catch (error) { setNote(plainError(error)); }
    finally { setWorking(false); }
  }
  function pair(event: FormEvent) {
    event.preventDefault();
    const code = accessCode.current?.value ?? "";
    if (accessCode.current) accessCode.current.value = "";
    void action(async () => {
      setProgress(null);
      setSelection({ trays: [] });
      setStatus(await window.studio.pairLocalPrinter({ host: host.trim(), accessCode: code }));
    });
  }
  const selected = selection.job === job?.id ? selection.trays : [];
  const mapping = selected.filter((tray): tray is LocalFeed => tray !== undefined);
  const mismatch = !!job && mapping.some(tray => {
    if (tray === "external") return false;
    const material = status?.slots.find(slot => slot.tray === tray)?.material;
    return material && material.toLowerCase() !== job.material;
  });
  const unique = new Set(mapping).size === mapping.length;
  const eligible = job && status && job.printer === status.model && job.connectedPackage && !job.partial &&
    mapping.length === job.materials.length && mapping.every(tray =>
      tray === "external" ? job.materials.length === 1 : !status.extraFeeders && status.slots[tray - 1].occupied === true) &&
    (!status.primaryRoute || (status.primaryRoute.ready && mapping.length === 1 && mapping[0] !== "external")) &&
    unique && !mismatch && (!progress || Boolean(progress.ended)) && Boolean(status && ["IDLE", "FINISH", "FAILED"].includes(status.state));
  return <>
    <button disabled={disabled} onClick={() => { panel.current?.showModal(); setOpen(true); }}>Printer</button>
    <dialog ref={panel} className="local-printer" aria-labelledby="local-printer-title"
      onCancel={event => { if (working || networkBusy) event.preventDefault(); }} onClose={() => {
        setOpen(false); setCamera(false); setFrame(null);
        void window.studio.localCamera(false).catch(() => undefined);
      }}>
      <h2 id="local-printer-title">Printer</h2>
      <div className="local-actions" aria-label="Connection type">
        {([["bambu", "Bambu LAN"], ["moonraker", "Moonraker"], ["octoprint", "OctoPrint"]] as const).map(([id, title]) =>
          <button type="button" key={id} disabled={working || networkBusy} aria-pressed={connection === id}
            onClick={() => {
              setConnection(id);
              if (id !== "bambu" && camera) {
                setCamera(false); setFrame(null);
                void window.studio.localCamera(false).catch(() => undefined);
              }
            }}>{title}</button>)}
      </div>
      {connection !== "bambu" ? open && <NetworkPrinterPanel key={connection} protocol={connection}
        job={job} settings={settings} setWorking={setNetworkBusy} /> : <>
      <h3>{status ? printers[status.model].label : "Connect a Bambu printer"}</h3>
      {!status ? <form onSubmit={pair}>
        <p>Use the address and access code shown on the printer under LAN Only Mode.</p>
        <label className="print-field">Printer IP address<input value={host} onChange={e => setHost(e.target.value)}
          placeholder="192.168.1.10" required /></label>
        <label className="print-field">LAN access code<input ref={accessCode} type="password" autoComplete="off"
          minLength={8} maxLength={8} required /></label>
        <button className="print-cta" disabled={working}>Pair printer</button>
      </form> : <>
        <p><strong>{status.state || "Waiting for status"}</strong> · {sourceName(status.active)}</p>
        {status.primaryRoute?.firmware && <p className="prepare-detail">Printer firmware {status.primaryRoute.firmware}
          {status.primaryRoute.feederFirmware && ` · AMS firmware ${status.primaryRoute.feederFirmware}`}
        </p>}
        <fieldset disabled={working}><legend>{feederLabel(status.model, status.feederUnit)} slots</legend>
          {status.slots.map(slot => <div className="local-slot" key={slot.tray}> <strong>A{slot.tray}</strong>
            {slot.color && <span className="local-spool-color" style={{ backgroundColor: slot.color }} />}
            <span>{slot.occupied === false ? "Empty" : slot.occupied === null ? "Occupancy unknown" : slot.material || "Occupied · material unlabeled"}</span>
          </div>)}
        </fieldset>
        <div className="local-actions">
          <button disabled={working} onClick={() => void action(async () => {
            const enabled = !camera;
            await window.studio.localCamera(enabled);
            setCamera(enabled);
            setFrame(null);
          })}>{camera ? "Close camera" : "Show live camera"}</button>
          <button disabled={working} onClick={() => void action(async () => {
            await window.studio.disconnectLocalPrinter();
            setStatus(undefined); setProgress(null); setCamera(false); setFrame(null);
          })}>Disconnect</button>
        </div>
        {camera && (frame ? <img className="local-frame" src={frame} alt="Live printer camera" /> :
          <p>Waiting for a live camera frame…</p>)}
        <p>{job?.connectedPackage ? `Reviewed job · ${job.material.toUpperCase()} · ${job.layers} layers` :
          "Generate a connected print package in Print Studio."}</p>
        {job?.connectedPackage && job.printer !== status.model &&
          <p className="warning-text">The reviewed package is for {job.customPrinter?.name ?? printers[job.printer].label}. Slice it for this printer to continue.</p>}
        {status.primaryRoute && !status.primaryRoute.ready && <p className="warning-text">
          Direct printing needs one AMS 2 Pro connected to the primary nozzle and a reported 0.4 mm nozzle.
        </p>}
        {status.extraFeeders && <p className="warning-text">Connect one four-slot feeder to print from AMS in this build.</p>}
        {job?.connectedPackage && job.printer === status.model && job.materials.map((material, index) => <label className="print-field" key={material.tool}>
          {[filamentChannels.find(channel => channel.color === material.color)?.name,
            job.filamentNames?.[index] ?? job.material.toUpperCase()].filter(Boolean).join(" · ")}
          <select disabled={working} value={selected[index] ?? ""} onChange={event => {
            const value = event.currentTarget.value;
            const tray = value === "external" ? value : value ? Number(value) as LocalFeed : undefined;
            const next = [...selected];
            next[index] = tray;
            setSelection({ job: job.id, trays: next });
          }}>
            <option value="">Choose a filament source</option>
            {job.materials.length === 1 && !status.primaryRoute && <option value="external">External spool</option>}
            {status.slots.filter(slot => !status.extraFeeders && slot.occupied === true).map(slot => <option key={slot.tray} value={slot.tray}>
              A{slot.tray} · {slot.material || "Material unlabeled"}{slot.color ? ` · ${slot.color}` : ""}
            </option>)}
          </select>
        </label>)}
        {!unique && <p className="warning-text">Choose a different slot for each filament.</p>}
        {mismatch && <p className="warning-text">The printer reports a different material in that slot.</p>}
        <button className="print-cta" disabled={working || !eligible} onClick={() => {
          if (!job || !eligible) return;
          void action(async () => {
            if (await window.studio.startLocalPrint(job.id, mapping)) setNote("Print accepted. Watching the active slot.");
          });
        }}>Review and confirm start</button>
        {progress?.ended && <p role="status"><strong>{progress.ended === "finished" ? "Your print has finished." : "Your print has stopped."}</strong> Clear the build plate before you start another one.</p>}
        {progress && !progress.ended && <p role="status">Expected {progress.expected.map(tray => sourceName(tray)).join(", ")} · {progress.state === "waiting" ?
          progress.seen.length ? `Observed ${progress.seen.map(tray => sourceName(tray)).join(", ")}. Watching for the remaining slot.` : "Waiting for printed layers" : progress.state === "matched" ?
          `Printer reported ${progress.seen.map(tray => sourceName(tray)).join(", ")} during printing` :
          progress.observed === null ? "Tool mismatch. Check the active nozzle at the machine." :
          `Slot mismatch. The printer reported ${sourceName(progress.observed)}. Check the print at the machine.`}</p>}
      </>}
      {note && <p role="status">{note}</p>}
      </>}
      <div className="dialog-buttons"><button disabled={working || networkBusy} onClick={() => panel.current?.close()}>Close</button></div>
    </dialog>
  </>;
}
