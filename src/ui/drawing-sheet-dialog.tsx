import { useEffect, useRef, useState } from "react";
import { drawingScales, type DrawingSheetOptions } from "../interchange/drawing-sheet";

export function DrawingSheetDialog({ title, count, close, apply }: {
  title: string; count: number; close: () => void; apply: (options: DrawingSheetOptions) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [paper, setPaper] = useState<DrawingSheetOptions["paper"]>("a4");
  const [denominator, setDenominator] = useState<DrawingSheetOptions["denominator"]>(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="drawing-sheet-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); close(); }}>
    <h2 id="drawing-sheet-title">Drawing sheet PDF</h2>
    <p>{count} {count === 1 ? "object" : "objects"} · Top, Front, and Right views with overall dimensions.</p>
    <form onSubmit={event => { event.preventDefault(); apply({ title, paper, denominator }); }}>
      <label className="print-field">Paper
        <select value={paper} onChange={event => setPaper(event.currentTarget.value as typeof paper)}>
          <option value="a4">A4 landscape</option>
          <option value="a3">A3 landscape</option>
        </select>
      </label>
      <label className="print-field">Scale
        <select value={denominator} onChange={event => setDenominator(Number(event.currentTarget.value) as typeof denominator)}>
          <option value={0}>Automatic fit</option>
          {drawingScales.map(value => <option key={value} value={value}>1:{value}</option>)}
        </select>
      </label>
      <div className="dialog-buttons">
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="primary">Export PDF</button>
      </div>
    </form>
  </dialog>;
}
