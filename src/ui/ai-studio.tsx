import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { AiSettings } from "../ai/api";
import { aiExamples } from "../ai/examples";
import { AiPlanError, parseAiReply, planNudgesMm, planObjects, planPieces, readAiPlan, type AiPlan } from "../ai/plan";
import { aiInstructions, aiRequestText } from "../ai/prompt";
import { aiProviders, type AiImage, type AiProviderId } from "../ai/providers";
import { defaultDesignColor } from "../create/appearance";
import { inAssembly } from "../create/assembly";
import type { ObjectNode, Vec3 } from "../create/design";
import { joinBounds } from "../create/showcase";
import type { MeshData } from "../geometry/mesh";
import { buildGroup, checkBuildPlate, inspectMesh } from "./geometry-client";
import { useLevel } from "./level";
import { NumericField } from "./numeric-field";
import { plainError } from "./preferences";

type Version = { label: string; plan: AiPlan };
export type AiSource = { ids: string[]; name: string };
type AiAsset = { path: string; name: string; bytes: Uint8Array; mesh: MeshData };
/** Objects are placed as in the finished product. `flip` marks the ones that print upside down. */
export type AiPreview = { plan: AiPlan; objects: ObjectNode[]; assets: AiAsset[]; meshes: Record<string, MeshData>; flip: boolean[]; warnings: string[]; clash?: string };
const longestSide = 1024;

/** Builds a plan: one joined object, or one for each separate piece, placed as in the finished product. */
export async function buildAiPlan(plan: AiPlan, plateId: string, plate: Vec3, keepPosition: boolean): Promise<AiPreview> {
  const names = planPieces(plan), warnings: string[] = [], assets: AiAsset[] = [], meshes: Record<string, MeshData> = {};
  const holds = (index: number, piece?: string) => piece === undefined || plan.parts[index].piece === piece;
  async function join(piece?: string): Promise<ObjectNode> {
    const name = piece ?? plan.title;
    let members = planObjects(plan, plateId, plate, () => crypto.randomUUID()).filter((_, index) => holds(index, piece));
    if (members.length === 1) return { ...members[0], name };
    let result: Awaited<ReturnType<typeof buildGroup>> | undefined, colored: ObjectNode[] = [];
    for (const nudge of planNudgesMm) {
      if (nudge) members = planObjects(plan, plateId, plate, () => crypto.randomUUID(), nudge).filter((_, index) => holds(index, piece));
      colored = members.map((member, index) => member.role || member.color ? member : { ...member, color: defaultDesignColor(index) });
      try { result = await buildGroup(colored, {}); break; } catch (error) { if (nudge === planNudgesMm.at(-1)) throw error; }
    }
    if (!result) throw new Error("These shapes could not be joined.");
    const path = `assets/${crypto.randomUUID()}.stl`;
    assets.push({ path, name, bytes: result.bytes, mesh: result.mesh });
    meshes[path] = result.mesh;
    const { report } = await inspectMesh(result.mesh);
    if (report.shells && report.shells > 1) warnings.push(`Some shapes${piece ? ` of ${piece}` : ""} may not be joined together. Ask the AI to connect them, or adjust the sizes.`);
    return { id: crypto.randomUUID(), name, plateId,
      source: { kind: "mesh", assetPath: path, dimensionsMm: result.mesh.dimensionsMm },
      transform: { translationMm: result.centerMm, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      ...(plan.parts.some(part => part.color) ? { colorMode: "members" as const } : {}),
      group: { members: colored, centerMm: result.centerMm } };
  }
  let objects: ObjectNode[] = [];
  for (const piece of names.length ? names : [undefined]) objects.push(await join(piece));
  const fits = await checkBuildPlate(objects, plate, meshes);
  const whole = joinBounds(fits);
  if (!keepPosition || names.length) {
    const move = [plate[0] / 2 - (whole.min[0] + whole.max[0]) / 2, plate[1] / 2 - (whole.min[1] + whole.max[1]) / 2, -whole.min[2]];
    objects = objects.map(object => ({ ...object, transform: { ...object.transform,
      translationMm: object.transform.translationMm.map((value, axis) => value + move[axis]) as Vec3 } }));
  }
  if (fits.some(({ min, max }) => min.some((value, axis) => max[axis] - value > plate[axis] + 0.01))) {
    warnings.push(names.length ? "One of the parts is too big for your build plate at these sizes." : "This is too big for your build plate at these sizes.");
  }
  const clash = names.length ? await overlapping(objects, fits, meshes) : undefined;
  if (clash) warnings.push(`${clash} overlap, so they would not fit together. Ask the AI to leave a small gap.`);
  const set = crypto.randomUUID();
  objects = objects.map((object, index) => ({ ...(names.length ? inAssembly(object, set, names[index]) : object), aiPlan: plan }));
  return { plan, objects, assets, meshes, flip: names.map(name => Boolean(plan.flip?.includes(name))), warnings, ...(clash ? { clash } : {}) };
}

/** Names two parts that take up the same space. */
async function overlapping(objects: ObjectNode[], fits: { min: Vec3; max: Vec3 }[], meshes: Record<string, MeshData>) {
  for (let first = 0; first < objects.length; first++) for (let second = first + 1; second < objects.length; second++) {
    const a = fits[first], b = fits[second];
    if ([0, 1, 2].some(axis => a.min[axis] > b.max[axis] - 0.05 || b.min[axis] > a.max[axis] - 0.05)) continue;
    // Building the shared space fails when there is none.
    const shared = await buildGroup([objects[first], objects[second]], meshes, "intersection").catch(() => undefined);
    if (shared && shared.mesh.dimensionsMm.every(size => size > 0.05)) return `${objects[first].name} and ${objects[second].name}`;
  }
}

async function readPhoto(file: File): Promise<AiImage & { name: string }> {
  if (!/^image\/(?:png|jpeg)$/.test(file.type) || file.size > 30_000_000) throw new Error("Choose a PNG or JPG photo smaller than 30 MB.");
  const picture = await createImageBitmap(file).catch(() => { throw new Error("That photo could not be opened."); });
  try {
    const factor = Math.min(1, longestSide / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * factor));
    canvas.height = Math.max(1, Math.round(picture.height * factor));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    // Redrawing also removes the location and camera details stored in the file.
    return { type: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.85).split(",")[1], name: file.name };
  } finally { picture.close(); }
}

