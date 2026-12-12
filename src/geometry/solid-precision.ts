import { toTrianglePositions, topology } from "./topology";

const weldGridMm = 0.00001;

// A tangent can leave two opposed facets over the same patch or vertices
// on opposite sides of a Float32 weld boundary. Keep every exterior facet
// and accept a retry only when the result closes without adding any faces.
export function stabilizeTreatedSurface(positions: Float32Array) {
  for (const spacing of [1, 2, 4, 8, 16]) {
    for (const shift of [0, 0.5]) {
      const step = spacing * weldGridMm;
      const vertices = Float32Array.from(positions, value => step * Math.round(value / step + shift) - step * shift);
      const keys = new Map<string, { index: number; sign: number }[]>();
      for (let index = 0; index < vertices.length; index += 9) {
        const corners = [0, 3, 6].map(offset => {
          const j = index + offset;
          return `${vertices[j]},${vertices[j + 1]},${vertices[j + 2]}`;
        });
        if (new Set(corners).size !== 3) continue;
        const forward = Number(corners[0] > corners[1]) + Number(corners[1] > corners[2]) + Number(corners[0] > corners[2]);
        const key = [...corners].sort().join(";");
        const entries = keys.get(key);
        const face = { index: index / 9, sign: forward % 2 };
        if (entries) entries.push(face);
        else keys.set(key, [face]);
      }
      const cancelled = new Set<number>();
      for (const entries of keys.values()) {
        if (entries.length === 2 && entries[0].sign !== entries[1].sign) {
          cancelled.add(entries[0].index);
          cancelled.add(entries[1].index);
        }
      }
      const source: number[] = [];
      const candidate = new Float32Array(vertices.length - cancelled.size * 9);
      for (let i = 0, offset = 0; i < vertices.length; i += 9) {
        if (cancelled.has(i / 9)) continue;
        source.push(i / 9);
        candidate.set(vertices.subarray(i, i + 9), offset);
        offset += 9;
      }
      const accepted: number[] = [];
      const data = topology(candidate, accepted);
      if (!data.faces.length || data.report.boundaryEdges || data.report.nonManifoldEdges || data.report.windingConflicts) continue;
      return { positions: toTrianglePositions(data.points, data.faces), retained: accepted.map(index => source[index]) };
    }
  }
}
