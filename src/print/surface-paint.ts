import type { FilamentChannel } from "./filaments";

export const paintDirections = {
  top: "Top-facing", bottom: "Bottom-facing", front: "Front-facing", back: "Back-facing",
  left: "Left-facing", right: "Right-facing",
} as const;
export type PaintDirection = keyof typeof paintDirections;
export type SurfaceColors = Partial<Record<PaintDirection, FilamentChannel>>;
export type SurfacePaint = Record<string, SurfaceColors>;

export function validateSurfacePaint(input: unknown): asserts input is SurfacePaint {
  const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  if (!record(input) || Object.keys(input).length > 500 || Object.entries(input).some(([id, faces]) =>
    !/^[\da-f-]{36}$/i.test(id) || !record(faces) || Object.entries(faces).some(([face, channel]) =>
      !Object.hasOwn(paintDirections, face) || typeof channel !== "number" ||
      !Number.isInteger(channel) || channel < 0 || channel > 3))) {
    throw new Error("Choose valid model surfaces and filament colors.");
  }
}

export function trianglePaint(view: DataView, offset: number, colors: SurfaceColors) {
  const axes = [0, 4, 8];
  const [ux, uy, uz] = axes.map(axis => view.getFloat32(offset + 12 + axis, true) - view.getFloat32(offset + axis, true));
  const [vx, vy, vz] = axes.map(axis => view.getFloat32(offset + 24 + axis, true) - view.getFloat32(offset + axis, true));
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const abs = [Math.abs(x), Math.abs(y), Math.abs(z)];
  const dominant = abs.indexOf(Math.max(...abs));
  const direction = dominant === 0 ? (x < 0 ? "left" : "right")
    : dominant === 1 ? (y < 0 ? "front" : "back") : (z < 0 ? "bottom" : "top");
  const channel = colors[direction];
  // Orca whole-facet state, numbered from the first configured filament.
  return channel === undefined ? "" : ` paint_color="${["4", "8", "0C", "1C"][channel]}"`;
}
