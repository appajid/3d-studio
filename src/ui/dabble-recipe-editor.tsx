import { useEffect, useRef, useState } from "react";
import { dabbleControls, dabbleRecipeName, isDabbleRecipe, maxDabbleTextLength, type DabbleRecipe } from "../create/dabble-recipe";
import { DabbleSketchConstruction } from "./dabble-sketch-construction";
import { NumericField } from "./numeric-field";

export function DabbleRecipeEditor({ initial, apply, close }: {
  initial: DabbleRecipe; apply: (recipe: DabbleRecipe) => Promise<string | undefined>; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initial);
  const [issue, setIssue] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);

  const fields = dabbleControls(draft.kind, draft.legacy).filter(({ key }) => {
    if (draft.kind !== "extrusion" || key === "mode") return true;
    return draft.params.mode === "revolve" ? key === "angle" || key === "sides" : key !== "angle" && key !== "sides";
  });
  const update = (key: string, value: string | number) =>
    setDraft(previous => ({ ...previous, params: { ...previous.params, [key]: value } }));
  return <dialog ref={dialog} className="sketch-dialog" aria-labelledby="dabble-recipe-heading"
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); if (!pending) close(); }}>
    <header><h2 id="dabble-recipe-heading">Edit DabbleCAD {initial.sketch ? "sketch" : dabbleRecipeName(initial.kind)}</h2></header>
    <div className="inputs">
      {fields.map(field => {
        const value = draft.params[field.key];
        if (field.key === "font" && draft.systemFontSha256) {
          return <div key={field.key} className="text-field">System font <strong>{String(value)}</strong></div>;
        }
        if (field.type === "select") return <label key={field.key} className="text-field">{field.label}
          <select value={String(value)} onChange={event => update(field.key, event.currentTarget.value)}>
            {field.options.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>;
        if (field.type === "text") return <label key={field.key} className="text-field">{field.label}
          <textarea value={String(value)} maxLength={maxDabbleTextLength} onChange={event => update(field.key, event.currentTarget.value)} />
        </label>;
        const automatic = value === "auto";
        return <div key={field.key}>
          {field.auto && <label className="design-proportions"><input type="checkbox" checked={automatic}
            onChange={event => update(field.key, event.currentTarget.checked ? "auto" : field.def)} /> Automatic {field.label.toLowerCase()}</label>}
          {!automatic && <NumericField label={field.label} min={field.min} max={field.max} value={Number(value)}
            integer={Number.isInteger(field.step)} onCommit={value => update(field.key, value)} />}
        </div>;
      })}
    </div>
    {draft.sketch && <DabbleSketchConstruction sketch={draft.sketch} revolve={draft.params.mode === "revolve"}
      update={sketch => setDraft(previous => ({ ...previous, sketch }))} />}
    {issue && <p className="sketch-issue" role="alert">{issue}</p>}
    <div className="dialog-buttons">
      <button type="button" disabled={pending} onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={pending} onClick={async () => {
        if (!isDabbleRecipe(draft) || dialog.current?.querySelector('[aria-invalid="true"]')) {
          setIssue("Check the sketch and parameter values before applying.");
          return;
        }
        setPending(true);
        setIssue("");
        const error = await apply(draft);
        if (error) { setIssue(error); setPending(false); }
      }}>{pending ? "Rebuilding…" : draft.sketch ? "Apply sketch changes" : "Apply shape changes"}</button>
    </div>
  </dialog>;
}
