import { BufferGeometry, Float32BufferAttribute } from "three";
import { loftBounds, loftRing, loftSamples, type Loft } from "../create/loft";

export function loftGeometry(loft: Loft) {
  const { sections, wall } = loft;
  const [x, y, z] = loftBounds(loft).center;
  const count = loftSamples;
  const positions = sections.flatMap(section => {
    const ring = loftRing(section);
    if (wall) ring.push(...loftRing(section, wall));
    return ring.flatMap(([u, v]) => [u - x, v - y, section.z - z]);
  });
  const indices: number[] = [];
  function connect(a: number, b: number, reverse = false) {
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      if (reverse) indices.push(a + i, b + j, a + j, a + i, b + i, b + j);
      else indices.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  const stride = wall ? 2 * count : count;
  for (let i = 1; i < sections.length; i++) {
    const low = (i - 1) * stride, high = i * stride;
    connect(low, high);
    if (wall) connect(low + count, high + count, true);
  }
  const last = (sections.length - 1) * stride;
  if (wall) {
    connect(0, count, true);
    connect(last, last + count);
  } else {
    for (const [start, section, top] of [[0, sections[0], false], [last, sections[sections.length - 1], true]] as const) {
      const center = positions.length / 3;
      positions.push(section.center[0] - x, section.center[1] - y, section.z - z);
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        if (top) indices.push(center, start + i, start + j);
        else indices.push(center, start + j, start + i);
      }
    }
  }
  const indexed = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeVertexNormals();
  return geometry;
}
