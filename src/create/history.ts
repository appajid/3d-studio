import { applyEdit, type Design, type Edit, type ObjectNode, type Transform } from "./design";

interface DuplicateStep {
  sourceId: string;
  copyId: string;
  reference: Transform;
}
interface Checkpoint {
  design: Design;
  duplicate?: DuplicateStep;
}
export interface History {
  past: Checkpoint[];
  current: Design;
  future: Checkpoint[];
  duplicate?: DuplicateStep;
}
export function initialHistory(design: Design): History {
  return { past: [], current: design, future: [] };
}
function checkpoint(history: History): Checkpoint {
  return { design: history.current, duplicate: history.duplicate };
}
export function commit(history: History, edit: Edit): History {
  const next = applyEdit(history.current, edit);
  if (next === history.current) return history;
  const step = history.duplicate;
  const duplicate = step && next.objects.some(object => object.id === step.copyId) ? step : undefined;
  return { past: [...history.past, checkpoint(history)].slice(-100), current: next, future: [], duplicate };
}
export function commitDuplicate(history: History, source: ObjectNode, copy: ObjectNode): History {
  if (source.hidden || source.locked || !history.current.objects.includes(source)) return history;
  const next = commit(history, { op: "insert", object: copy });
  return { ...next, duplicate: { sourceId: source.id, copyId: copy.id, reference: source.transform } };
}
function move(history: History, from: "past" | "future", to: "past" | "future"): History {
  const previous = history[from].at(-1);
  if (!previous) return history;
  return {
    ...history, [from]: history[from].slice(0, -1), [to]: [...history[to], checkpoint(history)],
    current: { ...previous.design, revision: history.current.revision + 1 }, duplicate: previous.duplicate,
  };
}
export const undo = (history: History) => move(history, "past", "future");
export const redo = (history: History) => move(history, "future", "past");

export function mapHistoryDesigns(history: History, update: (design: Design) => Design): History {
  const map = (entry: Checkpoint) => ({ ...entry, design: update(entry.design) });
  return { ...history, current: update(history.current), past: history.past.map(map), future: history.future.map(map) };
}
