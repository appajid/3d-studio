export const aiProviderIds = ["gemini", "openrouter", "openai", "anthropic", "custom"] as const;
export type AiProviderId = typeof aiProviderIds[number];
export type AiProviderInfo = {
  name: string; free: boolean; keyPage?: string; keyHint: string; note: string;
};
export const aiProviders: Record<AiProviderId, AiProviderInfo> = {
  gemini: { name: "Google Gemini", free: true, keyPage: "https://aistudio.google.com/apikey",
    keyHint: "Sign in with a Google account, choose Create API key, then copy it.",
    note: "Free with a daily limit. Google may use what you type on the free plan to improve its products." },
  openrouter: { name: "OpenRouter free models", free: true, keyPage: "https://openrouter.ai/settings/keys",
    keyHint: "Create an account, choose Create key, then copy it.",
    note: "Free with a daily limit. It passes your request to different AI companies, and some may keep it." },
  openai: { name: "OpenAI", free: false, keyPage: "https://platform.openai.com/api-keys",
    keyHint: "Needs a paid API account.", note: "You pay OpenAI for what you use." },
  anthropic: { name: "Claude (Anthropic)", free: false, keyPage: "https://platform.claude.com/settings/keys",
    keyHint: "Needs a paid API account.", note: "You pay Anthropic for what you use." },
  custom: { name: "Another service or this computer", free: false,
    keyHint: "Works with services that follow the OpenAI chat format, including Ollama and LM Studio.",
    note: "Cost and privacy depend on the service you connect." },
};
export type AiImage = { type: "image/jpeg" | "image/png"; data: string };
export type AiModel = { id: string; name: string; free?: true };
export type AiConnection = { provider: AiProviderId; key: string; address?: string };
type Fetch = (url: string, init: RequestInit) => Promise<Response>;
const replyLimit = 2 * 1024 * 1024;

/** Custom services need HTTPS unless they run on this computer. */
export function aiAddress(input: string) {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error("Enter the full address, such as http://localhost:11434/v1."); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("Use an https:// address. Only services on this computer can use http://.");
  }
  if (url.username || url.password || url.search || url.hash) throw new Error("Enter the address without a password or extra options.");
  return url.href.replace(/\/+$/, "");
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown) => Array.isArray(value) ? value.map(record) : [];

