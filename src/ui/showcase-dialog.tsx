import { useEffect, useMemo, useRef, useState } from "react";
import { defaultDesignColor } from "../create/appearance";
import { assembleObjects } from "../create/assembly";
import { assemblyOrder, joinBounds, maxShowPieces, realSize, showPieces, spreadOffsets, type PieceBounds, type ShowKind } from "../create/showcase";
import type { ObjectNode, Vec3 } from "../create/design";
import type { MeshData } from "../geometry/mesh";
import { buildGroup, checkBuildPlate } from "./geometry-client";
import { plainError } from "./preferences";
import { createShowcase, showFinishes, showPlaces, showThings, type Showcase, type ShowFinish, type ShowItem, type ShowPlace, type ShowState, type ShowThing } from "./showcase-scene";

type Piece = ShowItem & { name: string; size: Vec3 };
export type ShowcaseData = { title: string; whole: ShowItem[]; pieces: Piece[]; bounds: PieceBounds[]; kind: ShowKind; size: Vec3 };
type Tab = "place" | "together" | "parts";
const nothing: ReadonlySet<string> = new Set();
const pieceColors = ["#e08a4a", "#5b87bd", "#6fa06a", "#b0647c", "#c9a33f", "#7a6fb0", "#4f9c9c", "#a8795a"];
const stepMs = 900;

export async function prepareShowcase(title: string, objects: ObjectNode[], meshes: Record<string, MeshData>, plate: Vec3): Promise<ShowcaseData> {
  objects = assembleObjects(objects);
  const { kind, pieces } = showPieces(objects);
  if (!pieces.length) throw new Error("Add a shape first, then see it for real.");
  if (pieces.length > maxShowPieces) throw new Error(`This view works with up to ${maxShowPieces} parts. Hide some and try again.`);
  const all = { ...meshes }, built: Piece[] = [];
  for (const [index, piece] of pieces.entries()) {
    let { object } = piece;
    if (piece.cuts.length) {
      // Shows each shape with its holes. A shape that cannot be cut on its own is shown whole.
      const cut = await buildGroup([object, ...piece.cuts], all).catch(() => undefined);
      if (cut?.mesh.positions.length) {
        const path = `showcase/${piece.id}`;
        all[path] = { positions: cut.mesh.positions, dimensionsMm: cut.mesh.dimensionsMm };
        object = { id: object.id, name: object.name, plateId: object.plateId, ...(object.color ? { color: object.color } : {}),
          source: { kind: "mesh", assetPath: path, dimensionsMm: cut.mesh.dimensionsMm },
          transform: { translationMm: cut.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] } };
      }
    }
    built.push({ id: piece.id, name: piece.name, object: { ...object, id: piece.id }, mesh: object.source.kind === "mesh" ? all[object.source.assetPath] : undefined,
      color: pieceColors[index % pieceColors.length], size: [0, 0, 0] });
  }
  const fits = await checkBuildPlate(built.map(piece => piece.object), plate, all);
  const bounds = fits.map(({ id, min, max }) => ({ id, min, max }));
  if (bounds.some(({ min, max }) => [...min, ...max].some(value => !Number.isFinite(value)))) throw new Error("One of the parts has no usable size.");
  const byId = new Map(bounds.map(item => [item.id, item]));
  const total = joinBounds(bounds);
  return { title, kind, bounds, size: total.max.map((value, axis) => value - total.min[axis]) as Vec3,
    pieces: built.map(piece => ({ ...piece, size: byId.get(piece.id)!.max.map((value, axis) => value - byId.get(piece.id)!.min[axis]) as Vec3 })),
    whole: objects.filter(object => !object.hidden && object.role !== "hole").map((object, index) => ({ id: object.id, object,
      mesh: object.source.kind === "mesh" ? meshes[object.source.assetPath] : undefined, color: object.color ?? defaultDesignColor(index) })) };
}

