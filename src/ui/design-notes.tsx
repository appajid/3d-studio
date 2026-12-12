import { useEffect, useRef } from "react";
import { maxDesignNotes, maxNoteLength, type DesignNote, type Vec3 } from "../create/design";

export type NoteDraft = { id?: string; point: Vec3; text: string };

export function DesignNotes({ notes, draft, picking, begin, choose, change, move, cancel, save, remove }: {
  notes: readonly DesignNote[]; draft: NoteDraft | undefined; picking: "new" | "move" | undefined;
  begin: () => void; choose: (id: string) => void; change: (text: string) => void;
  move: () => void; cancel: () => void; save: () => void; remove: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const editorOpen = Boolean(draft && !picking);
  useEffect(() => { if (editorOpen) input.current?.focus(); }, [editorOpen]);
  return <div className="design-notes" aria-label="Canvas notes">
    {picking ? <>
      <p role="status">Click the build plate or a model surface.</p>
      <button type="button" onClick={cancel}>Cancel note placement</button>
    </> : draft ? <form onSubmit={event => { event.preventDefault(); if (draft.text.trim()) save(); }}>
      <label>Note text
        <textarea ref={input} rows={4} maxLength={maxNoteLength} value={draft.text}
          onChange={event => change(event.target.value)} />
      </label>
      <div className="note-actions">
        <button type="submit" disabled={!draft.text.trim()}>Save note</button>
        <button type="button" onClick={move}>Move pin</button>
        <button type="button" onClick={cancel}>Cancel</button>
        {draft.id && <button type="button" onClick={remove}>Delete note</button>}
      </div>
    </form> : <>
      <button type="button" disabled={notes.length >= maxDesignNotes} onClick={begin}>Add note</button>
      {notes.length > 0 && <ul>{notes.map(note => <li key={note.id}>
        <button type="button" onClick={() => choose(note.id)}>{note.text}</button>
      </li>)}</ul>}
    </>}
  </div>;
}
