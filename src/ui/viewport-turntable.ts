import { perspectiveFov, type ViewportCamera } from "./viewport-camera";
import { Box3, Color, PerspectiveCamera, Vector3, WebGLRenderer, type Light, type Mesh } from "three";
import { maxTurntableBytes, muxTurntable, turntableFps, turntableFrame, turntableSize,
  type TurntablePacket } from "../interchange/turntable-video";
import { createPreviewScene } from "./viewport-image";

export function createTurntable(objects: Mesh[], lights: Light[], source: ViewportCamera) {
  const { scene, dispose } = createPreviewScene(objects, lights, true);
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch (error) { dispose(); throw error; }
  const { width, height } = turntableSize;
  renderer.setSize(width, height, false);
  renderer.setClearColor(new Color("#f0f0f0"));
  const bounds = new Box3().setFromObject(scene);
  const center = bounds.getCenter(new Vector3());
  const radius = Math.max(0.01, bounds.getSize(new Vector3()).length() / 2);
  const distance = radius / (Math.sin(perspectiveFov * Math.PI / 360) * 0.85);
  const camera = new PerspectiveCamera(perspectiveFov, width / height, (distance - radius) / 2, distance + radius * 2);
  camera.up.set(0, 0, 1);
  const direction = new Vector3(0, 0, 1).applyQuaternion(source.quaternion);
  const start = Math.hypot(direction.x, direction.y) > 0.01 ? Math.atan2(direction.y, direction.x) : -Math.PI / 4;

  function render(angle: number) {
    const azimuth = start + (angle % 360) * Math.PI / 180;
    camera.position.set(Math.cos(azimuth), Math.sin(azimuth), Math.tan(Math.PI / 6)).normalize()
      .multiplyScalar(distance).add(center);
    camera.lookAt(center);
    renderer.render(scene, camera);
  }

  async function encode(duration: number, progress: (fraction: number) => void) {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
      throw new Error("Video encoding is unavailable in this build.");
    }
    const config: VideoEncoderConfig = { codec: "vp8", width, height, bitrate: 4_000_000, framerate: turntableFps, hardwareAcceleration: "prefer-software" };
    if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error("The VP8 encoder is unavailable.");
    const packets: TurntablePacket[] = [];
    let failure: Error | undefined, bytes = 0;
    const encoder = new VideoEncoder({
      output(chunk) {
        bytes += chunk.byteLength;
        if (bytes > maxTurntableBytes) { failure = new Error("The turntable video exceeds the export size limit."); return; }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        packets.push({ data, timeMs: chunk.timestamp / 1000, key: chunk.type === "key" });
      },
      error(error) { failure = error; },
    });
    try {
      encoder.configure(config);
      const count = duration * turntableFps;
      for (let i = 0; i < count; i++) {
        if (failure) throw failure;
        const { angle, timeMs } = turntableFrame(i, duration);
        render(angle);
        const frame = new VideoFrame(renderer.domElement, { timestamp: timeMs * 1000, duration: 1_000_000 / turntableFps });
        try { encoder.encode(frame, { keyFrame: i % turntableFps === 0 }); }
        finally { frame.close(); }
        if ((i + 1) % 8 === 0 || i + 1 === count) {
          await encoder.flush();
          progress((i + 1) / count);
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
      }
      if (failure) throw failure;
      return muxTurntable(packets, duration);
    } finally {
      if (encoder.state !== "closed") encoder.close();
    }
  }

  return { canvas: renderer.domElement, render, encode, dispose() {
    dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  } };
}

export type Turntable = ReturnType<typeof createTurntable>;