async function openPhoto(file: File) {
  if (!/^image\/(?:png|jpeg)$/.test(file.type) || file.size > 30_000_000) throw new Error("Choose a PNG or JPG photo smaller than 30 MB.");
  const picture = await createImageBitmap(file).catch(() => { throw new Error("That photo could not be opened."); });
  try {
    const factor = Math.min(1, 2048 / Math.max(picture.width, picture.height)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * factor)); canvas.height = Math.max(1, Math.round(picture.height * factor));
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const image = new Image();
    image.src = canvas.toDataURL("image/jpeg", 0.92);
    await image.decode();
    return image;
  } finally { picture.close(); }
}

export function ShowcaseDialog({ data, save, close }: { data: ShowcaseData; save: (bytes: Uint8Array, name: string) => Promise<string | null | undefined>; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), host = useRef<HTMLDivElement>(null), view = useRef<Showcase>(undefined);
  const several = data.pieces.length > 1;
  const [tab, setTab] = useState<Tab>("place");
  const [place, setPlace] = useState<ShowPlace>("room");
  const [finish, setFinish] = useState<ShowFinish>("matte");
  const [color, setColor] = useState<string>();
  const [props, setProps] = useState(true);
  const [turn, setTurn] = useState(0);
  const [photo, setPhoto] = useState<ShowState["photo"]>();
  const [step, setStep] = useState(1);
  const [moving, setMoving] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [spread, setSpread] = useState(100);
  const [chosen, setChosen] = useState<string>();
  const [note, setNote] = useState<{ text: string; problem?: true }>();
  const [saving, setSaving] = useState(false);
  const [placing, setPlacing] = useState<ShowThing>();
  const [onIt, setOnIt] = useState<ReadonlySet<ShowThing>>(new Set());
  const press = useRef<[number, number]>(undefined);
  const order = useMemo(() => assemblyOrder(data.bounds), [data]);
  const apart = useMemo(() => spreadOffsets(data.bounds), [data]);
  const byId = useMemo(() => new Map(data.pieces.map(piece => [piece.id, piece])), [data]);
  const drop = Math.max(data.size[2] * 0.6, 40);

  useEffect(() => { dialog.current?.showModal(); }, []);
  const pieces = tab !== "place";
  useEffect(() => {
    try { view.current = createShowcase(host.current!, pieces ? data.pieces : data.whole); }
    catch { setNote({ text: "This computer could not start the 3D view.", problem: true }); }
    setOnIt(new Set()); setPlacing(undefined);
    return () => { view.current?.dispose(); view.current = undefined; };
  }, [data, pieces]);

  const state = useMemo<ShowState>(() => {
    const base = { place, finish, color, props, turn, photo };
    if (tab === "place") return { ...base, mode: "place" };
    const plain = { ...base, mode: "pieces" as const, finish: "matte" as const, color: undefined };
    if (tab === "parts") return { ...plain, faint: chosen ? new Set(data.pieces.map(({ id }) => id).filter(id => id !== chosen)) : nothing,
      offsets: new Map([...apart].map(([id, offset]) => [id, offset.map(value => value * spread / 100) as Vec3])) };
    const ease = 1 - (1 - moving) ** 3;
    return { ...plain, hidden: new Set(order.slice(step)), offsets: new Map([[order[step - 1], [0, 0, step > 1 ? drop * (1 - ease) : 0] as Vec3]]) };
  }, [tab, place, finish, color, props, turn, photo, chosen, spread, apart, order, step, moving, drop, data]);
  useEffect(() => { view.current?.show(state); }, [state, pieces]);
  useEffect(() => { if (tab === "parts") view.current?.fit(); }, [tab, chosen]);

  useEffect(() => {
    if (tab !== "together" || moving >= 1) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setMoving(1); return; }
    let frame = 0;
    const start = performance.now();
    const tick = (time: number) => {
      const next = Math.min(1, (time - start) / stepMs);
      setMoving(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // Restarts for each step, not for each frame.
  }, [tab, step, moving >= 1]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing || moving < 1) return;
    if (step >= order.length) { setPlaying(false); return; }
    const timer = setTimeout(() => { setStep(step + 1); setMoving(0); }, 450);
    return () => clearTimeout(timer);
  }, [playing, moving, step, order]);

  function go(next: Tab) { setTab(next); setPlaying(false); setNote(undefined); if (next === "together") { setStep(order.length); setMoving(1); } }
  function goStep(next: number) { setPlaying(false); setMoving(next > step ? 0 : 1); setStep(next); }
  function chooseThing(kind: ShowThing) {
    setNote(undefined);
    if (onIt.has(kind)) { view.current?.take(kind); setOnIt(new Set([...onIt].filter(item => item !== kind))); setPlacing(undefined); }
    else setPlacing(placing === kind ? undefined : kind);
  }
  function putThing(x: number, y: number) {
    if (!placing) return;
    if (!view.current?.put(placing, x, y)) return setNote({ text: `Click on your design to place the ${showThings[placing].toLowerCase()}.`, problem: true });
    setOnIt(new Set([...onIt, placing])); setPlacing(undefined); setNote(undefined);
  }
  async function savePicture() {
    if (!view.current || saving) return;
    setSaving(true); setNote(undefined); setPlaying(false);
    try {
      const name = await save(await view.current.picture(), `${data.title}-${tab === "place" ? place : tab === "together" ? `step-${step}` : "parts"}`);
      if (name) setNote({ text: `Saved ${name}` });
    } catch (error) { setNote({ text: plainError(error), problem: true }); }
    finally { setSaving(false); }
  }
  const pieceWord = data.kind === "parts" ? "part" : "shape";
  const slider = (label: string, value: number, min: number, max: number, change: (value: number) => void, shown: string, step = 1) =>
    <label className="show-slider"><span>{label}</span><output>{shown}</output>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={event => change(event.currentTarget.valueAsNumber)} /></label>;

  return <dialog ref={dialog} className="show-dialog" aria-labelledby="show-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!saving) close(); }}>
    <header><h2 id="show-title">{data.title}</h2>
      <nav aria-label="Ways to see it">
        <button type="button" aria-current={tab === "place" ? "page" : undefined} onClick={() => go("place")}>In real life</button>
        <button type="button" aria-current={tab === "together" ? "page" : undefined} disabled={!several} onClick={() => go("together")}>Put together</button>
        <button type="button" aria-current={tab === "parts" ? "page" : undefined} disabled={!several} onClick={() => go("parts")}>Part by part</button>
      </nav>
      <button type="button" disabled={saving} onClick={close}>Close</button></header>
    <div className="show-body">
      <div className={`show-canvas${placing ? " placing" : ""}`} ref={host} onPointerDown={event => { press.current = event.button === 0 ? [event.clientX, event.clientY] : undefined; }}
        onPointerUp={event => { const from = press.current; if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) < 5) putThing(event.clientX, event.clientY); }}><p>Drawing your design…</p></div>
      <aside>
        {tab === "place" && <>
          <fieldset className="show-choices"><legend>Where will it be used?</legend>{(Object.keys(showPlaces) as ShowPlace[]).map(id =>
            <button key={id} type="button" aria-pressed={place === id} onClick={() => { setPlace(id); setNote(undefined); }}>{showPlaces[id]}</button>)}</fieldset>
          {place === "photo" && <>
            <label className="show-photo">{photo ? "Choose another photo" : "Choose a photo"}<input type="file" accept="image/png,image/jpeg" onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void openPhoto(file).then(image => { setPhoto({ image, x: 0, y: -0.12 }); setNote(undefined); },
                error => setNote({ text: plainError(error), problem: true }));
            }} /></label>
            {photo && <>{slider("Left or right", photo.x * 100, -50, 50, value => setPhoto({ ...photo, x: value / 100 }), "")}
              {slider("Up or down", photo.y * 100, -50, 50, value => setPhoto({ ...photo, y: value / 100 }), "")}</>}
            <p>{photo ? "Scroll over the picture to match the size, and drag to match the angle. The size here is only by eye." : "Use a photo of the place where it will stand. The photo stays on this computer."}</p></>}
          <fieldset className="show-choices"><legend>Show it in use</legend>{(Object.keys(showThings) as ShowThing[]).map(id =>
            <button key={id} type="button" aria-pressed={onIt.has(id) || placing === id} onClick={() => chooseThing(id)}>{showThings[id]}</button>)}
            <p role="status">{placing ? `Now click the spot on your design where the ${showThings[placing].toLowerCase()} goes.` : onIt.size ? "Click a button again to take that thing off." : "Pick a thing, then click where it goes."}</p></fieldset>
          {slider("Turn it", turn, -180, 180, setTurn, `${turn}°`, 5)}
          <fieldset className="show-choices"><legend>Finish</legend>{(Object.keys(showFinishes) as ShowFinish[]).map(id =>
            <button key={id} type="button" aria-pressed={finish === id} onClick={() => setFinish(id)}>{showFinishes[id]}</button>)}</fieldset>
          <div className="show-colour"><label>Try a colour <input type="color" value={color ?? data.whole[0]?.color ?? "#707070"} onChange={event => setColor(event.currentTarget.value)} /></label>
            {color && <button type="button" onClick={() => setColor(undefined)}>Use my colours</button>}</div>
          {place !== "photo" && <label className="show-check"><input type="checkbox" checked={props} onChange={event => setProps(event.currentTarget.checked)} /> Show everyday things for size</label>}
          <p><strong>Real size</strong><br />{realSize(data.size)}</p>
          {!several && <p>This design is a single shape, so there is nothing to put together.</p>}
          <p>Colours and finishes here are only for the picture. They do not change your design.</p></>}
        {tab === "together" && <>
          <p role="status"><strong>{`Step ${step} of ${order.length}`}</strong><br />{step === 1 ? "Start with" : "Add"} {byId.get(order[step - 1])?.name}</p>
          <div className="show-steps"><button type="button" disabled={step <= 1} onClick={() => goStep(step - 1)}>Back</button>
            <button type="button" className="primary" onClick={() => { if (playing) setPlaying(false); else { if (step >= order.length) { setStep(1); setMoving(1); } setPlaying(true); } }}>{playing ? "Pause" : "Play all"}</button>
            <button type="button" disabled={step >= order.length} onClick={() => goStep(step + 1)}>Next</button></div>
          <ol className="show-list">{order.map((id, index) => <li key={id}><button type="button" aria-current={index === step - 1 ? "step" : undefined}
            onClick={() => goStep(index + 1)}><i style={{ background: byId.get(id)?.color }} />{index + 1}. {byId.get(id)?.name}</button></li>)}</ol>
          <p>{data.kind === "parts" ? "This order goes from the bottom up. Check it against how your parts really fit, including any screws or glue."
            : "This design prints as one piece, so there is nothing to assemble. These are the shapes it is built from."}</p></>}
        {tab === "parts" && <>
          {slider("Spread apart", spread, 0, 100, setSpread, `${spread}%`)}
          <p>{`${data.pieces.length} ${pieceWord}s. Click one to see it on its own.`}</p>
          <ul className="show-list">{data.pieces.map(piece => <li key={piece.id}><button type="button" aria-pressed={chosen === piece.id}
            onClick={() => setChosen(chosen === piece.id ? undefined : piece.id)}><i style={{ background: piece.color }} /><span>{piece.name}<small>{realSize(piece.size)}</small></span></button></li>)}</ul>
          {chosen && <button type="button" onClick={() => setChosen(undefined)}>{`Show all ${pieceWord}s`}</button>}
          <p>{data.kind === "parts" ? "Each part prints separately. Colours only tell them apart." : "These shapes are joined and print as one piece. Colours only tell them apart."}</p></>}
        <button type="button" className="primary" disabled={saving} onClick={() => void savePicture()}>{saving ? "Saving…" : "Save this picture"}</button>
        {note && <p role={note.problem ? "alert" : "status"} className={note.problem ? "warning-text" : ""}>{note.text}</p>}
      </aside>
    </div>
  </dialog>;
}
