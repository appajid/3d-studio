import { isIPv4 } from "node:net";

export const responseLimit = 2 * 1024 * 1024;

export function printerAddress(input: string) {
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("Enter the full local printer URL, starting with http:// or https://."); }
  const octets = url.hostname.split(".").map(Number);
  const local = octets[0] === 10 || (octets[0] === 192 && octets[1] === 168) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31);
  if (!/^https?:\/\/\d+\.\d+\.\d+\.\d+(?::\d+)?(?:\/|$)/.test(input) || !isIPv4(url.hostname) ||
      !local || url.username || url.password || url.search || url.hash || !/^\/(?:[\w.-]+\/)*[\w.-]*\/?$/.test(url.pathname)) {
    throw new Error("Use a private IPv4 address and optional server port or path.");
  }
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url;
}

export function cameraAddress(input: string, base: URL) {
  if (!input || input.length > 1024) return undefined;
  try {
    const url = new URL(input, base);
    if (url.origin === base.origin && !url.username && !url.password && !url.hash) return url;
  } catch { /* Unavailable camera. */ }
  return undefined;
}

export async function boundedBody(response: Response, limit: number) {
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) throw new Error("The printer returned too much data.");
      chunks.push(Buffer.from(value));
    }
  } finally { void reader.cancel().catch(() => undefined); }
}

export class PrinterHttp {
  constructor(readonly base: URL, private readonly key: string, private readonly request: typeof fetch) {}
  async fetch(path: string | URL, init: RequestInit = {}, timeout = 5000) {
    const url = new URL(path, this.base);
    if (url.origin !== this.base.origin) throw new Error("The printer returned a different server address.");
    const headers = new Headers(init.headers);
    if (this.key) headers.set("X-Api-Key", this.key);
    let response: Response;
    try {
      response = await this.request(url, { ...init, headers, signal: AbortSignal.timeout(timeout), redirect: "error", cache: "no-store" });
    } catch { throw new Error("Could not reach the printer. Check the address and connection."); }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(response.status === 401 || response.status === 403 ? "The printer rejected the API key or its permissions." :
        `The printer returned HTTP ${response.status}.`);
    }
    return response;
  }
  async json(path: string, init?: RequestInit, timeout?: number): Promise<unknown> {
    const response = await this.fetch(path, init, timeout);
    try { return JSON.parse((await boundedBody(response, responseLimit)).toString("utf8")); }
    catch { throw new Error("The printer returned an invalid API response."); }
  }
}

export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function number(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
}
export function label(value: unknown) {
  return typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 180) : "";
}
export function fraction(value: unknown, scale = 1) {
  const input = number(value);
  if (input !== undefined && input >= 0 && input <= scale) return input / scale;
}
