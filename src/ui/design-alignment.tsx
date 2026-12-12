import { useState } from "react";
import type { AlignmentAnchor, AlignmentAxes } from "../create/workplane";
import type { ObjectNode } from "../create/design";

const labels = ["X", "Y", "Z"] as const;
const anchors = [
  ["unchanged", "Unchanged"], ["min", "Minimum"], ["center", "Center"], ["max", "Maximum"],
] as const;

export function DesignAlignment({ objects, align, defaultReference = "", expanded }: {
  objects: ObjectNode[]; align: (referenceId: string, axes: AlignmentAxes) => void;
  defaultReference?: string; expanded?: boolean;
}) {
  const [reference, setReference] = useState(defaultReference);
  const [axes, setAxes] = useState<AlignmentAxes>(["unchanged", "unchanged", "unchanged"]);
  const validReference = objects.some(object => object.id === reference) ? reference : "";
  return <details className="print-resolved design-alignment" open={expanded || undefined}>
    <summary>Align to object</summary>
    <label className="print-field">Fixed reference
      <select value={validReference} onChange={event => setReference(event.currentTarget.value)}>
        <option value="">Choose an object</option>
        {objects.map(object => <option key={object.id} value={object.id}>{object.name}</option>)}
      </select>
    </label>
    <div className="inputs">{labels.map((label, index) => <label className="print-field" key={label}>{label}
      <select aria-label={`Align ${label}`} value={axes[index]} onChange={event => {
        const value = event.currentTarget.value as AlignmentAnchor;
        const next: AlignmentAxes = [...axes];
        next[index] = value;
        setAxes(next);
      }}>
        {anchors.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </label>)}</div>
    <button type="button" disabled={!validReference || axes.every(anchor => anchor === "unchanged")}
      onClick={() => align(validReference, axes)}>Apply alignment</button>
  </details>;
}
