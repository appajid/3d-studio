import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { aiAddress, aiProviderIds, aiName, aiProviders, askAiPatiently, defaultAiModel, listAiModels, type AiConnection, type AiImage, type AiModel,
  type AiProviderId } from "../ai/providers";
import type { AiAnswer, AiSettings, AiSetup } from "../ai/api";
import { writeAtomic } from "./files";

export type SecretBox = { available: () => Promise<boolean>; seal: (text: string) => Promise<Buffer>; open: (data: Buffer) => Promise<string> };
type Entry = { provider: AiProviderId; model: string; address?: string; models: AiModel[]; sealed?: string };
type Stored = { active?: AiProviderId; entries: Entry[] };
const keyFormat = /^[\x21-\x7e]{1,400}$/;
const isProvider = (value: unknown): value is AiProviderId => aiProviderIds.includes(value as AiProviderId);

/** Holds the keys. The window can ask for work to be done with a key, but can never read one. */
export class AiService {
  private stored?: Stored;
  private keys = new Map<AiProviderId, string>();
  private active?: { id: string; controller: AbortController };
  constructor(private path: string, private secrets: SecretBox, private request: (url: string, init: RequestInit) => Promise<Response>) {}

  private async load(): Promise<Stored> {
    if (this.stored) return this.stored;
    const stored: Stored = { entries: [] };
    try {
      const data = JSON.parse(await readFile(this.path, "utf8"));
      for (const entry of Array.isArray(data.entries) ? data.entries : []) {
        if (!isProvider(entry?.provider) || typeof entry.model !== "string" || stored.entries.some(item => item.provider === entry.provider)) continue;
        const models = (Array.isArray(entry.models) ? entry.models : []).filter((model: AiModel) =>
          typeof model?.id === "string" && typeof model.name === "string").slice(0, 1000);
        stored.entries.push({ provider: entry.provider, model: entry.model, models,
          ...(typeof entry.address === "string" ? { address: entry.address } : {}), ...(typeof entry.sealed === "string" ? { sealed: entry.sealed } : {}) });
      }
      if (stored.entries.some(entry => entry.provider === data.active)) stored.active = data.active;
    } catch { /* No AI service has been connected yet. */ }
    return this.stored = stored;
  }
  private async persist(stored: Stored) {
    await mkdir(dirname(this.path), { recursive: true });
    await writeAtomic(this.path, new TextEncoder().encode(JSON.stringify(stored)));
  }
  private async key(entry: Entry): Promise<string | undefined> {
    const known = this.keys.get(entry.provider);
    if (known !== undefined) return known;
    if (entry.sealed === undefined) return entry.provider === "custom" ? "" : undefined;
    try {
      const key = await this.secrets.open(Buffer.from(entry.sealed, "base64"));
      this.keys.set(entry.provider, key);
      return key;
    } catch { return undefined; }
  }

  async settings(): Promise<AiSettings> {
    const stored = await this.load();
    return { active: stored.active, connections: stored.entries.map(({ provider, model, models, address, sealed }) =>
      ({ provider, model, models, ...(address ? { address } : {}), remembered: sealed !== undefined || provider === "custom" && !this.keys.get(provider) })) };
  }

  async connect(setup: AiSetup): Promise<AiSettings> {
    if (!setup || !isProvider(setup.provider) || typeof setup.key !== "string") throw new Error("Choose an AI service.");
    const key = setup.key.trim();
    if (key ? !keyFormat.test(key) : setup.provider !== "custom") throw new Error("Paste the whole API key, without spaces.");
    const address = setup.provider === "custom" ? aiAddress(String(setup.address ?? "")) : undefined;
    const connection: AiConnection = { provider: setup.provider, key, ...(address ? { address } : {}) };
    const models = await listAiModels(connection, this.request, AbortSignal.timeout(20_000));
    const model = defaultAiModel(setup.provider, models);
    if (!model) throw new Error(`${aiName(setup.provider)} has no models this app can use.`);
    const stored = await this.load();
    const canKeep = Boolean(key) && await this.secrets.available().catch(() => false);
    const entry: Entry = { provider: setup.provider, model, models: models.slice(0, 1000), ...(address ? { address } : {}),
      ...(canKeep ? { sealed: (await this.secrets.seal(key)).toString("base64") } : {}) };
    const next: Stored = { active: setup.provider, entries: [...stored.entries.filter(item => item.provider !== setup.provider), entry] };
    await this.persist(next);
    this.keys.set(setup.provider, key);
    this.stored = next;
    return this.settings();
  }

  async choose(provider: unknown, model: unknown): Promise<AiSettings> {
    const stored = await this.load();
    const entry = stored.entries.find(item => item.provider === provider);
    if (!entry || !entry.models.some(item => item.id === model)) throw new Error("Choose a connected AI model.");
    const next: Stored = { active: entry.provider, entries: stored.entries.map(item => item === entry ? { ...entry, model: model as string } : item) };
    await this.persist(next);
    this.stored = next;
    return this.settings();
  }

  async forget(provider: unknown): Promise<AiSettings> {
    const stored = await this.load();
    const entries = stored.entries.filter(item => item.provider !== provider);
    const next: Stored = { entries, active: entries.some(item => item.provider === stored.active) ? stored.active : entries[0]?.provider };
    await this.persist(next);
    if (isProvider(provider)) this.keys.delete(provider);
    this.stored = next;
    return this.settings();
  }

  async ask(request: { id: string; instructions: string; text: string; image?: AiImage }): Promise<AiAnswer> {
    if (!request || typeof request.id !== "string" || typeof request.instructions !== "string" || typeof request.text !== "string" ||
        request.text.length > 60_000 || request.instructions.length > 20_000 ||
        (request.image !== undefined && (!["image/jpeg", "image/png"].includes(request.image?.type) || typeof request.image.data !== "string" ||
          request.image.data.length > 6_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(request.image.data)))) throw new Error("This AI request is too large or incomplete.");
    if (this.active) throw new Error("The AI is still working on the last request.");
    const controller = new AbortController();
    this.active = { id: request.id, controller };
    try {
      const stored = await this.load();
      const entry = stored.entries.find(item => item.provider === stored.active);
      if (!entry) throw new Error("Connect an AI service first.");
      const key = await this.key(entry);
      if (key === undefined) throw new Error(`The key for ${aiProviders[entry.provider].name} is no longer available. Add it again.`);
      const reply = await askAiPatiently({ provider: entry.provider, key, address: entry.address }, entry.model, entry.models, request.instructions, request.text, request.image,
        this.request, AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]));
      const nameOf = (id: string) => entry.models.find(item => item.id === id)?.name ?? id;
      return { text: reply.text, ...(reply.model === entry.model ? {} : { insteadOf: nameOf(entry.model), model: nameOf(reply.model) }) };
    } catch (error) {
      if (controller.signal.aborted) throw new Error("Cancelled.");
      if (error instanceof Error && error.name === "TimeoutError") throw new Error("The AI took too long to answer. Try again, or choose a faster model.");
      throw error;
    } finally { this.active = undefined; }
  }
  cancel(id: unknown) { if (this.active?.id === id) this.active?.controller.abort(); }
  close() { this.active?.controller.abort(); }
}