function baseOf({ provider, address }: AiConnection) {
  return { gemini: "https://generativelanguage.googleapis.com/v1beta", openrouter: "https://openrouter.ai/api/v1",
    openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com/v1", custom: provider === "custom" ? aiAddress(address ?? "") : "" }[provider];
}
function headersOf({ provider, key }: AiConnection): Record<string, string> {
  if (provider === "gemini") return { "x-goog-api-key": key };
  if (provider === "anthropic") return { "x-api-key": key, "anthropic-version": "2023-06-01" };
  return key ? { Authorization: `Bearer ${key}` } : {};
}

async function readLimited(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > replyLimit) {
      void reader.cancel().catch(() => undefined);
      throw new Error("The AI service sent too much data.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** An answer from the service itself that says it could not help. */
export class AiServiceError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** How to name a service in a sentence. */
export const aiName = (provider: AiProviderId) => provider === "custom" ? "Your AI service" : aiProviders[provider].name;

function explain(status: number, connection: AiConnection, detail: string) {
  const { free } = aiProviders[connection.provider], name = aiName(connection.provider);
  if (status === 401 || status === 403 || (status === 400 && /api.?key/i.test(detail))) return `${name} did not accept this key. Check it and try again.`;
  if (status === 402) return `Your ${name} account needs credit before it can answer.`;
  if (status === 404) return "That AI model is no longer available. Choose another model.";
  if (status === 429) return free ? "You have reached the free limit for now. Try again later, or add another AI service."
    : `${name} is limiting requests. Wait a little and try again.`;
  if (status >= 500) return `${name} is having trouble right now. Try again in a few minutes.`;
  return `${name} could not handle the request (error ${status}).`;
}

async function call(connection: AiConnection, fetcher: Fetch, path: string, signal: AbortSignal, body?: object) {
  let response: Response;
  try {
    response = await fetcher(baseOf(connection) + path, { method: body ? "POST" : "GET", signal, redirect: "error",
      headers: { ...headersOf(connection), ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch (error) {
    if (signal.aborted) throw signal.reason instanceof Error && signal.reason.name === "TimeoutError"
      ? new Error("The AI took too long to answer. Try again, or choose a faster model.") : error;
    throw new Error(`Could not reach ${connection.provider === "custom" ? "your AI service" : aiName(connection.provider)}. Check ${connection.provider === "custom" ? "the address and that it is running" : "your internet connection"}.`);
  }
  const text = await readLimited(response);
  if (!response.ok) throw new AiServiceError(explain(response.status, connection, text.slice(0, 2000)), response.status);
  try { return record(JSON.parse(text)); } catch { throw new Error("The AI service sent an unexpected reply."); }
}

export async function listAiModels(connection: AiConnection, fetcher: Fetch, signal: AbortSignal): Promise<AiModel[]> {
  const { provider } = connection;
  if (provider === "gemini") {
    const data = await call(connection, fetcher, "/models?pageSize=1000", signal);
    return list(data.models).flatMap(model => {
      const id = String(model.name ?? "").replace(/^models\//, "");
      const methods = Array.isArray(model.supportedGenerationMethods) ? model.supportedGenerationMethods : [];
      return /^gem(?:ini|ma)-[\w.-]+$/.test(id) && methods.includes("generateContent") &&
        !/image|tts|audio|live|embed|robotics|computer/.test(id) ? [{ id, name: String(model.displayName ?? id).slice(0, 80) }] : [];
    });
  }
  // OpenRouter's model list is public, so check the key itself first.
  if (provider === "openrouter") await call(connection, fetcher, "/key", signal);
  const data = await call(connection, fetcher, provider === "anthropic" ? "/models?limit=1000" : "/models", signal);
  const models = list(data.data).flatMap((model): AiModel[] => {
    const id = typeof model.id === "string" ? model.id : "";
    if (!id || id.length > 200 || /[\s\u0000-\u001f]/.test(id)) return [];
    const free = provider === "openrouter" && id.endsWith(":free");
    return [{ id, name: String(model.display_name ?? model.name ?? id).slice(0, 80), ...(free ? { free: true as const } : {}) }];
  });
  if (provider === "openai") return models.filter(({ id }) => /^(?:gpt|o\d|chatgpt)/.test(id) && !/audio|realtime|image|transcribe|tts|search|instruct/.test(id));
  if (provider === "openrouter") return [{ id: "openrouter/free", name: "Any free model", free: true },
    ...models.filter(model => model.free), ...models.filter(model => !model.free && model.id !== "openrouter/free")];
  return models;
}

const version = (id: string) => Number(/(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);
/** A sensible starting model. The list comes from the service, so new models appear without an app update. */
export function defaultAiModel(provider: AiProviderId, models: readonly AiModel[]) {
  if (provider === "openrouter") return "openrouter/free";
  const stable = models.filter(({ id }) => !/preview|exp|latest/.test(id));
  const pool = stable.length ? stable : [...models];
  const best = (pattern: RegExp) => pool.filter(({ id }) => pattern.test(id)).sort((a, b) => version(b.id) - version(a.id))[0]?.id;
  return (provider === "gemini" ? best(/^gemini-[\d.]+-flash$/) ?? best(/flash/)
    : provider === "openai" ? best(/^gpt-[\d.]+$/) ?? best(/^gpt/)
    : provider === "anthropic" ? pool.find(({ id }) => /sonnet/.test(id))?.id : undefined) ?? models[0]?.id;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason);
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener("abort", stop); resolve(); }, ms);
  signal.addEventListener("abort", stop, { once: true });
});

/** Other free models to try when one is busy. Paid services never change model, because the price could differ. */
export function backupAiModels(provider: AiProviderId, chosen: string, models: readonly AiModel[]) {
  if (provider === "openrouter") return chosen.endsWith(":free") ? ["openrouter/free"] : [];
  // Only Flash models: moving up to a larger model could cost money on a paid Google plan.
  if (provider !== "gemini" || !/flash/.test(chosen)) return [];
  const lite = (id: string) => /lite/.test(id);
  return models.map(({ id }) => id).filter(id => /^gemini-[\d.]+-flash(?:-lite)?$/.test(id) && id !== chosen && (lite(id) || !lite(chosen)))
    .sort((a, b) => version(b) - version(a)).slice(0, 4);
}

/** Busy services usually answer moments later, so this tries again, then tries the backup models. */
export async function askAiPatiently(connection: AiConnection, model: string, models: readonly AiModel[], instructions: string, text: string,
  image: AiImage | undefined, fetcher: Fetch, signal: AbortSignal, pause = wait): Promise<{ text: string; model: string }> {
  const backups = backupAiModels(connection.provider, model, models);
  const rounds = [model, 1500, model, ...backups, 6000, model, ...backups];
  let busy: AiServiceError | undefined;
  let limited: AiServiceError | undefined;
  const unusable = new Set<string>();
  for (const next of rounds) {
    if (typeof next === "number") {
      if (!unusable.has(model) || backups.some(id => !unusable.has(id))) await pause(next, signal);
      continue;
    }
    if (unusable.has(next)) continue;
    try {
      return { text: await askAi(connection, next, instructions, text, image, fetcher, signal), model: next };
    } catch (error) {
      if (!(error instanceof AiServiceError)) throw error;
      if (error.status >= 500) busy = error;
      // Each model has its own free limit, so another one may still answer.
      else if (error.status === 429 && backups.length) { limited = error; unusable.add(next); }
      else if (next !== model && [400, 404].includes(error.status)) unusable.add(next);
      else throw error;
    }
  }
  if (!busy) throw limited!;
  throw new AiServiceError(`${aiName(connection.provider)} is too busy to answer right now, after several tries. ` +
    "Your key is fine and your words are kept. Try again in a few minutes, or connect another AI service.", busy.status);
}

export async function askAi(connection: AiConnection, model: string, instructions: string, text: string,
  image: AiImage | undefined, fetcher: Fetch, signal: AbortSignal): Promise<string> {
  const { provider } = connection;
  let reply: unknown;
  if (provider === "gemini") {
    const data = await call(connection, fetcher, `/models/${encodeURIComponent(model)}:generateContent`, signal, {
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: "user", parts: [...(image ? [{ inlineData: { mimeType: image.type, data: image.data } }] : []), { text }] }],
      generationConfig: { responseMimeType: "application/json" },
    });
    const parts = list(record(list(data.candidates)[0]?.content).parts);
    reply = parts.filter(part => part.thought !== true).map(part => typeof part.text === "string" ? part.text : "").join("");
  } else if (provider === "anthropic") {
    const data = await call(connection, fetcher, "/messages", signal, {
      model, max_tokens: 8000, system: instructions,
      messages: [{ role: "user", content: [
        ...(image ? [{ type: "image", source: { type: "base64", media_type: image.type, data: image.data } }] : []), { type: "text", text }] }],
    });
    reply = list(data.content).map(part => typeof part.text === "string" ? part.text : "").join("");
  } else {
    const data = await call(connection, fetcher, "/chat/completions", signal, {
      model, messages: [{ role: "system", content: instructions }, { role: "user", content: image
        ? [{ type: "text", text }, { type: "image_url", image_url: { url: `data:${image.type};base64,${image.data}` } }] : text }],
    });
    reply = record(list(data.choices)[0]?.message).content;
  }
  if (typeof reply !== "string" || !reply.trim()) throw new Error("The AI sent an empty answer. Try again, or choose another model.");
  return reply;
}
