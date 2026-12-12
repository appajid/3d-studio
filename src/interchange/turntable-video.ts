export const turntableFps = 25;
export const turntableSize = { width: 1280, height: 960 };
export const turntableDurations = [4, 6, 8] as const;
export const maxTurntableBytes = 24 * 1024 * 1024;

export function turntableFrame(index: number, duration: number) {
  return { angle: index * 360 / (turntableFps * duration), timeMs: index * (1000 / turntableFps) };
}

export type TurntablePacket = { data: Uint8Array; timeMs: number; key: boolean };

function join(parts: readonly Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((size, bytes) => size + bytes.length, 0));
  let offset = 0;
  for (const bytes of parts) { result.set(bytes, offset); offset += bytes.length; }
  return result;
}

function integer(value: number, minimum = 1) {
  const bytes = [];
  do { bytes.unshift(value % 256); value = Math.floor(value / 256); } while (value || bytes.length < minimum);
  return Uint8Array.from(bytes);
}

function element(id: number, ...parts: Uint8Array[]) {
  const size = parts.reduce((total, part) => total + part.length, 0);
  let octets = 1;
  while (size >= 2 ** (7 * octets) - 1) octets++;
  return join([integer(id), integer(size + 2 ** (7 * octets), octets), ...parts]);
}

const number = (id: number, value: number) => element(id, integer(value));
const string = (id: number, value: string) => element(id, new TextEncoder().encode(value));
const header = element(0x1a45dfa3, number(0x4286, 1), number(0x42f7, 1),
  number(0x42f2, 4), number(0x42f3, 8), string(0x4282, "webm"), number(0x4287, 2), number(0x4285, 2));

export function isTurntableWebM(bytes: Uint8Array) {
  return bytes.length > header.length + 20 && bytes.length <= maxTurntableBytes &&
    header.every((byte, i) => bytes[i] === byte) &&
    bytes[header.length] === 0x18 && bytes[header.length + 1] === 0x53 &&
    bytes[header.length + 2] === 0x80 && bytes[header.length + 3] === 0x67;
}

export function muxTurntable(packets: TurntablePacket[], duration: number) {
  const count = turntableFps * duration;
  if (packets.length !== count || !packets[0]?.key ||
      packets.some((packet, i) => !packet.data.length || packet.timeMs !== turntableFrame(i, duration).timeMs)) {
    throw new Error("Video encoding did not return one complete turntable rotation.");
  }
  if (packets.reduce((sum, packet) => sum + packet.data.length, 0) + 64 * count > maxTurntableBytes) {
    throw new Error("The turntable video exceeds the export size limit.");
  }

  const float = new Uint8Array(8);
  new DataView(float.buffer).setFloat64(0, duration * 1000);
  const info = element(0x1549a966, number(0x2ad7b1, 1_000_000), element(0x4489, float),
    string(0x4d80, "3D Studio"), string(0x5741, "3D Studio"));
  const tracks = element(0x1654ae6b, element(0xae, number(0xd7, 1), number(0x73c5, 1),
    number(0x83, 1), string(0x86, "V_VP8"), number(0x23e383, 1_000_000_000 / turntableFps),
    element(0xe0, number(0xb0, turntableSize.width), number(0xba, turntableSize.height))));
  const clusters: { time: number; bytes: Uint8Array }[] = [];
  let blocks: Uint8Array[] = [], clusterTime = 0;
  for (const packet of packets) {
    if (packet.key && blocks.length) {
      clusters.push({ time: clusterTime, bytes: element(0x1f43b675, number(0xe7, clusterTime), ...blocks) });
      blocks = [];
      clusterTime = packet.timeMs;
    }
    const offset = packet.timeMs - clusterTime;
    const blockHeader = Uint8Array.of(0x81, offset >> 8, offset & 255, packet.key ? 0x80 : 0);
    blocks.push(element(0xa3, blockHeader, packet.data));
  }
  clusters.push({ time: clusterTime, bytes: element(0x1f43b675, number(0xe7, clusterTime), ...blocks) });

  const seek = (id: number, offset: number) => element(0x4dbb, element(0x53ab, integer(id)),
    element(0x53ac, integer(offset, 4)));
  const seekHead = (infoAt: number, tracksAt: number, cuesAt: number) =>
    element(0x114d9b74, seek(0x1549a966, infoAt), seek(0x1654ae6b, tracksAt), seek(0x1c53bb6b, cuesAt));
  const infoAt = seekHead(0, 0, 0).length;
  const tracksAt = infoAt + info.length;
  let offset = tracksAt + tracks.length;
  const cuePoints = clusters.map(cluster => {
    const cue = element(0xbb, number(0xb3, cluster.time), element(0xb7, number(0xf7, 1), number(0xf1, offset)));
    offset += cluster.bytes.length;
    return cue;
  });
  return join([header, element(0x18538067, seekHead(infoAt, tracksAt, offset), info, tracks,
    ...clusters.map(cluster => cluster.bytes), element(0x1c53bb6b, ...cuePoints))]);
}
