import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import crossBrandReference from "../../scripts/cross-brand-profile-sha256.json";
import legacyReference from "../../scripts/orca-profile-sha256.json";
import snapshotFields from "../../scripts/orca-profile-fields.json";
import sources from "../../scripts/orca-preset-sources.json";

type Values = Record<string, unknown>;
const reference: Record<string, string> = { ...legacyReference, ...crossBrandReference };
// Some reviewed settings deliberately keep only part of what they inherit.
const fields: Record<string, string[] | undefined> = snapshotFields;
const files: Record<string, string> = sources.files;
const identity = new Set(["name", "type", "from", "instantiation", "setting_id", "filament_id"]);
const library = "OrcaFilamentLibrary";
type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/** Same text on every computer: sorted keys, no spaces, plain ASCII. The fingerprints are of this text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${canonical(key)}:${canonical((value as Values)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, letter => `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/**
 * Prepares the printer settings from the original files of this exact OrcaSlicer release.
 * Every result must match the fingerprint reviewed for 3D Studio, so a changed file is refused.
 */
export async function preparePresets(target: string, signal: AbortSignal, fetcher: Fetch = fetch) {
  const loaded = new Map<string, Promise<Values | undefined>>();
  let running = 0;
  const waiting: (() => void)[] = [];
  const load = (path: string) => {
    let result = loaded.get(path);
    if (!result) loaded.set(path, result = (async () => {
      if (running >= 8) await new Promise<void>(resolve => waiting.push(resolve));
      running++;
      try {
        const url = `https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/${sources.commit}/resources/profiles/${path.split("/").map(encodeURIComponent).join("/")}`;
        for (let attempt = 0; ; attempt++) {
          signal.throwIfAborted();
          try {
            const response = await fetcher(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) });
            if (response.status === 404) return undefined;
            if (!response.ok) throw new Error(`Printer settings could not be downloaded (${response.status}).`);
            const text = await response.text();
            if (text.length > 1_000_000) throw new Error("A printer settings file is too large.");
            return JSON.parse(text) as Values;
          } catch (error) {
            if (signal.aborted || attempt >= 2) throw error;
            await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
          }
        }
      } finally { running--; waiting.shift()?.(); }
    })());
    return result;
  };
  async function flatten(vendor: string, role: string, name: string, depth = 0): Promise<Values> {
    const key = `${vendor}/${role}/${name}`;
    const own = depth > 24 ? undefined : await load(files[key] ?? `${key}.json`);
    if (!own) {
      if (vendor !== library && role === "filament") return flatten(library, role, name, depth + 1);
      throw new Error("A printer settings file is missing.");
    }
    const { inherits, include, ...local } = own;
    const values = typeof inherits === "string" && inherits ? await flatten(vendor, role, inherits, depth + 1) : {};
    for (const fragment of Array.isArray(include) ? include : []) {
      for (const [id, value] of Object.entries(await flatten(vendor, role, String(fragment), depth + 1))) if (!identity.has(id)) values[id] = value;
    }
    return { ...values, ...local };
  }
  const ready = await Promise.all(Object.entries(sources.presets).map(async ([key, source]) => {
    const [vendor, role, ...rest] = source.split("/"), name = rest.join("/");
    const all: Values = { ...await flatten(vendor, role, name), name, type: role, from: "system" };
    const kept = fields[key] ? Object.fromEntries(fields[key].map(id => [id, all[id]])) : all;
    const bytes = Buffer.from(`${canonical(kept)}\n`);
    if (createHash("sha256").update(bytes).digest("hex") !== reference[key]) throw new Error("The printer settings did not match their verified fingerprints.");
    return [key, bytes] as const;
  }));
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(dirname(target), ".presets-"));
  try {
    await Promise.all(ready.map(([key, bytes]) => writeFile(join(scratch, `${key}.json`), bytes)));
    // Replaces an incomplete folder left by an earlier version.
    await rm(target, { recursive: true, force: true });
    await rename(scratch, target).catch(async error => { await access(target).catch(() => { throw error; }); });
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
