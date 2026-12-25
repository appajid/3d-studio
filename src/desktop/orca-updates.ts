import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, chmod, mkdir, mkdtemp, rename, rm, statfs, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { orcaVersion } from "../print/setup";
import { unzip } from "./unzip";

const run = promisify(execFile);
const bundleName = "OrcaSlicer.app";
const executable = ["Contents", "MacOS", "OrcaSlicer"];
type Artifact = { version: string; url: string; sha256: string; bytes: number };
const signingRequirement = 'anchor apple generic and identifier "com.orcaslicer.OrcaSlicer" and certificate leaf[subject.OU] = "XQK7C38HH5"';

// Advance this artifact together with the verified slicer version and its printer presets.
const qualifiedMacArtifact = {
  version: "2.5.3",
  url: "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.3/OrcaSlicer_Mac_universal_V2.5.3.dmg",
  sha256: "7bc16298bf452f6c497e639c7e87d7f91725c0758ba97828fb48282a129af7bc",
  bytes: 364_915_932,
} as const;
const releases = "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.3/";
const qualifiedArtifacts: Record<string, Artifact | undefined> = {
  "darwin-arm64": qualifiedMacArtifact, "darwin-x64": qualifiedMacArtifact,
  "win32-x64": { version: "2.5.3", url: `${releases}OrcaSlicer_Windows_V2.5.3_x64_portable.zip`,
    sha256: "b584b648c650e317fa506490317a57f38d1cf9b71d94656c717ce8ed395ea5e2", bytes: 202_093_883 },
  "linux-x64": { version: "2.5.3", url: `${releases}OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.5.3.AppImage`,
    sha256: "9f267beb0d6264d0326c888616d2a5a81461acb847de1c44a5a3178b3049b89a", bytes: 201_165_304 },
};

function qualifiedArtifact(): Artifact {
  const artifact = qualifiedArtifacts[`${process.platform}-${process.arch}`];
  if (artifact?.version !== orcaVersion) throw new Error("No automatic slicer update is available for this build.");
  return artifact;
}
// The Windows program writes its version to a console window that 3D Studio cannot read, so its files are checked instead.
const windowsPrograms = {
  "orca-slicer.exe": "6b13e24b2287644b23c99f8a8ec59c33b61148a17db4607b08d6e91c70a3ef29",
  "OrcaSlicer.dll": "37ec1dafadef49b086c5ec443ddcc013d4ce9e689757e9448114c41f62bd4d94",
};
export async function isOfficialWindowsOrca(binary: string, signal: AbortSignal) {
  try {
    for (const [name, expected] of Object.entries(windowsPrograms)) {
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(join(dirname(binary), name), { signal })) hash.update(chunk);
      if (hash.digest("hex") !== expected) return false;
    }
    return true;
  } catch { return false; }
}
/** Megabytes to download on this computer, or undefined where 3D Studio cannot set up the slicer itself. */
export function orcaDownloadMegabytes() {
  const artifact = qualifiedArtifacts[`${process.platform}-${process.arch}`];
  return artifact?.version === orcaVersion ? Math.round(artifact.bytes / 1e6) : undefined;
}

export function managedOrcaApp(root: string) {
  return join(root, orcaVersion, bundleName);
}

export function managedOrcaBinary(root: string) {
  if (process.platform === "win32") return join(root, orcaVersion, "orca-slicer.exe");
  if (process.platform === "linux") return join(root, orcaVersion, "squashfs-root", "AppRun");
  return join(managedOrcaApp(root), ...executable);
}

export async function verifyManagedOrcaApp(app: string) {
  // Other systems have no built-in signature check. Their download is checked before it is unpacked.
  if (process.platform !== "darwin") return;
  await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", "-R", `=${signingRequirement}`, app], { timeout: 60_000 });
}

export async function verifyOrcaDiskImage(image: string, signal: AbortSignal) {
  const artifact = qualifiedArtifact();
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(image, { signal })) {
    size += chunk.length;
    if (size > artifact.bytes) throw new Error("The slicer disk image exceeds its expected size.");
    hash.update(chunk);
  }
  if (size !== artifact.bytes || hash.digest("hex") !== artifact.sha256) {
    throw new Error("The slicer disk image did not match its verified checksum.");
  }
}

type DownloadOptions = { artifact?: { url: string; bytes: number }; fetcher?: typeof fetch; quietMs?: number; pauseMs?: number;
  progress?: (received: number, total: number) => void };

/**
 * Downloads the slicer. When the connection drops or goes quiet it reconnects and carries on from the last
 * byte received, and gives up after five tries in a row without any new data.
 */
export async function downloadOrcaImage(path: string, signal: AbortSignal, options: DownloadOptions = {}) {
  const { artifact = qualifiedArtifact(), quietMs = 45_000, pauseMs = 2_000, progress } = options;
  let received = 0;
  for (let failures = 0; received < artifact.bytes;) {
    const before = received, attempt = new AbortController();
    let watchdog = setTimeout(() => attempt.abort(new Error("The slicer download went quiet.")), quietMs);
    try {
      const both = AbortSignal.any([signal, attempt.signal]);
      const response = await openDownload(artifact.url, received, both, options.fetcher ?? fetch);
      // Some servers ignore the request to resume and send the whole file again.
      if (received && response.status !== 206) received = 0;
      const counter = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          clearTimeout(watchdog);
          watchdog = setTimeout(() => attempt.abort(new Error("The slicer download went quiet.")), quietMs);
          if (received + chunk.length > artifact.bytes) return done(new Error("The slicer download exceeds its expected size."));
          done(null, chunk);
        },
      });
      const file = createWriteStream(path, { flags: received ? "r+" : "w", start: received, mode: 0o600 });
      const written = received;
      const count = () => { received = written + file.bytesWritten; progress?.(received, artifact.bytes); };
      counter.on("data", count);
      try {
        await pipeline(Readable.fromWeb(response.body as unknown as NodeReadableStream<Uint8Array>), counter, file, { signal: both });
      } finally { count(); }
      if (received < artifact.bytes) throw new Error("The slicer download stopped early.");
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof Error && /exceeds|outside GitHub/.test(error.message)) throw error;
      failures = received > before ? 1 : failures + 1;
      if (failures >= 5) throw error;
      await delay(pauseMs * failures, undefined, { signal });
    } finally { clearTimeout(watchdog); }
  }
}

