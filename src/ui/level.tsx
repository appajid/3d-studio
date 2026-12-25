import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { readPreference, writePreference } from "./preferences";

export const levels = ["beginner", "intermediate", "advanced"] as const;
export type Level = typeof levels[number];
export const levelNames: Record<Level, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
const descriptions: Record<Level, [string, string]> = {
  beginner: ["I’m new to this", "Plain words and the few tools you need to design and print something."],
  intermediate: ["I’ve done some designing or printing", "Exact sizes, sketches and the main print settings."],
  advanced: ["Show me everything", "Every tool and every setting the app has."],
};

export function savedLevel(): Level | undefined {
  const value = readPreference("level");
  return levels.includes(value as Level) ? value as Level : undefined;
}
export const saveLevel = (level: Level) => writePreference("level", level);

export const LevelContext = createContext<Level>("beginner");
export function useLevel() {
  const level = useContext(LevelContext);
  const has = (minimum: Level) => levels.indexOf(level) >= levels.indexOf(minimum);
  return { level, more: has("intermediate"), all: has("advanced") };
}
/** Shows its contents from this level up. Levels change what is shown, never the project. */
export function From({ level, children }: { level: Exclude<Level, "beginner">; children: ReactNode }) {
  const { more, all } = useLevel();
  return (level === "intermediate" ? more : all) ? <>{children}</> : null;
}

export function LevelPicker({ level, change }: { level: Level; change: (level: Level) => void }) {
  return <select className="level-picker" aria-label="Experience level" title="Choose how much the app shows. Your project never changes."
    value={level} onChange={event => change(event.currentTarget.value as Level)}>
    {levels.map(value => <option key={value} value={value}>{levelNames[value]}</option>)}
  </select>;
}

export function WelcomeDialog({ choose }: { choose: (level: Level) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="welcome-dialog" aria-labelledby="welcome-title" onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); choose("beginner"); }}>
    <h2 id="welcome-title">Welcome to 3D Studio</h2>
    <p>Design, slice and print in one place. How much would you like to see?</p>
    <div className="level-cards">{levels.map(value => <button type="button" key={value} autoFocus={value === "beginner"} onClick={() => choose(value)}>
      <strong>{levelNames[value]}</strong><span>{descriptions[value][0]}</span><small>{descriptions[value][1]}</small>
    </button>)}</div>
    <p className="welcome-note">You can switch at any time from the top of the window. Your projects stay the same.</p>
  </dialog>;
}
