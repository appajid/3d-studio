import { useEffect, useRef, useState } from "react";
import { loftBounds, loftIssue, loftRing, maxLoftHeight, maxLoftOffset, maxLoftSections, minLoftSpacing,
  type Loft, type LoftSection } from "../create/loft";
import { NumericField } from "./numeric-field";

function SectionPreview({ loft, selected }: { loft: Loft; selected: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const { sections } = loft;
    const { center, size } = loftBounds(loft);
    const scale = 170 / Math.max(size[0], size[1], 1);
    const sideScale = Math.min(180 / Math.max(size[0], 1), 200 / Math.max(size[2], 1));
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = "#f5f5f5"; ctx.fillRect(0, 0, 440, 280);
    ctx.font = "12px system-ui";
    ctx.fillStyle = "#454545"; ctx.fillText("Section footprints", 28, 26); ctx.fillText("Section heights", 249, 26);
    ctx.strokeStyle = "#d8d8d8"; ctx.beginPath(); ctx.moveTo(220, 12); ctx.lineTo(220, 268); ctx.stroke();
    sections.forEach((section, i) => {
      const outer = loftRing(section);
      const hollow = loft.wall > 0 && Math.min(section.width, section.depth) > 2 * loft.wall;
      ctx.beginPath();
      for (const ring of hollow ? [outer, loftRing(section, loft.wall)] : [outer]) {
        ring.forEach(([x, y], index) => {
          const u = 110 + (x - center[0]) * scale, v = 145 - (y - center[1]) * scale;
          if (index === 0) ctx.moveTo(u, v);
          else ctx.lineTo(u, v);
        });
        ctx.closePath();
      }
      ctx.strokeStyle = i === selected ? "#a0522e" : "#646464";
      ctx.lineWidth = i === selected ? 2.5 : 1;
      if (i === selected) { ctx.fillStyle = "#e2ba9e66"; ctx.fill("evenodd"); }
      ctx.stroke();
      const sideX = 327 + (section.center[0] - center[0]) * sideScale;
      const y = 250 - section.z * sideScale;
      ctx.beginPath();
      ctx.moveTo(sideX - section.width / 2 * sideScale, y);
      ctx.lineTo(sideX + section.width / 2 * sideScale, y);
      ctx.stroke();
      ctx.fillStyle = "#454545";
      ctx.fillText(String(i + 1), sideX, y - 5);
    });
  }, [loft, selected]);
  return <canvas ref={canvas} width={880} height={560} style={{ cursor: "default" }}
    aria-label="Loft preview showing section footprints and heights" />;
}

export function LoftEditor({ initial, editing, apply, close }: {
  initial: Loft; editing: boolean; apply: (loft: Loft) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initial);
  const [selected, setSelected] = useState(0);
  const [fieldIssue, setFieldIssue] = useState(false);
  const { sections } = draft;
  const section = sections[selected];
  const issue = loftIssue(draft);
  const dimensions = !issue && loftBounds(draft).size.map(n => Number(n.toFixed(2))).join(" × ");
  const nextSection = sections[selected + 1];
  const roomToInsert = nextSection
    ? nextSection.z - section.z >= 2 * minLoftSpacing
    : maxLoftHeight - section.z >= minLoftSpacing;
  useEffect(() => { dialog.current?.showModal(); }, []);

  function changeSection(value: Partial<LoftSection>) {
    setFieldIssue(false);
    setDraft(previous => ({ ...previous, sections: previous.sections.map((item, i) => i === selected ? { ...item, ...value } : item) }));
  }
  function insert() {
    const z = nextSection ? (section.z + nextSection.z) / 2 : Math.min(section.z + 20, maxLoftHeight);
    setDraft(previous => ({ ...previous, sections: [
      ...previous.sections.slice(0, selected + 1), { ...section, z }, ...previous.sections.slice(selected + 1),
    ] }));
    setSelected(selected + 1);
  }
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="loft-heading"
    onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => event.stopPropagation()}>
    <header><h2 id="loft-heading">{editing ? "Edit loft" : "Loft between sections"}</h2>
      {dimensions && <span>{dimensions} mm</span>}</header>
    <div className="sketch-editor">
      <div className="sketch-preview"><SectionPreview loft={draft} selected={selected} />
        <p>Stack circles or rectangles at different heights. Change their sizes and offsets to taper or shift the part.</p>
      </div>
      <div className="sketch-controls">
        <label className="print-field">Section<select value={selected} onChange={event => setSelected(Number(event.currentTarget.value))}>
          {sections.map((item, i) => <option key={i} value={i}>Section {i + 1} · {item.z} mm</option>)}
        </select></label>
        <fieldset key={selected}><legend>Section shape</legend>
          <label className="print-field">Profile<select value={section.profile} onChange={event => {
            const profile = event.currentTarget.value as LoftSection["profile"];
            changeSection(profile === "circle" ? { profile, depth: section.width } : { profile });
          }}><option value="circle">Circle</option><option value="rectangle">Rectangle</option></select></label>
          <div className="sketch-fields">
            <NumericField label={section.profile === "circle" ? "Diameter" : "Width"} quantity="length" min={1} max={200}
              value={section.width} onCommit={width => changeSection(section.profile === "circle" ? { width, depth: width } : { width })} />
            {section.profile === "rectangle" && <NumericField label="Depth" quantity="length" min={1} max={200}
              value={section.depth} onCommit={depth => changeSection({ depth })} />}
            <NumericField label="Offset X" quantity="length" min={-maxLoftOffset} max={maxLoftOffset}
              value={section.center[0]} onCommit={x => changeSection({ center: [x, section.center[1]] })} />
            <NumericField label="Offset Y" quantity="length" min={-maxLoftOffset} max={maxLoftOffset}
              value={section.center[1]} onCommit={y => changeSection({ center: [section.center[0], y] })} />
            {selected > 0 && <NumericField label="Section height" quantity="length" min={minLoftSpacing} max={maxLoftHeight}
              value={section.z} onCommit={z => changeSection({ z })} />}
          </div>
        </fieldset>
        <div className="sketch-buttons">
          <button type="button" disabled={!roomToInsert || sections.length >= maxLoftSections} onClick={insert}>Insert section</button>
          <button type="button" disabled={selected === 0 || sections.length <= 2} onClick={() => {
            setDraft(previous => ({ ...previous, sections: previous.sections.filter((_, i) => i !== selected) }));
            setSelected(selected - 1);
          }}>Delete section</button>
        </div>
        <NumericField label="Wall thickness (0 for solid)" quantity="length" min={0} max={80} value={draft.wall}
          onCommit={wall => { setFieldIssue(false); setDraft(previous => ({ ...previous, wall })); }} />
      </div>
    </div>
    {(issue || fieldIssue) && <p className="sketch-issue" role="status">{issue ?? "Correct the highlighted values first."}</p>}
    <div className="dialog-buttons"><button type="button" onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={Boolean(issue)} onClick={() => {
        if (dialog.current?.querySelector('[aria-invalid="true"]')) setFieldIssue(true);
        else apply(draft);
      }}>{editing ? "Apply loft changes" : "Create loft"}</button></div>
  </dialog>;
}
