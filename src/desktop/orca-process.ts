import { spawn } from "node:child_process";

export class SliceCancelled extends Error {}
export function runOrcaProcess(binary: string, args: string[], directory: string, signal: AbortSignal, timeoutMs: number,
  tempDirectory = directory, engine = "OrcaSlicer") {
  if (signal.aborted) return Promise.reject(new SliceCancelled("Slicing was cancelled."));
  return new Promise<{ code: number | null; log: string }>((resolve, reject) => {
    let log = "";
    let stopped: "cancel" | "timeout" | undefined;
    let killed: ReturnType<typeof setTimeout> | undefined;
    const child = spawn(binary, args, {
      cwd: directory, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
      detached: process.platform !== "win32",
      env: { ...process.env, TMPDIR: tempDirectory, TEMP: tempDirectory, TMP: tempDirectory, LC_ALL: "C" },
    });
    const remember = (buffer: Buffer) => { log = (log + buffer.toString("utf8")).slice(-30_000); };
    child.stdout.on("data", remember);
    child.stderr.on("data", remember);
    function kill(force: boolean) {
      if (!child.pid) return;
      try {
        if (process.platform === "win32") child.kill(force ? "SIGKILL" : "SIGTERM");
        else process.kill(-child.pid, force ? "SIGKILL" : "SIGTERM");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") console.warn("Failed to terminate the slicer process.");
      }
    }
    function stop(reason: "cancel" | "timeout") {
      if (stopped) return;
      stopped = reason;
      kill(false);
      killed = setTimeout(() => kill(true), 2000);
    }
    const cancel = () => stop("cancel");
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    const deadline = setTimeout(() => stop("timeout"), timeoutMs);
    function cleanup() {
      clearTimeout(deadline);
      clearTimeout(killed);
      signal.removeEventListener("abort", cancel);
    }
    child.once("error", error => { cleanup(); reject(error); });
    child.once("close", code => {
      if (stopped && process.platform !== "win32") kill(true);
      cleanup();
      if (stopped === "cancel") reject(new SliceCancelled("Slicing was cancelled."));
      else if (stopped === "timeout") reject(new Error(`${engine} timed out. Try a smaller or simpler model.`));
      else resolve({ code, log });
    });
  });
}
