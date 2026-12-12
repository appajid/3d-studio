import type { BufferGeometry } from "three";
export const KINDS: Record<string, { build: (params: Record<string, unknown>, size?: number[]) => BufferGeometry }>;
export function revolve(profile: number[][], sides: number, loop?: boolean): BufferGeometry;
