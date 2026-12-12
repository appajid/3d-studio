import { useEffect, useMemo, useRef, useState } from "react";
import type { ObjectNode, Vec3 } from "../create/design";
import { explodeObjects, explosionLayout, type ExplosionAxis } from "../create/exploded-view";
import type { MeshData } from "../geometry/mesh";
import type { FitReport } from "../prepare/plate";
import { Viewport, type View } from "./viewport";

export type ExplodedViewData = {
  assembled: ObjectNode[];
  parts: ObjectNode[];
  bounds: FitReport[];
  meshes: Record<string, MeshData>;
  plate: Vec3;
  diameter?: number;
};

const axes = [0, 1, 2] as const;

export function ExplodedViewDialog({ data, close }: { data: ExplodedViewData; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [spread, setSpread] = useState(100);
  const [axis, setAxis] = useState<ExplosionAxis>(() => {
    const extent = axes.map(i => Math.max(...data.bounds.map(part => part.max[i])) - Math.min(...data.bounds.map(part => part.min[i])));
    return axes.reduce<ExplosionAxis>((longest, i) => extent[i] > extent[longest] ? i : longest, 0);
  });
  const [command, setCommand] = useState<{ view: View; nonce: number }>({ view: "fit", nonce: 0 });
  const layout = useMemo(() => explosionLayout(data.bounds, axis), [data.bounds, axis]);
  const objects = useMemo(() => explodeObjects(data.assembled, data.parts, layout.offsets, axis, spread),
    [data.assembled, data.parts, layout, axis, spread]);

  useEffect(() => { dialog.current?.showModal(); }, []);
  function view(next: View) {
    setCommand(current => ({ view: next, nonce: current.nonce + 1 }));
  }

  return <dialog ref={dialog} className="exploded-view-dialog" aria-labelledby="exploded-view-title"
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); close(); }}>
    <h2 id="exploded-view-title">Exploded view</h2>
    <div className="exploded-view-controls">
      <fieldset><legend>Spread along axis</legend>
        {axes.map(i => <label key={i}><input type="radio" name="explosion-axis" checked={axis === i}
          onChange={() => { setAxis(i); view("fit"); }} />{"XYZ"[i]}</label>)}
      </fieldset>
      <label className="exploded-view-slider">Spread
        <input type="range" aria-label="Explosion spread" min={0} max={100} value={spread}
          onChange={event => setSpread(event.currentTarget.valueAsNumber)} />
        <output>{spread}%</output>
      </label>
      <button type="button" onClick={() => setSpread(spread ? 0 : 100)}>{spread ? "Reassemble" : "Explode"}</button>
    </div>
    {data.assembled.some(object => object.group) && <p>Exploded groups show their solid source members.</p>}
    <section className="exploded-view-canvas" aria-label="Assembly preview">
      <Viewport command={command} objects={objects} meshes={data.meshes} selected={null} plate={data.plate}
        diameter={data.diameter} framingBounds={layout.frame} hidePlate={axis === 2 && spread > 0} designColors onSelect={() => undefined} />
    </section>
    <div className="exploded-view-footer">
      <span role="status">{spread ? `Exploded · ${data.parts.length} solids` : "Assembled · original positions"}</span>
      <div className="dialog-buttons">
        <button type="button" onClick={() => view("top")}>Top</button>
        <button type="button" onClick={() => view("fit")}>Fit</button>
        <button type="button" onClick={close}>Close exploded view</button>
      </div>
    </div>
  </dialog>;
}
