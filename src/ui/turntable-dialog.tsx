import { useEffect, useRef, useState } from "react";
import { turntableDurations, turntableFps, turntableSize } from "../interchange/turntable-video";
import type { Turntable } from "./viewport-turntable";

export function TurntableDialog({ turntable, busy, failure, save, close }: {
  turntable: Turntable;
  busy: boolean;
  failure?: string;
  save: (duration: number, progress: (fraction: number) => void) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const startAngle = useRef(0);
  const [angle, setAngle] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState<number>(4);
  const [progress, setProgress] = useState(0);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    canvasHost.current?.append(turntable.canvas);
    return () => turntable.dispose();
  }, [turntable]);
  useEffect(() => {
    if (!busy) turntable.render(angle);
  }, [turntable, angle, busy]);
  useEffect(() => {
    if (!playing || busy) return;
    let frame = 0;
    const start = performance.now();
    function animate(time: number) {
      const degrees = Math.min(360, startAngle.current + (time - start) / (duration * 1000) * 360);
      setAngle(degrees);
      if (degrees < 360) frame = requestAnimationFrame(animate);
      else setPlaying(false);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [playing, busy, duration]);

  return <dialog className="turntable-dialog" ref={dialog} aria-labelledby="turntable-title"
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2 id="turntable-title">Turntable preview</h2>
    <div className="turntable-canvas" ref={canvasHost} role="img" aria-label="3D turntable view" />
    <div className="turntable-seek">
      <button type="button" disabled={busy} onClick={() => {
        if (!playing) {
          startAngle.current = angle >= 360 ? 0 : angle;
          setAngle(startAngle.current);
        }
        setPlaying(!playing);
      }}>{playing ? "Pause rotation" : angle > 0 && angle < 360 ? "Resume rotation" : "Play 360°"}</button>
      <label>Rotation <input type="range" aria-label="Rotation angle" min={0} max={360} step={1}
        value={Math.round(angle)} disabled={busy} onChange={event => {
          setPlaying(false);
          setAngle(event.currentTarget.valueAsNumber);
        }} /></label>
      <output>{Math.round(angle)}°</output>
    </div>
    <label className="turntable-duration">Duration
      <select disabled={busy} value={duration} onChange={event => {
        setPlaying(false);
        setDuration(Number(event.currentTarget.value));
      }}>
        {turntableDurations.map(seconds => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
      </select>
    </label>
    <p>WebM · {turntableSize.width} × {turntableSize.height} · {turntableFps} fps</p>
    {busy && <progress aria-label="Video rendering progress" value={progress} max={1} />}
    {failure && <p role="alert">{failure}</p>}
    <div className="dialog-buttons">
      <button type="button" disabled={busy} onClick={close}>Close turntable</button>
      <button type="button" className="primary" disabled={busy} onClick={() => {
        setPlaying(false);
        setProgress(0);
        save(duration, setProgress);
      }}>{busy ? "Exporting video…" : "Export WebM"}</button>
    </div>
  </dialog>;
}