export function useAiStudio(active: boolean, plateId: string, plate: Vec3) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [index, setIndex] = useState(0);
  const [source, setSource] = useState<AiSource>();
  const [settings, setSettings] = useState<AiSettings>();
  const [asking, setAsking] = useState<string>();
  const [note, setNote] = useState<{ text: string; problem?: true }>();
  const [preview, setPreview] = useState<AiPreview>();
  const [issue, setIssue] = useState("");
  const session = useRef(0);
  const plan = versions[index]?.plan;
  const [width, depth, height] = plate;

  useEffect(() => {
    if (!active || settings) return;
    let current = true;
    void window.studio.aiSettings().then(next => { if (current) setSettings(next); }, () => { if (current) setSettings({ connections: [] }); });
    return () => { current = false; };
  }, [active, settings]);

  // Sliders can move faster than solids can be joined, so only the newest sizes are built.
  const queue = useRef<{ running: boolean; next?: () => Promise<void> }>({ running: false });
  useEffect(() => {
    if (!plan) { setPreview(undefined); setIssue(""); return; }
    let current = true;
    const work = async () => {
      if (!current) return;
      try {
        const built = await buildAiPlan(plan, plateId, [width, depth, height], source !== undefined);
        if (current) { setPreview(built); setIssue(""); }
      } catch (error) {
        if (current) { setPreview(undefined); setIssue(plainError(error, "These shapes could not be joined.")); }
      }
    };
    queue.current.next = work;
    if (!queue.current.running) void (async () => {
      queue.current.running = true;
      while (queue.current.next) {
        const next = queue.current.next;
        queue.current.next = undefined;
        await next();
      }
      queue.current.running = false;
    })();
    return () => { current = false; };
  }, [plan, plateId, width, depth, height, source]);

  const start = useCallback((next: AiPlan, label: string, from?: AiSource) => {
    session.current++;
    setVersions([{ label, plan: next }]);
    setIndex(0);
    setSource(from);
    setNote(undefined);
  }, []);
  const add = (next: AiPlan, label: string) => {
    setVersions([...versions.slice(0, index + 1), { label, plan: next }].slice(-30));
    setIndex(Math.min(index + 1, 29));
  };
  const reset = useCallback(() => {
    session.current++;
    setVersions([]); setIndex(0); setSource(undefined); setNote(undefined); setPreview(undefined); setIssue("");
  }, []);

  async function ask(instruction: string, image?: AiImage) {
    const text = instruction.trim();
    if (!text || asking) return false;
    const id = crypto.randomUUID(), turn = session.current;
    setAsking(id);
    setNote(undefined);
    let problem: string | undefined;
    try {
      for (let attempt = 0; ; attempt++) {
        const reply = await window.studio.askAi({ id, instructions: aiInstructions, text: aiRequestText(text, [width, depth, height], plan, problem),
          ...(image ? { image: { type: image.type, data: image.data } } : {}) });
        if (turn !== session.current) return false;
        try {
          const result = parseAiReply(reply.text);
          if ("refusal" in result) { setNote({ text: result.refusal }); return false; }
          const built = await buildAiPlan(result.plan, plateId, [width, depth, height], source !== undefined);
          // Once is worth a retry. After that the person sees the warning and can decide.
          if (built.clash && attempt === 0) throw new AiPlanError(`${built.clash} overlap. Separate pieces need a 0.3 mm gap between them.`);
          if (turn !== session.current) return false;
          if (plan) add(result.plan, text); else setVersions([{ label: text, plan: result.plan }]);
          const swapped = reply.model ? `${reply.insteadOf} was busy, so ${reply.model} made this.` : "";
          const said = [result.plan.summary, swapped].filter(Boolean).join(" ");
          if (said) setNote({ text: said });
          return true;
        } catch (error) {
          problem = plainError(error);
          if (attempt > 0) throw new Error(error instanceof AiPlanError
            ? `The AI’s design did not work: ${problem} Try describing it another way.` : `The AI’s shapes could not be joined. Try describing it another way.`);
        }
      }
    } catch (error) {
      const message = plainError(error);
      if (turn === session.current) setNote(message === "Cancelled." ? { text: "Stopped." } : { text: message, problem: true });
      return false;
    } finally { setAsking(undefined); }
  }

  return {
    versions, index, plan, source, settings, setSettings, asking: asking !== undefined, note, preview: preview?.plan === plan ? preview : undefined,
    shown: active ? preview : undefined, issue, start, add, reset, ask, show: setIndex,
    /** Size sliders change the current version in place, so dragging does not fill the history. */
    adjust: (next: AiPlan) => setVersions(versions.map((version, at) => at === index ? { ...version, plan: next } : version)),
    stop: () => { if (asking) void window.studio.cancelAi(asking).catch(() => undefined); },
  };
}
export type AiStudioState = ReturnType<typeof useAiStudio>;

