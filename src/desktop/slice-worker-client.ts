import { Worker } from "node:worker_threads";
import { SliceCancelled } from "./orca-process";

export function workerJob<T>(path: string, input: object, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(new SliceCancelled("Slicing was cancelled."));
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(path, { workerData: input });
    let cancelled = false;
    const stop = () => { cancelled = true; void worker.terminate().catch(reject); };
    const cleanup = () => signal.removeEventListener("abort", stop);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    worker.once("message", ({ value, error }) => {
      if (cancelled) return;
      cleanup();
      if (error) reject(new Error(error)); else resolve(value);
    });
    worker.once("error", error => { cleanup(); reject(error); });
    worker.once("exit", () => {
      cleanup();
      reject(cancelled ? new SliceCancelled("Slicing was cancelled.") : new Error("The slicer worker stopped before completing."));
    });
  });
}
