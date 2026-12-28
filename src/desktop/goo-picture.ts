import type { LayerRuns } from "./resin-layers";

const step = 8;
const side = 290;

/** Builds the small front view that the printer shows next to the file name. */
export class FrontView {
  private columns: number;
  private depth: Float32Array;
  private lines: number;
  constructor(private resolution: readonly [number, number], private mirror: readonly [boolean, boolean],
    private bounds: readonly number[], private layers: number) {
    this.columns = Math.ceil(resolution[0] / step);
    this.lines = Math.min(layers, 1024);
    this.depth = new Float32Array(this.columns * this.lines).fill(-1);
  }
  add(index: number, runs: LayerRuns) {
    const line = Math.floor(index * this.lines / this.layers);
    const [width, height] = this.resolution;
    for (let at = 0; at < runs.length; at += 3) {
      const back = this.mirror[1] ? runs[at] : height - 1 - runs[at];
      for (let column = Math.floor(runs[at + 1] / step); column * step < runs[at + 2]; column++) {
        const cell = line * this.columns + (this.mirror[0] ? Math.floor((width - 1) / step) - column : column);
        if (this.depth[cell] < 0 || back < this.depth[cell]) this.depth[cell] = back;
      }
    }
  }
  /** Colours are 16-bit, high byte first. The printer stretches the square picture to the given shape. */
  picture(size: number, stretch: number, heightMm: number) {
    const { columns, lines, depth } = this;
    let left = columns, right = -1, near = Infinity, far = 0;
    for (let cell = 0; cell < depth.length; cell++) {
      if (depth[cell] < 0) continue;
      const column = cell % columns;
      left = Math.min(left, column); right = Math.max(right, column);
      near = Math.min(near, depth[cell]); far = Math.max(far, depth[cell]);
    }
    const out = Buffer.alloc(size * size * 2);
    const paint = (at: number, red: number, green: number, blue: number) =>
      out.writeUInt16BE((red >> 3) << 11 | (green >> 2) << 5 | blue >> 3, at * 2);
    const columnMm = step * this.bounds[0] / this.resolution[0];
    const widthMm = Math.max(columnMm, (right - left + 1) * columnMm);
    const scale = Math.max(widthMm / stretch, heightMm) / (size * 0.84);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const across = left + ((x + 0.5 - size / 2) * scale * stretch + widthMm / 2) / columnMm;
        const up = ((size / 2 - y - 0.5) * scale + heightMm / 2) / heightMm * lines;
        const inside = right >= 0 && across >= left && across < right + 1 && up >= 0 && up < lines;
        const back = inside ? depth[Math.floor(up) * columns + Math.floor(across)] : -1;
        if (back < 0) paint(y * size + x, 24, 30, 38);
        else {
          const light = 1 - 0.55 * (back - near) / Math.max(1, far - near);
          paint(y * size + x, 255 * light, 164 * light, 72 * light);
        }
      }
    }
    return out;
  }
  pictures(heightMm: number) {
    return { small: this.picture(116, 1.6, heightMm), large: this.picture(side, 4 / 3, heightMm) };
  }
}
