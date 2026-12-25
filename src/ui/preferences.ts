const prefix = "3d-studio.";
/** Small choices that belong to this computer, not to a project. Storage can be unavailable, so nothing depends on it. */
export function readPreference(name: string): unknown {
  try { return JSON.parse(localStorage.getItem(prefix + name) ?? "null"); } catch { return null; }
}
export function writePreference(name: string, value: unknown) {
  try { localStorage.setItem(prefix + name, JSON.stringify(value)); } catch { /* The choice lasts until the app closes. */ }
}

const rememberedProjects = 100;
export function readProjectNote(name: string, projectId: string): unknown {
  const notes = readPreference(name);
  return Array.isArray(notes) ? notes.find(note => Array.isArray(note) && note[0] === projectId)?.[1] : undefined;
}
export function writeProjectNote(name: string, projectId: string, value: unknown) {
  const notes = readPreference(name);
  const others = Array.isArray(notes) ? notes.filter(note => Array.isArray(note) && note[0] !== projectId) : [];
  writePreference(name, [[projectId, value], ...others].slice(0, rememberedProjects));
}

export function plainError(error: unknown, fallback = "The action could not be completed.") {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return message.replace(/^(?:Error: )?Error invoking remote method '[^']+': (?:\w*Error: )?/, "") || fallback;
}
