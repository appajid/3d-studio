import { useEffect, useRef, useState, type FormEvent } from "react";
import { networkJobMatches, networkNames, networkProfileSupported, type NetworkProtocol, type NetworkStatus } from "../printer/network";
import type { SliceSummary } from "../print/api";
import { printPrinterFor, type PrintSettings } from "../print/setup";

const stateLabels = {
  idle: "Ready", printing: "Printing", paused: "Paused", complete: "Completed", failed: "Failed or cancelled", unavailable: "Unavailable",
};
const trackedLabels = {
  waiting: "Start accepted. Waiting for the printer to report this file.",
  printing: "The printer reports this file is printing.",
  paused: "The printer reports this file is paused.",
  complete: "The printer reports the job completed.",
  failed: "The printer reports the job failed or was cancelled.",
  unconfirmed: "The job outcome is unconfirmed. Check at the printer before retrying.",
};

export function NetworkPrinterPanel({ settings, job, protocol, setWorking }: {
  settings: PrintSettings; job?: SliceSummary; protocol: NetworkProtocol; setWorking: (value: boolean) => void;
}) {
  const [status, setStatus] = useState<NetworkStatus>();
  const [connectionError, setConnectionError] = useState("");
  const [notice, setNotice] = useState("");
  const [address, setAddress] = useState("");
  const [camera, setCamera] = useState(false);
  const [frame, setFrame] = useState<string>();
  const [working, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState("");
  const key = useRef<HTMLInputElement>(null);
  const supported = networkProfileSupported(protocol, settings);
  const paired = status?.protocol === protocol;
  const displayed = paired ? status : undefined;
  const locked = Boolean(displayed?.tracked && !["complete", "failed"].includes(displayed.tracked.state));

  useEffect(() => {
    let stopped = false;
    let next: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await window.studio.networkPrinterStatus();
        if (!stopped) { setStatus(result ?? undefined); setConnectionError(""); }
      } catch (error) {
        if (!stopped) setConnectionError(error instanceof Error ? error.message : String(error));
      }
      if (!stopped) next = setTimeout(() => void poll(), 1700);
    }
    if (!working) void poll();
    return () => { stopped = true; clearTimeout(next); };
  }, [working, protocol]);

  useEffect(() => {
    if (!camera || !paired || connectionError) return;
    let stopped = false;
    let next: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const image = await window.studio.networkCameraFrame();
        if (!stopped) setFrame(image);
      } catch {
        if (!stopped) setFrame(undefined);
      }
      if (!stopped) next = setTimeout(() => void poll(), 1250);
    }
    void poll();
    return () => { stopped = true; clearTimeout(next); };
  }, [camera, paired, connectionError]);

  async function action(work: () => Promise<void>) {
    if (working) return;
    setBusy(true);
    setWorking(true);
    setNotice("");
    try { await work(); }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); setWorking(false); }
  }

  function connect(event: FormEvent) {
    event.preventDefault();
    const apiKey = key.current?.value ?? "";
    if (key.current) key.current.value = "";
    void action(async () => {
      const result = await window.studio.connectNetworkPrinter({ protocol, address: address.trim(), apiKey, snapshot: snapshot.trim(), settings });
      if (result) { setConnectionError(""); setStatus(result); }
    });
  }

  return <>
    <h3>{displayed?.device ?? networkNames[protocol]}</h3>
    {!displayed ? <form onSubmit={connect}>
      <p className="prepare-detail">{supported
        ? `Pairing profile · ${printPrinterFor(settings)?.label}`
        : "Select a compatible printer in Print Setup. Use a front-left rectangular custom Klipper or Marlin 2 profile for your matching server."}</p>
      <fieldset disabled={working || !supported}>
        <label className="print-field">Local server URL
          <input required value={address} onChange={event => setAddress(event.target.value)}
            placeholder={protocol === "moonraker" ? "http://192.168.1.20:7125" : "http://192.168.1.20"} />
        </label>
        <label className="print-field">API key
          <input ref={key} type="password" autoComplete="off" maxLength={256} />
        </label>
        <label className="print-field">Camera snapshot URL (optional)
          <input value={snapshot} onChange={event => setSnapshot(event.target.value)} placeholder="/webcam/?action=snapshot" />
        </label>
        <button className="print-cta">Review connection</button>
      </fieldset>
    </form> : <>
      <p>{stateLabels[displayed.state]} · {displayed.address}</p>
      {displayed.filename && <p>Server file · {displayed.filename}</p>}
      {displayed.progress !== undefined && <label>Progress <progress value={displayed.progress} max={1} /> {Math.round(displayed.progress * 100)}%</label>}
      <div className="local-actions">
        {displayed.nozzle !== undefined && <span>Nozzle {displayed.nozzle.toFixed(1)} °C</span>}
        {displayed.bed !== undefined && <span>Bed {displayed.bed.toFixed(1)} °C</span>}
        {displayed.elapsed !== undefined && <span>Elapsed {Math.floor(displayed.elapsed / 60)} min</span>}
        {displayed.remaining !== undefined && <span>Remaining {Math.ceil(displayed.remaining / 60)} min</span>}
        {displayed.filamentMm !== undefined && <span>Filament {(displayed.filamentMm / 1000).toFixed(2)} m</span>}
      </div>
      <div className="local-actions">
        {displayed.camera && <button disabled={working || !!connectionError} onClick={() => { setCamera(!camera); setFrame(undefined); }}>
          {camera ? "Close camera" : "Show camera"}
        </button>}
        <button disabled={working} onClick={() => void action(async () => {
          await window.studio.disconnectNetworkPrinter();
          setStatus(undefined); setCamera(false); setFrame(undefined); setConnectionError("");
        })}>Disconnect</button>
      </div>
      {camera && !connectionError && (frame ? <img className="local-frame" src={frame} alt="Printer camera snapshot" /> :
        <p>Waiting for a camera snapshot…</p>)}
      <p>{job && networkJobMatches(job, displayed) ? `Reviewed plate · ${job.material.toUpperCase()} · ${job.layers} layers` :
        "Generate a layer preview for this printer in Print Setup."}</p>
      <button className="print-cta" disabled={working || !!connectionError || locked || !job ||
        !networkJobMatches(job, displayed) || !["idle", "complete", "failed"].includes(displayed.state)}
        onClick={() => { if (job) void action(async () => {
          if (await window.studio.startNetworkPrint(job.id)) setNotice("Start accepted. Monitoring the job.");
        }); }}>Review and confirm start</button>
      {displayed.tracked && <p role="status">{trackedLabels[displayed.tracked.state]}</p>}
    </>}
    {connectionError && <p className="warning-text" role="alert">{connectionError}</p>}
    {notice && <p role="status">{notice}</p>}
  </>;
}
