import type { LooseSpot, ResinSummary } from "../print/resin";

/** Where a layer is cured: row, first pixel, and the pixel after the last, repeated. Rows and pixels ascend. */
export type LayerRuns = Int32Array;
const curedAt = 128;

export class RunCollector {
  private data = new Int32Array(3 * 1024);
  private length = 0;
  constructor(private width: number) {}

  /** Adds pixels of one brightness, which may continue over several rows. */
  add(position: number, count: number, level: number) {
    if (level < curedAt) return;
    while (count > 0) {
      const row = Math.floor(position / this.width);
      const start = position - row * this.width;
      const end = Math.min(this.width, start + count);
      const { data, length } = this;
      if (length && data[length - 3] === row && data[length - 1] === start) data[length - 1] = end;
      else {
        if (length + 3 > data.length) {
          this.data = new Int32Array(data.length * 2);
          this.data.set(data);
        }
        this.data[length] = row;
        this.data[length + 1] = start;
        this.data[length + 2] = end;
        this.length += 3;
      }
      position += end - start;
      count -= end - start;
    }
  }
  finish(): LayerRuns { return this.data.slice(0, this.length); }
}

const listed = 100;
const smallestMm2 = 0.02;

/** Finds parts of a layer that begin in the resin with nothing cured underneath. Feed it the layers from the plate up. */
export class LooseSpotFinder {
  private below?: LayerRuns;
  private layer = 0;
  private total = 0;
  private first: LooseSpot[] = [];
  private pixelMm2: number;

  constructor(private resolution: readonly [number, number], bounds: readonly number[]) {
    this.pixelMm2 = bounds[0] * bounds[1] / (resolution[0] * resolution[1]);
  }

  add(runs: LayerRuns) {
    const index = this.layer++;
    // The first layer is held by the plate.
    if (!index) { this.below = runs; return; }
    const count = runs.length / 3;
    const parent = Int32Array.from({ length: count }, (_, run) => run);
    const root = (run: number) => {
      while (parent[run] !== run) run = parent[run] = parent[parent[run]];
      return run;
    };
    let previousRow = 0;
    for (let run = 0; run < count; run++) {
      const row = runs[run * 3], start = runs[run * 3 + 1], end = runs[run * 3 + 2];
      while (previousRow < run && (runs[previousRow * 3] < row - 1 ||
        (runs[previousRow * 3] === row - 1 && runs[previousRow * 3 + 2] < start))) previousRow++;
      // Pixels that meet at a corner count as joined.
      for (let other = previousRow; other < run && runs[other * 3] === row - 1 && runs[other * 3 + 1] <= end; other++) {
        parent[root(run)] = root(other);
      }
    }
    const below = this.below!;
    const held = new Uint8Array(count);
    let under = 0;
    for (let run = 0; run < count; run++) {
      const row = runs[run * 3], start = runs[run * 3 + 1], end = runs[run * 3 + 2];
      while (under < below.length && (below[under] < row || (below[under] === row && below[under + 2] <= start))) under += 3;
      if (under < below.length && below[under] === row && below[under + 1] < end) held[root(run)] = 1;
    }
    const sums = new Map<number, { pixels: number; x: number; y: number }>();
    for (let run = 0; run < count; run++) {
      const group = root(run);
      if (held[group]) continue;
      const pixels = runs[run * 3 + 2] - runs[run * 3 + 1];
      const sum = sums.get(group) ?? { pixels: 0, x: 0, y: 0 };
      sum.pixels += pixels;
      sum.x += pixels * (runs[run * 3 + 1] + runs[run * 3 + 2]) / 2;
      sum.y += pixels * (runs[run * 3] + 0.5);
      sums.set(group, sum);
    }
    const waiting = new Set<number>();
    for (const [group, sum] of sums) {
      const areaMm2 = sum.pixels * this.pixelMm2;
      // A point that is still tiny holds nothing up, so it is looked at again on the next layer, once it has grown.
      if (areaMm2 < smallestMm2) { waiting.add(group); continue; }
      this.total++;
      if (this.first.length < listed) this.first.push({ layer: index + 1, areaMm2,
        x: sum.x / sum.pixels / this.resolution[0], y: sum.y / sum.pixels / this.resolution[1] });
    }
    if (!waiting.size) this.below = runs;
    else {
      const kept: number[] = [];
      for (let run = 0; run < count; run++) {
        if (!waiting.has(root(run))) kept.push(runs[run * 3], runs[run * 3 + 1], runs[run * 3 + 2]);
      }
      this.below = Int32Array.from(kept);
    }
  }
  result(): ResinSummary["looseSpots"] { return { total: this.total, first: this.first }; }
}
