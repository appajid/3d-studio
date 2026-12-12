import { useEffect, useRef, useState } from "react";
import { dabbleSketchOutline, dabbleSketchSheets, maxDabbleSketchCoordinate, maxDabbleSketchItems, maxDabbleSketchPoints,
  minDabbleSketchSize, type DabblePoint, type DabbleSketch, type DabbleSketchItem } from "../create/dabble-sketch";
import { NumericField } from "./numeric-field";

const labels = { rect: "Rectangle", circle: "Circle", poly: "Polygon" };
const coordinate = maxDabbleSketchCoordinate;

function SketchPreview({ sketch, selected, revolve }: { sketch: DabbleSketch; selected: number; revolve: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const width = node.width, height = node.height;
    const style = getComputedStyle(node);
    const axis = style.getPropertyValue("--muted").trim() || "#646973";
    const line = style.getPropertyValue("--line").trim() || "#b4b8bf";
    const paths = sketch.items.map(item => dabbleSketchOutline(item));
    let extent = 0;
    for (const points of paths) for (const [x, y] of points) extent = Math.max(extent, Math.abs(x), Math.abs(y));
    const scale = Math.min((width - 24) / sketch.sheet, (height - 24) / Math.max(1, 2 * extent));
    const project = ([x, y]: DabblePoint): DabblePoint => [width / 2 + x * scale, height / 2 - y * scale];
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    const spacing = sketch.sheet <= 120 ? 5 : 20;
    for (let offset = spacing * scale; offset > 3 && offset < width / 2; offset += spacing * scale) {
      ctx.beginPath();
      ctx.moveTo(width / 2 + offset, 0); ctx.lineTo(width / 2 + offset, height);
      ctx.moveTo(width / 2 - offset, 0); ctx.lineTo(width / 2 - offset, height);
      if (offset < height / 2) {
        ctx.moveTo(0, height / 2 + offset); ctx.lineTo(width, height / 2 + offset);
        ctx.moveTo(0, height / 2 - offset); ctx.lineTo(width, height / 2 - offset);
      }
      ctx.stroke();
    }
    if (revolve) {
      ctx.fillStyle = "rgba(100,105,115,0.15)";
      ctx.fillRect(0, 0, width / 2, height);
    }
    ctx.strokeStyle = axis;
    ctx.beginPath();
    ctx.moveTo(0, height / 2); ctx.lineTo(width, height / 2);
    ctx.moveTo(width / 2, 0); ctx.lineTo(width / 2, height);
    ctx.stroke();
    const draw = (i: number) => {
      ctx.beginPath();
      paths[i].forEach((point, j) => j ? ctx.lineTo(...project(point)) : ctx.moveTo(...project(point)));
      ctx.closePath();
      const cut = sketch.items[i].cut;
      ctx.fillStyle = cut ? "rgba(185,71,56,0.14)" : "rgba(62,100,164,0.16)";
      ctx.strokeStyle = cut ? "#ad493c" : "#3f67a5";
      ctx.lineWidth = i === selected ? 3 : 1.5;
      ctx.setLineDash(cut ? [5, 3] : []);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    };
    paths.forEach((_, i) => { if (i !== selected) draw(i); });
    if (paths[selected]) draw(selected);
  }, [sketch, selected, revolve]);
  return <canvas ref={canvas} width={520} height={320} role="img" aria-label="Sketch construction preview" />;
}