function ConnectAi({ settings, change, close }: { settings: AiSettings; change: (settings: AiSettings) => void; close?: () => void }) {
  const [provider, setProvider] = useState<AiProviderId>("gemini");
  const [others, setOthers] = useState(false);
  const [address, setAddress] = useState("http://localhost:11434/v1");
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState("");
  const key = useRef<HTMLInputElement>(null);
  const info = aiProviders[provider];
  async function run(work: () => Promise<AiSettings>, finish?: () => void) {
    setWorking(true);
    setProblem("");
    try { change(await work()); finish?.(); } catch (error) { setProblem(plainError(error)); } finally { setWorking(false); }
  }
  function connect(event: FormEvent) {
    event.preventDefault();
    const value = key.current?.value ?? "";
    void run(() => window.studio.connectAi({ provider, key: value, ...(provider === "custom" ? { address } : {}) }), () => {
      if (key.current) key.current.value = "";
      close?.();
    });
  }
  const choice = (id: AiProviderId) => <label key={id} className="ai-choice">
    <input type="radio" name="ai-provider" checked={provider === id} onChange={() => { setProvider(id); setProblem(""); if (key.current) key.current.value = ""; }} />
    <span><strong>{aiProviders[id].name}</strong>{aiProviders[id].free && <em>Free</em>}</span></label>;
  return <form className="ai-connect" onSubmit={connect} aria-label="Connect an AI service">
    <h3>{settings.connections.length ? "AI services and keys" : "Or describe it to an AI"}</h3>
    <p className="prepare-detail">You need a key, which is like a password for the AI. Getting a free one takes a few minutes.</p>
    <fieldset disabled={working}><legend>Which AI?</legend>
      {choice("gemini")}{choice("openrouter")}
      {others ? <>{choice("openai")}{choice("anthropic")}{choice("custom")}</>
        : <button type="button" className="link-button" onClick={() => setOthers(true)}>Use another AI with my own key</button>}
    </fieldset>
    <p className="prepare-detail">{info.note}</p>
    <ol className="ai-steps">
      {info.keyPage ? <li>{info.keyHint} <button type="button" disabled={working} onClick={() => void window.studio.openAiKeyPage(provider).catch(error => setProblem(plainError(error)))}>
        Open {provider === "gemini" ? "Google AI Studio" : provider === "openrouter" ? "OpenRouter" : `${info.name} website`}</button></li>
        : <li>{info.keyHint}<label className="print-field">Address<input value={address} disabled={working} spellCheck={false}
            onChange={event => setAddress(event.currentTarget.value)} /></label></li>}
      <li><label className="print-field">{provider === "custom" ? "Key, if it needs one" : "Paste the key here"}
        <input ref={key} type="password" autoComplete="off" spellCheck={false} disabled={working} required={provider !== "custom"} maxLength={400} /></label></li>
    </ol>
    {problem && <p className="warning-text" role="alert">{problem}</p>}
    <div className="prepare-actions">
      <button className="primary" disabled={working}>{working ? "Checking…" : "Check and connect"}</button>
      {close && <button type="button" disabled={working} onClick={close}>Back</button>}
    </div>
    <p className="prepare-detail">Your key is locked away by your computer’s own password store and is only sent to the AI you choose.</p>
    {settings.connections.length > 0 && <ul className="ai-connections">{settings.connections.map(item => <li key={item.provider}>
      <span>{aiProviders[item.provider].name}</span>
      <button type="button" disabled={working} onClick={() => void run(() => window.studio.forgetAi(item.provider))}>Remove key</button></li>)}</ul>}
  </form>;
}

