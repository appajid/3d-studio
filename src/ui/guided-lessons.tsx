import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { localDimensions, type ObjectNode } from "../create/design";

export type ModelLesson = {
  projectId: string;
  plateId: string;
  boxId?: string;
  step: "add" | "resize" | "save" | "reopen" | "export" | "reimport" | "complete";
  file?: { name: string; revision: number };
  exported?: { name: string; bytes: Uint8Array };
};

export const practiceSize = [40, 24, 26] as const;

export function isPracticeBox(object: ObjectNode | undefined): object is ObjectNode {
  return !!object && !object.hidden && !object.role && object.source.kind === "primitive" &&
    object.source.primitive === "box" && localDimensions(object).every((size, axis) =>
      Math.abs(size * object.transform.scale[axis] - practiceSize[axis]) < 0.000001);
}

export function GuidedLessons({ children, open, toggle }: { children: ReactNode; open: boolean; toggle: () => void }) {
  return <section className="guided-lessons" aria-label="Guided lessons">
    <div className="guided-lesson-header">
      <button type="button" aria-expanded={open} onClick={toggle}>Guided lessons</button>
    </div>
    {open && children}
  </section>;
}

export function LessonStep({ step, title, children, actions, focusKey }: {
  step: string;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  focusKey?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const progress = useId();
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step, title, focusKey]);
  return <div className="guided-lesson-step">
    <div role="status">
      <p id={progress} className="guided-lesson-progress">{step}</p>
      <h3 ref={heading} tabIndex={-1} aria-describedby={progress}>{title}</h3>
      {children}
    </div>
    {actions && <div className="guided-lesson-actions">{actions}</div>}
  </div>;
}