export function DabbleSketchConstruction({ sketch, revolve, update }: {
  sketch: DabbleSketch; revolve: boolean; update: (sketch: DabbleSketch) => void;
}) {
  const [selected, setSelected] = useState(0);
  const [vertex, setVertex] = useState(0);
  const item = sketch.items[selected];
  const patch = (replacement: DabbleSketchItem) =>
    update({ ...sketch, items: sketch.items.map((value, i) => i === selected ? replacement : value) });
  function add(type: DabbleSketchItem["type"]) {
    const element: DabbleSketchItem = type === "rect" ? { type, x: 0, y: 0, w: 12, h: 8, cut: false }
      : type === "circle" ? { type, cx: 6, cy: 5, r: 3, cut: false }
      : { type, pts: [[2, 2], [12, 2], [7, 9]], cut: false };
    update({ ...sketch, items: [...sketch.items, element] });
    setSelected(sketch.items.length);
    setVertex(0);
  }
  const number = (label: string, value: number, set: (next: number) => void, min = -coordinate, max = coordinate) =>
    <NumericField label={label} value={value} min={min} max={max} quantity="length" onCommit={set} />;
  return <fieldset className="dabble-sketch-construction">
    <legend>Sketch construction</legend>
    <div className="sketch-editor">
      <div className="sketch-preview">
        <SketchPreview sketch={sketch} selected={selected} revolve={revolve} />
        {revolve && <p>Only the area to the right of the vertical axis revolves.</p>}
        <label className="text-field">Drawing sheet
          <select value={sketch.sheet} onChange={event => update({ ...sketch, sheet: +event.currentTarget.value })}>
            {dabbleSketchSheets.map(sheet => <option key={sheet} value={sheet}>{sheet} mm</option>)}
          </select>
        </label>
      </div>
      <div>
        <label className="text-field">Sketch element
          <select value={selected} onChange={event => { setSelected(+event.currentTarget.value); setVertex(0); }}>
            {sketch.items.map((element, i) => <option key={i} value={i}>
              {i + 1}. {labels[element.type]} · {element.cut ? "Cutout" : "Solid"}
            </option>)}
          </select>
        </label>
        {item && <div key={selected}>
          <label className="design-proportions"><input type="checkbox" checked={Boolean(item.cut)}
            onChange={event => patch({ ...item, cut: event.currentTarget.checked })} /> Cut out</label>
          {item.type === "rect" && <div className="inputs">
            {number("Rectangle width", item.w, w => patch({ ...item, w }), minDabbleSketchSize)}
            {number("Rectangle height", item.h, h => patch({ ...item, h }), minDabbleSketchSize)}
            {number("Rectangle left", item.x, x => patch({ ...item, x }))}
            {number("Rectangle bottom", item.y, y => patch({ ...item, y }))}
          </div>}
          {item.type === "circle" && <div className="inputs">
            {number("Circle diameter", 2 * item.r, diameter => patch({ ...item, r: diameter / 2 }), 2 * minDabbleSketchSize, 2 * coordinate)}
            {number("Circle center X", item.cx, cx => patch({ ...item, cx }))}
            {number("Circle center Y", item.cy, cy => patch({ ...item, cy }))}
          </div>}
          {item.type === "poly" && <div>
            <label className="text-field">Polygon vertex
              <select value={vertex} onChange={event => setVertex(+event.currentTarget.value)}>
                {item.pts.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
              </select>
            </label>
            <div className="inputs" key={vertex}>
              {[0, 1].map(axis => <NumericField key={axis} label={axis === 0 ? "Vertex X" : "Vertex Y"}
                value={item.pts[vertex][axis]} min={-coordinate} max={coordinate} quantity="length"
                onCommit={value => patch({ ...item, pts: item.pts.map((p, i) => i !== vertex ? p :
                  axis === 0 ? [value, p[1]] : [p[0], value]) })} />)}
            </div>
            <div className="dabble-sketch-actions">
              <button type="button" disabled={item.pts.length >= maxDabbleSketchPoints} onClick={() => {
                const [x, y] = item.pts[vertex];
                const [x2, y2] = item.pts[(vertex + 1) % item.pts.length];
                patch({ ...item, pts: [...item.pts.slice(0, vertex + 1), [(x + x2) / 2, (y + y2) / 2], ...item.pts.slice(vertex + 1)] });
                setVertex(vertex + 1);
              }}>Insert vertex</button>
              <button type="button" disabled={item.pts.length <= 3} onClick={() => {
                patch({ ...item, pts: item.pts.filter((_, i) => i !== vertex) });
                setVertex(Math.max(0, vertex - 1));
              }}>Remove vertex</button>
            </div>
          </div>}
        </div>}
        <div className="dabble-sketch-actions">
          {(["rect", "circle", "poly"] as const).map(type =>
            <button key={type} type="button" disabled={sketch.items.length >= maxDabbleSketchItems} onClick={() => add(type)}>
              Add {labels[type].toLowerCase()}
            </button>)}
          <button type="button" disabled={sketch.items.length <= 1} onClick={() => {
            update({ ...sketch, items: sketch.items.filter((_, i) => i !== selected) });
            setSelected(Math.max(0, selected - 1));
            setVertex(0);
          }}>Remove element</button>
        </div>
      </div>
    </div>
  </fieldset>;
}
