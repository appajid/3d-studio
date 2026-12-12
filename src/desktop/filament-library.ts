import { createHash } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import type { ImportedFilament, FilamentImportResult } from "../print/filaments";
import { printers } from "../print/setup";
import { readBounded, writeAtomic } from "./files";

const brands = ["ELEGOO", "Anycubic", "eSUN"] as const;
const idFormat = /^[a-f0-9]{64}$/;
const ranges = {
  nozzle_temperature: [180, 270], nozzle_temperature_initial_layer: [180, 270],
  textured_plate_temp: [0, 90], textured_plate_temp_initial_layer: [0, 90],
  filament_flow_ratio: [0.8, 1.2], filament_max_volumetric_speed: [1, 45],
  filament_density: [0.8, 2], fan_min_speed: [0, 100], fan_max_speed: [0, 100],
} as const;
type Tuning = Partial<Record<keyof typeof ranges, string[]>>;
type Entry = Omit<ImportedFilament, "id"> & { tuning: Tuning };
const object = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
const first = (x: unknown) => Array.isArray(x) ? x[0] : x;
const text = (x: unknown) => typeof x === "string" ? x.trim() : "";
function tuningValues(input: Record<string, unknown>): Tuning {
  const result: Tuning = {};
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    if (!Object.hasOwn(input, key)) continue;
    const raw = first(input[key]);
    const value = typeof raw === "number" ? raw : /^-?\d+(?:\.\d+)?$/.test(text(raw)) ? Number(raw) : NaN;
    const [low, high] = ranges[key];
    if (!Number.isFinite(value) || value < low || value > high) {
      throw new Error(`Filament profile setting ${key} is out of range.`);
    }
    result[key] = [String(value)];
  }
  return result;
}

const isFilament = (profile: Record<string, unknown>) =>
  profile.type === "filament" || (profile.type === undefined && Object.hasOwn(profile, "filament_type"));

function parseImported(profile: Record<string, unknown>, resolved: Record<string, unknown>): Entry | undefined {
  if (!isFilament(profile)) return;
  const name = text(profile.name);
  const vendor = text(first(resolved.filament_vendor));
  const brand = brands.find(brand => vendor.toLowerCase() === brand.toLowerCase() ||
    name.toLowerCase().startsWith(brand.toLowerCase() + " "));
  if (!brand || !name || name.length > 120 || /[\u0000-\u001f]/.test(name)) return;
  const material = text(first(resolved.filament_type)).toLowerCase();
  if (material !== "pla" && material !== "petg") return;
  if (Array.isArray(profile.compatible_printers) && profile.compatible_printers.length &&
      !profile.compatible_printers.includes(printers.p1s.name)) return;
  if (resolved.filament_diameter !== undefined && Number(first(resolved.filament_diameter)) !== 1.75) return;
  const tuning = tuningValues(resolved);
  if (!Object.keys(tuning).length) return;
  return { brand, name, material, tuning };
}

async function readProfiles(path: string) {
  if (extname(path).toLowerCase() === ".json") {
    return [object(JSON.parse(strFromU8(await readBounded(path, 512_000))))];
  }
  if (![".orca_filaments", ".zip"].includes(extname(path).toLowerCase())) throw new Error("Choose an OrcaSlicer filament preset.");
  const bytes = await readBounded(path, 8_000_000);
  let expanded = 0, entries = 0;
  return Object.values(unzipSync(bytes, { filter: entry => {
    if (!/\.json$/i.test(entry.name)) return false;
    expanded += entry.originalSize;
    if (++entries > 150 || entry.originalSize > 512_000 || expanded > 8_000_000) {
      throw new Error("The filament archive is too large.");
    }
    return true;
  } })).map(bytes => object(JSON.parse(strFromU8(bytes))));
}

const identify = (entry: Entry) => createHash("sha256").update(JSON.stringify(entry)).digest("hex");
const describe = (entry: Entry, id: string): ImportedFilament =>
  ({ id, name: entry.name, brand: entry.brand, material: entry.material });

export class FilamentLibrary {
  constructor(private directory: string) {}

  async import(paths: string[]): Promise<FilamentImportResult> {
    if (paths.length > 20) throw new Error("Select up to 20 profile files at a time.");
    const files = await Promise.allSettled(paths.map(readProfiles));
    const sources = files.flatMap(file => file.status === "fulfilled" ? file.value.filter(isFilament) : []);
    const parents = new Map(sources.map(profile => [text(profile.name), profile]));
    const resolve = (profile: Record<string, unknown>, seen = new Set<Record<string, unknown>>()): Record<string, unknown> => {
      if (seen.has(profile) || seen.size >= 24) throw new Error("Invalid filament preset inheritance.");
      const parent = parents.get(text(profile.inherits));
      return parent ? { ...resolve(parent, new Set([...seen, profile])), ...profile } : profile;
    };
    const imported = new Map<string, ImportedFilament>();
    let skipped = files.filter(file => file.status === "rejected" || !file.value.some(isFilament)).length;
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    for (const source of sources) {
      try {
        const entry = parseImported(source, resolve(source));
        if (!entry) { skipped++; continue; }
        const id = identify(entry);
        await writeAtomic(join(this.directory, `${id}.json`), new TextEncoder().encode(JSON.stringify(entry)));
        imported.set(id, describe(entry, id));
      } catch (error) {
        if (error instanceof Error && !("code" in error)) skipped++;
        else throw error;
      }
    }
    return { profiles: [...imported.values()], skipped };
  }

  async list() {
    const files = await readdir(this.directory).catch(error => {
      if (error.code === "ENOENT") return [] as string[];
      throw error;
    });
    const ids = files.map(file => file.endsWith(".json") ? file.slice(0, -5) : "").filter(id => idFormat.test(id));
    return (await Promise.all(ids.map(async id => {
      try { return describe(await this.read(id), id); } catch { return null; }
    }))).filter((entry): entry is ImportedFilament => !!entry).sort((a, b) => a.name.localeCompare(b.name));
  }

  async read(id: string): Promise<Entry> {
    if (typeof id !== "string" || !idFormat.test(id)) throw new Error("Choose a profile from the filament library.");
    const input = object(JSON.parse(strFromU8(await readBounded(join(this.directory, `${id}.json`), 32_000))));
    const { name, brand, material } = input;
    if (typeof name !== "string" || !brands.includes(brand as Entry["brand"]) ||
        (material !== "pla" && material !== "petg")) throw new Error("The imported profile is invalid.");
    const entry: Entry = { brand: brand as Entry["brand"], name, material, tuning: tuningValues(object(input.tuning)) };
    if (identify(entry) !== id) throw new Error("The imported profile changed. Import it again.");
    return entry;
  }
}