async function openDownload(address: string, from: number, signal: AbortSignal, fetcher: typeof fetch) {
  let url = new URL(address);
  for (let redirects = 0; redirects < 4; redirects++) {
    if (url.protocol !== "https:" || !["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(url.hostname)) {
      throw new Error("The slicer download redirected outside GitHub release storage.");
    }
    const response = await fetcher(url, { signal, redirect: "manual", headers: from ? { range: `bytes=${from}-` } : {} });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new Error("The slicer download could not be completed.");
    return response;
  }
  throw new Error("The slicer download redirected too many times.");
}

export async function installQualifiedOrcaImage(root: string, image: string, signal: AbortSignal,
  verifyBinary: (binary: string, signal: AbortSignal) => Promise<void>) {
  await verifyOrcaDiskImage(image, signal);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(join(root, ".install-"));
  const staged = join(scratch, orcaVersion);
  let device: string | undefined;
  try {
    await mkdir(staged);
    signal.throwIfAborted();
    const mounted = await run("/usr/bin/hdiutil", ["attach", image, "-readonly", "-nobrowse", "-noautoopen", "-plist"], { timeout: 90_000 });
    const mountInfo = join(scratch, "mount.plist");
    await writeFile(mountInfo, mounted.stdout);
    const converted = await run("/usr/bin/plutil", ["-convert", "json", "-o", "-", mountInfo], { timeout: 10_000 });
    const entities = (JSON.parse(converted.stdout) as { "system-entities": { "dev-entry"?: string; "mount-point"?: string }[] })["system-entities"];
    device = entities.find(entry => /^\/dev\/disk\d+$/.test(entry["dev-entry"] ?? ""))?.["dev-entry"];
    const mount = entities.find(entry => entry["mount-point"])?.["mount-point"];
    if (!device || !mount || dirname(mount) !== "/Volumes") throw new Error("The slicer disk image did not mount as expected.");
    const source = join(mount, bundleName);
    const copy = join(staged, bundleName);
    await verifyManagedOrcaApp(source);
    signal.throwIfAborted();
    await run("/usr/bin/ditto", [source, copy], { timeout: 90_000 });
    await verifyManagedOrcaApp(copy);
    await verifyBinary(join(copy, ...executable), signal);
    signal.throwIfAborted();
    const destination = join(root, orcaVersion);
    try {
      await rename(staged, destination);
    } catch (error) {
      if (!["EEXIST", "ENOTEMPTY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      // Another instance can publish the same release while this copy is being verified.
      await access(managedOrcaBinary(root));
      await verifyManagedOrcaApp(managedOrcaApp(root));
      await verifyBinary(managedOrcaBinary(root), signal);
    }
  } finally {
    try {
      if (device) {
        try { await run("/usr/bin/hdiutil", ["detach", device], { timeout: 30_000 }); }
        catch { await run("/usr/bin/hdiutil", ["detach", "-force", device], { timeout: 30_000 }); }
      }
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}

/** Windows and Linux: unpacks the checked download into the app's own folder. Nothing is installed system-wide. */
async function installQualifiedOrcaArchive(root: string, archive: string, signal: AbortSignal,
  verifyBinary: (binary: string, signal: AbortSignal) => Promise<void>) {
  await verifyOrcaDiskImage(archive, signal);
  const scratch = await mkdtemp(join(root, ".install-"));
  const staged = join(scratch, orcaVersion);
  try {
    await mkdir(staged);
    if (process.platform === "win32") await unzip(archive, staged, signal, 2_000_000_000);
    else {
      await chmod(archive, 0o700);
      await run(archive, ["--appimage-extract"], { cwd: staged, timeout: 180_000, maxBuffer: 64_000_000, signal });
    }
    await verifyBinary(managedOrcaBinary(scratch), signal);
    signal.throwIfAborted();
    const destination = join(root, orcaVersion);
    // Anything already here failed its check, or this download would not have started.
    await rm(destination, { recursive: true, force: true });
    await rename(staged, destination);
  } finally { await rm(scratch, { recursive: true, force: true }); }
}

export async function downloadAndInstallOrca(root: string, signal: AbortSignal,
  verifyBinary: (binary: string, signal: AbortSignal) => Promise<void>, progress?: DownloadOptions["progress"]) {
  const artifact = qualifiedArtifact();
  await mkdir(root, { recursive: true, mode: 0o700 });
  const storage = await statfs(root);
  if (storage.bavail * storage.bsize < artifact.bytes * 5) {
    throw new Error("Free disk space to install the local slicer, or choose an existing installation.");
  }
  const scratch = await mkdtemp(join(root, ".download-"));
  const image = join(scratch, "OrcaSlicer.download");
  try {
    await downloadOrcaImage(image, AbortSignal.any([signal, AbortSignal.timeout(3 * 60 * 60_000)]), { progress });
    await (process.platform === "darwin" ? installQualifiedOrcaImage : installQualifiedOrcaArchive)(root, image, signal, verifyBinary);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
