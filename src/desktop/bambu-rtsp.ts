import { spawn, type ChildProcess } from "node:child_process";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { connect, type ConnectionOptions } from "node:tls";
import { Transform } from "node:stream";

export type RtspCamera = { ready: Promise<void>; close: () => void };
const frameLimit = 4 * 1024 * 1024;

async function decoder() {
  if (process.platform === "darwin") {
    for (const path of ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
      try { await access(path, constants.X_OK); return path; } catch { /* Try the next location. */ }
    }
  }
  return "ffmpeg";
}

// Newer cameras expect their actual authority in RTSP request lines. Leave
// authentication headers intact and forward interleaved RTCP as binary.
export function cameraRequestStream(relay: string, printer: string) {
  let pending = Buffer.alloc(0);
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length) {
        if (pending[0] === 0x24) {
          if (pending.length < 4) break;
          const size = 4 + pending.readUInt16BE(2);
          if (pending.length < size) break;
          this.push(pending.subarray(0, size));
          pending = pending.subarray(size);
          continue;
        }
        const end = pending.indexOf("\r\n\r\n");
        if (end < 0) break;
        if (end > 65536) return done(new Error("Unexpected camera request size."));
        const header = pending.subarray(0, end).toString("latin1");
        const length = Number(/^Content-Length:[ \t]*(\d+)\s*$/mi.exec(header)?.[1] ?? 0);
        if (length > 65536) return done(new Error("Unexpected camera request body."));
        const size = end + 4 + length;
        if (pending.length < size) break;
        const newline = header.indexOf("\r\n");
        const request = newline < 0 ? header : header.slice(0, newline);
        const rewritten = request.replace("rtsp://" + relay + "/", "rtsp://" + printer + "/");
        this.push(Buffer.from(rewritten + header.slice(request.length) + "\r\n\r\n", "latin1"));
        this.push(pending.subarray(end + 4, size));
        pending = pending.subarray(size);
      }
      done(pending.length > 131076 ? new Error("Unexpected camera request size.") : undefined);
    },
  });
}

// FFmpeg receives the access code through stdin, with no credential on its
// command line. Node terminates the upstream TLS connection using the printer pin.
export async function openRtspCamera(host: string, accessCode: string, tls: ConnectionOptions,
  onFrame: (frame: string | null) => void, cameraPort = 322, rewriteAuthority = false): Promise<RtspCamera> {
  if (!/^[a-z\d]{8}$/i.test(accessCode)) throw new Error("Invalid camera access code.");
  const executable = await decoder();
  let peer: Socket | undefined;
  let upstream: ReturnType<typeof connect> | undefined;
  let child: ChildProcess | undefined;
  let closed = false;
  let first = false;
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const ready = new Promise<void>((ok, failed) => { resolve = ok; reject = failed; });
  void ready.catch(() => undefined);
  const server = createServer(socket => {
    if (peer || closed) { socket.destroy(); return; }
    peer = socket;
    socket.pause();
    void server.close();
    const secure = connect({ ...tls, host, port: cameraPort }, () => {
      if (rewriteAuthority) {
        const requests = cameraRequestStream(`127.0.0.1:${socket.localPort}`, `${host}:${cameraPort}`);
        requests.on("error", () => close(new Error("The camera relay received an invalid RTSP request.")));
        socket.pipe(requests).pipe(secure);
      } else socket.pipe(secure);
      secure.pipe(socket);
      socket.resume();
    });
    upstream = secure;
    secure.on("error", () => close(new Error("The LAN camera could not establish a trusted LAN connection.")));
    secure.on("close", () => socket.destroy());
    socket.on("close", () => secure.destroy());
    socket.on("error", () => close(new Error("The LAN camera connection closed.")));
  });
  const timeout = setTimeout(() => close(new Error("No LAN camera frame arrived. Check LAN Only Liveview.")), 18_000);
  function close(error = new Error("Camera closed.")) {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    peer?.destroy();
    upstream?.destroy();
    if (server.listening) server.close();
    child?.kill();
    onFrame(null);
    if (!first) reject(error);
  }
  await new Promise<void>((ok, failed) => {
    server.once("error", failed);
    server.listen(0, "127.0.0.1", () => { server.removeListener("error", failed); ok(); });
  }).catch(error => { close(); throw error; });
  server.on("error", () => close(new Error("Unable to relay the LAN camera locally.")));

  const port = (server.address() as AddressInfo).port;
  child = spawn(executable, [
    "-hide_banner", "-v", "error", "-nostdin", "-f", "concat", "-safe", "0",
    "-protocol_whitelist", "pipe,tcp,rtp,rtsp", "-i", "pipe:0", "-an", "-vf", "fps=2,scale=960:-2",
    "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
  ], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true, shell: false });
  child.on("error", () => close(new Error("Install FFmpeg to use the LAN camera.")));
  child.on("exit", () => close(new Error("The LAN camera stream ended. Check LAN Only Liveview and FFmpeg.")));
  child.stdin?.on("error", () => close(new Error("FFmpeg could not open the LAN camera.")));
  child.stdin?.end(`ffconcat version 1.0\nfile 'rtsp://bblp:${accessCode}@127.0.0.1:${port}/streaming/live/1'\noption rtsp_transport tcp\n`);

  let pending = Buffer.alloc(0);
  child.stdout?.on("data", (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 4) {
      const start = pending.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) { pending = pending.subarray(-1); break; }
      if (start > 0) pending = pending.subarray(start);
      const end = pending.indexOf(Buffer.from([0xff, 0xd9]), 2);
      if (end < 0) break;
      if (end + 2 > frameLimit) { close(new Error("The LAN camera frame was too large.")); return; }
      const frame = pending.subarray(0, end + 2);
      pending = pending.subarray(end + 2);
      onFrame(`data:image/jpeg;base64,${frame.toString("base64")}`);
      if (!first) { first = true; clearTimeout(timeout); resolve(); }
    }
    if (pending.length > frameLimit) close(new Error("The LAN camera frame was too large."));
  });
  return { ready, close };
}