export function AiAssistant({ ai, editable, change, busy }: {
  ai: AiStudioState; editable?: string; change: () => void; busy: boolean;
}) {
  const { more } = useLevel();
  const [text, setText] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [photo, setPhoto] = useState<AiImage & { name: string }>();
  const [photoProblem, setPhotoProblem] = useState("");
  const settings = ai.settings;
  const connection = settings?.connections.find(item => item.provider === settings.active);
  const locked = busy || ai.asking;
  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (await ai.ask(text, photo)) { setText(""); setPhoto(undefined); }
  }
  const examples = <section aria-label="Ready-made designs">
    <div className="objects-heading"><h2>{connection ? "Or start from a ready-made design" : "Start from a ready-made design"}</h2></div>
    <p className="prepare-detail">These work without internet. Pick one and adjust the sizes.</p>
    <div className="ai-examples">{aiExamples.map(example => <button type="button" key={example.id} disabled={locked}
      onClick={() => ai.start(example.plan, example.name)}>{example.name}</button>)}</div>
  </section>;
  return <>
    <div className="panel-kicker"><span className="live-dot" /> AI Studio</div>
    <h1>{ai.plan ? "Change your design" : "What do you need?"}</h1>
    {settings && !connection && examples}
    {!settings ? <p className="prepare-detail" role="status">Opening AI Studio…</p>
      : !connection || connecting ? <ConnectAi settings={settings} change={ai.setSettings} close={connection ? () => setConnecting(false) : undefined} />
      : <form className="ai-ask" onSubmit={event => void send(event)}>
        <label>{ai.plan ? "What should change?" : "Describe the part you want"}
          <textarea value={text} maxLength={1500} disabled={locked} onChange={event => setText(event.currentTarget.value)}
            placeholder={ai.plan ? "Make it 1 cm wider and add a second hook" : "A hook for my headphones that screws under my desk"}
            onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (text.trim()) void send(); } }} /></label>
        <label className="ai-photo">{photo ? `Photo: ${photo.name}` : "Add a photo or sketch (optional)"}
          <input type="file" accept="image/png,image/jpeg" disabled={locked} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            setPhotoProblem("");
            if (file) void readPhoto(file).then(setPhoto, error => setPhotoProblem(plainError(error)));
          }} /></label>
        {photo && <button type="button" disabled={locked} onClick={() => setPhoto(undefined)}>Remove photo</button>}
        {photoProblem && <p className="warning-text" role="alert">{photoProblem}</p>}
        {ai.asking ? <button type="button" className="print-cta" onClick={ai.stop}>Stop</button>
          : <button className="primary print-cta" disabled={busy || !text.trim()}>{ai.plan ? "Change it" : "Design it"}</button>}
        <p className="prepare-detail">Sends your words{ai.plan ? ", this design" : ""}{photo ? " and photo" : ""} to {connection.provider === "custom" ? "your AI service" : aiProviders[connection.provider].name}. The rest of the app stays offline.</p>
        {!connection.remembered && <p className="prepare-detail">This computer has no password store, so you will need to add the key again next time.</p>}
        {(more || connection.provider === "custom") && <label className="print-field">AI model<select value={connection.model} disabled={locked} onChange={event =>
          void window.studio.chooseAiModel(connection.provider, event.currentTarget.value).then(ai.setSettings, () => undefined)}>
          {connection.models.map(model => <option key={model.id} value={model.id}>{model.name}{model.free ? " · Free" : ""}</option>)}</select></label>}
        {settings.connections.length > 1 && <label className="print-field">AI service<select value={connection.provider} disabled={locked} onChange={event => {
          const next = settings.connections.find(item => item.provider === event.currentTarget.value);
          if (next) void window.studio.chooseAiModel(next.provider, next.model).then(ai.setSettings, () => undefined);
        }}>{settings.connections.map(item => <option key={item.provider} value={item.provider}>{aiProviders[item.provider].name}</option>)}</select></label>}
        <button type="button" className="link-button" disabled={locked} onClick={() => setConnecting(true)}>AI services and keys</button>
      </form>}
    {ai.asking && <p className="ai-note" role="status">Designing… this can take a minute. If the AI is busy, 3D Studio tries again by itself.</p>}
    {ai.note && <p className={`ai-note${ai.note.problem ? " warning-text" : ""}`} role={ai.note.problem ? "alert" : "status"}>{ai.note.text}</p>}
    {editable && !ai.plan && <button type="button" disabled={locked} onClick={change}>Change “{editable}” with AI</button>}
    {connection && examples}
  </>;
}

