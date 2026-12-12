const step = 0.5;
function visitFaces(bytes: Uint8Array, visit: (points: number[]) => void) {
  const mesh = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const points = Array<number>(9);
  for (let offset = 96; offset + 36 <= bytes.byteLength; offset += 50) {
    for (let i = 0; i < 9; i++) points[i] = mesh.getFloat32(offset + i * 4, true);
    visit(points);
  }
}

export function meshHeight(bytes: Uint8Array) {
  let min = Infinity, max = -Infinity;
  visitFaces(bytes, ([, , a, , , b, , , c]) => {
    min = Math.min(min, a, b, c);
    max = Math.max(max, a, b, c);
  });
  return max - min;
}

// Values are written to the Orca 3MF layer profile as alternating Z and thickness.
// Flat faces and vertical walls do not benefit from refining their layer staircase.
export function slopeLayerProfile(bytes: Uint8Array, base: number, first: number) {
  const height = meshHeight(bytes);
  if (!Number.isFinite(first) || first < 0.08 || first > 0.32 || !Number.isFinite(height) || height < first + 1 || height > 500) {
    throw new Error("Adaptive layers need a grounded model at least 1 mm taller than the first layer.");
  }
  const changes = new Int32Array(Math.ceil(height / step) + 2);
  visitFaces(bytes, ([ax, ay, az, bx, by, bz, cx, cy, cz]) => {
    const u = [bx - ax, by - ay, bz - az], v = [cx - ax, cy - ay, cz - az];
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
    const incline = z * z / (x * x + y * y + z * z);
    if (incline > 0.04 && incline < 0.96) {
      changes[Math.max(0, Math.floor(Math.min(az, bz, cz) / step))]++;
      changes[Math.min(changes.length - 1, Math.ceil(Math.max(az, bz, cz) / step))]--;
    }
  });
  const refined = Math.max(0.08, Math.round(base * 65) / 100);
  const profile = [0, first, first, first];
  let sloping = 0, last = first;
  for (let i = 0; i * step < height; i++) {
    sloping += changes[i];
    const z = Math.max(first + 0.01, i * step);
    const desired = sloping > 0 ? refined : base;
    if (z >= height || desired === last) continue;
    if (z > profile[profile.length - 2] + 0.24) profile.push(z - 0.24, last);
    profile.push(z, desired);
    last = desired;
  }
  profile.push(height, last);
  return profile.map(value => value.toFixed(5)).join(";");
}
