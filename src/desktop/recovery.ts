import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Project } from "../create/design";
import { archiveLimit } from "../library/zip";
import { readBounded, writeAtomic } from "./files";

export type RecoveryInfo = { title: string; savedAt: string; fileName?: string };
type Codec = {
  encode: (project: Project) => Promise<{ bytes: Uint8Array; hash: string }>;
  decode: (bytes: Uint8Array) => Promise<{ project: Project; hash: string }>;
};

/**
 * Keeps one copy of the unsaved project outside the user's own files.
 * The copy left by an earlier run stays untouched until the user restores or discards it.
 */
export class RecoveryStore {
  private queue: Promise<unknown> = Promise.resolve();
  private latest = 0;
  private decided = false;
  constructor(private directory: string, private codec: Codec) {}

  private path(name: string) { return join(this.directory, name); }
  private run<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Work left behind by a crash, or nothing. */
  pending(): Promise<RecoveryInfo | null> {
    return this.run(async () => {
      if (this.decided) return null;
      const info = await this.info();
      if (!info) this.decided = true;
      return info;
    });
  }
  private async info(): Promise<RecoveryInfo | null> {
    try {
      const { title, savedAt, fileName, hash } = JSON.parse(await readFile(this.path("recovery.json"), "utf8"));
      if (typeof title !== "string" || typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt)) || typeof hash !== "string") return null;
      return { title: title.slice(0, 80), savedAt, ...(typeof fileName === "string" ? { fileName: fileName.slice(0, 260) } : {}) };
    } catch { return null; }
  }

  save(project: Project, fileName?: string): Promise<boolean> {
    const turn = ++this.latest;
    return this.run(async () => {
      // Skip work that a newer edit has already replaced.
      if (!this.decided || turn !== this.latest) return false;
      const { bytes, hash } = await this.codec.encode(project);
      if (turn !== this.latest) return false;
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeAtomic(this.path("recovery.3dstudio"), bytes);
      await writeAtomic(this.path("recovery.json"), new TextEncoder().encode(JSON.stringify({
        title: project.title, savedAt: new Date().toISOString(), hash, ...(fileName ? { fileName } : {}) })));
      return true;
    });
  }

  restore(): Promise<Project> {
    return this.run(async () => {
      try {
        const { project } = await this.codec.decode(await readBounded(this.path("recovery.3dstudio"), archiveLimit));
        this.decided = true;
        return project;
      } catch {
        // Keep the damaged copy so it can still be examined, and let new work be protected.
        await rename(this.path("recovery.3dstudio"), this.path("recovery-damaged.3dstudio")).catch(() => undefined);
        await rm(this.path("recovery.json"), { force: true });
        this.decided = true;
        throw new Error("The recovered project could not be opened. A copy was kept in the app’s data folder.");
      }
    });
  }

  /** Called when work is saved, or when the user chooses not to keep it. */
  clear(): Promise<void> {
    this.latest++;
    return this.run(async () => {
      this.decided = true;
      await rm(this.path("recovery.json"), { force: true });
      await rm(this.path("recovery.3dstudio"), { force: true });
    });
  }

  /** A normal close ends the need for a copy, unless the user has not yet answered about an earlier one. */
  closeSession(): Promise<void> { return this.decided ? this.clear() : this.settled(); }

  /** After the window crashes, its last copy becomes pending again. */
  reopen() { this.latest++; this.decided = false; }
  settled(): Promise<void> { return this.run(async () => undefined); }
}
