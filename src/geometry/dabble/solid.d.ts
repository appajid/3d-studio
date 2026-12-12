import type { DabblePoint } from "../../create/dabble-sketch";
import type loadManifold from "manifold-3d";
export function installKernel(kernel: Awaited<ReturnType<typeof loadManifold>>): void;
export function regionPolys(adds: DabblePoint[][], cuts: DabblePoint[][]): { outer: DabblePoint[]; holes: DabblePoint[][] }[] | null;
