import { Component, useEffect, useRef, type ReactNode } from "react";
import type { Project } from "../create/design";
import type { RecoveryInfo } from "../desktop/recovery";

type Snapshot = { project: Project; fileName?: string };
let latest: Snapshot | undefined;

const quietMs = 4000;
const longestWaitMs = 20_000;

/** Keeps a separate copy of unsaved work while someone edits, and removes it once the work is saved. */
export function useAutosave(ready: boolean, dirty: boolean, mark: string, snapshot: () => Snapshot, failed: (message: string) => void) {
  const waitingSince = useRef<number>(undefined);
  const current = useRef({ snapshot, failed });
  current.current = { snapshot, failed };
  const cleared = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (!dirty) {
      latest = undefined;
      waitingSince.current = undefined;
      if (!cleared.current) void window.studio.clearRecovery().then(() => { cleared.current = true; }, () => undefined);
      return;
    }
    cleared.current = false;
    latest = current.current.snapshot();
    const now = Date.now();
    waitingSince.current ??= now;
    const timer = setTimeout(() => {
      waitingSince.current = undefined;
      const { project, fileName } = current.current.snapshot();
      window.studio.saveRecovery(project, fileName).catch(() =>
        current.current.failed("The automatic safety copy could not be made. Save your project to keep your work."));
    }, Math.max(0, Math.min(quietMs, waitingSince.current + longestWaitMs - now)));
    return () => clearTimeout(timer);
  }, [ready, dirty, mark]);
}

export function RecoveryDialog({ info, busy, restore, discard }: {
  info: RecoveryInfo; busy: boolean; restore: () => void; discard: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="recovery-title" onKeyDown={event => event.stopPropagation()} onCancel={event => event.preventDefault()}>
    <h2 id="recovery-title">Restore your unsaved work?</h2>
    <p>3D Studio closed before “{info.title}” was saved. The automatic copy is from {new Date(info.savedAt).toLocaleString(undefined, {
      dateStyle: "medium", timeStyle: "short" })}.{info.fileName && ` Your file ${info.fileName} has not been changed.`}</p>
    <div className="dialog-buttons">
      <button type="button" disabled={busy} onClick={discard}>Delete the copy</button>
      <button type="button" className="primary" autoFocus disabled={busy} onClick={restore}>Restore my work</button>
    </div>
  </dialog>;
}

/** Without this, one display error would leave an empty window. */
export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean; kept: boolean }> {
  state = { failed: false, kept: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    console.error("The window could not be displayed.", error);
    if (latest) void window.studio.saveRecovery(latest.project, latest.fileName).then(() => this.setState({ kept: true }), () => undefined);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="crash-screen" role="alert">
      <h1>Something went wrong</h1>
      <p>{this.state.kept ? "Your work has been kept. Reopen the window to restore it." : "Reopen the window to continue. If you had unsaved work, you will be offered the latest automatic copy."}</p>
      <button className="primary" autoFocus onClick={() => void window.studio.reloadWindow()}>Reopen</button>
    </div>;
  }
}
