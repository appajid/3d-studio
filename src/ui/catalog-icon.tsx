import type { CSSProperties } from "react";
import type { Primitive } from "../create/design";

const catalogHues = [210, 152, 25, 267, 45, 333, 181, 6];

export function catalogIconColor(key: string): CSSProperties {
  const index = Array.from(key).reduce((hash, character) =>
    (hash * 31 + character.charCodeAt(0)) % catalogHues.length, 0);
  return { "--catalog-hue": catalogHues[index] } as CSSProperties;
}

export function ShapeIcon({ shape, colorKey, hole, text, starter }: {
  shape: Primitive; colorKey: string; hole?: true; text?: string; starter?: boolean;
}) {
  const style = catalogIconColor(colorKey);
  if (shape === "text") return <span className="shape-letter" style={style} aria-hidden="true">{text ?? "Ab"}</span>;
  return <span className={`shape-icon ${shape}${hole ? " hole-preset" : ""}${starter ? " starter-preview" : ""}`} style={style} aria-hidden="true"><span /></span>;
}