const editorText = (plan: AiPlan) => JSON.stringify(plan, null, 2);
function PlanSteps({ plan, apply }: { plan: AiPlan; apply: (plan: AiPlan) => void }) {
  const [text, setText] = useState(() => editorText(plan));
  const [problem, setProblem] = useState("");
  useEffect(() => { setText(editorText(plan)); setProblem(""); }, [plan]);
  return <details className="print-resolved"><summary>Edit every step</summary>
    <p className="prepare-detail">Sizes and positions can be numbers or formulas that use the named sizes.</p>
    <textarea className="ai-steps-editor" aria-label="Design steps" spellCheck={false} value={text} onChange={event => setText(event.currentTarget.value)} />
    {problem && <p className="warning-text" role="alert">{problem}</p>}
    <button type="button" disabled={text === editorText(plan)} onClick={() => {
      let data: unknown;
      try { data = JSON.parse(text); } catch { setProblem("The steps are not valid JSON. Check for a missing comma, quote or bracket."); return; }
      try { apply(readAiPlan(data)); } catch (error) { setProblem(plainError(error)); }
    }}>Apply steps</button>
  </details>;
}

export function AiDesign({ ai, busy, accept, see }: { ai: AiStudioState; busy: boolean; accept: (preview: AiPreview) => void; see: () => void }) {
  const { more, all } = useLevel();
  const { plan, preview } = ai;
  if (!plan) return <div className="no-selection"><h2>Your design appears here</h2>
    <p>Describe a part, or pick a ready-made one. You can change its sizes before you keep it.</p></div>;
  const locked = busy || ai.asking;
  const setSize = (id: string, value: number) => ai.adjust({ ...plan, sizes: plan.sizes.map(size => size.id === id ? { ...size, value } : size) });
  return <div className="ai-design">
    <div className="panel-kicker">{ai.source ? "AI changes · not applied yet" : "Draft · not in your project yet"}</div>
    <h2>{plan.title}</h2>
    {plan.summary && <p className="prepare-copy">{plan.summary}</p>}
    {planPieces(plan).length > 1 && <p className="prepare-copy"><strong>{planPieces(plan).length} separate parts:</strong> {planPieces(plan).join(", ")}. Shown put together. They print side by side.</p>}
    {plan.sizes.map(size => <div className="ai-size" key={size.id}>
      <label><span>{size.label}</span><output>{Number(size.value.toFixed(1))} mm</output>
        <input type="range" aria-label={size.label} min={size.min} max={size.max} step={(size.max - size.min) > 20 ? 1 : 0.1} value={size.value}
          disabled={locked} onChange={event => setSize(size.id, event.currentTarget.valueAsNumber)} /></label>
      {more && <NumericField label={`${size.label}, exact`} quantity="length" value={size.value} min={size.min} max={size.max} onCommit={value => setSize(size.id, value)} />}
    </div>)}
    {ai.issue && <p className="warning-text" role="alert">{ai.issue} {ai.versions.length > 1 || plan.sizes.length ? "Try different sizes." : ""}</p>}
    {preview?.warnings.map(warning => <p key={warning} className="warning-text" role="status">{warning}</p>)}
    <button type="button" className="primary print-cta" disabled={locked || !preview} onClick={() => preview && accept(preview)}>
      {ai.source ? `Update ${ai.source.name}` : "Add to my project"}</button>
    <button type="button" disabled={locked || !preview} onClick={see}>See it for real</button>
    <p className="prepare-detail">AI can make mistakes. Check sizes and strength before you print or rely on a part.</p>
    {ai.versions.length > 1 && <label className="print-field">Earlier versions<select value={ai.index} disabled={locked}
      onChange={event => ai.show(Number(event.currentTarget.value))}>
      {ai.versions.map((version, at) => <option key={at} value={at}>{at + 1}. {version.label.slice(0, 60)}</option>)}</select></label>}
    {more && <details className="print-resolved"><summary>Shapes used · {plan.parts.length}</summary>
      <ul>{plan.parts.map((part, at) => <li key={at}>{part.name}{part.hole ? " · Hole" : ""}</li>)}</ul></details>}
    {all && <PlanSteps plan={plan} apply={next => ai.add(next, "Edited steps")} />}
    <button type="button" disabled={locked} onClick={ai.reset}>Start again</button>
  </div>;
}
