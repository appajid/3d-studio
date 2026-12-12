import { reliefSampleLimit, type ReliefImage } from "../create/image-relief";
import { attachRasterFrame, rasterInfo, type RasterFormat } from "../interchange/raster";
import { traceRaster } from "../interchange/raster-trace";

async function decodeRaster(bytes: Uint8Array, format: RasterFormat) {
  const info = rasterInfo(bytes, format);
  const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: format === "png" ? "image/png" : "image/jpeg" }));
  return { info, image };
}

export async function openRaster(bytes: Uint8Array, format: RasterFormat) {
  const { info, image } = await decodeRaster(bytes, format);
  try {
    const canvas = document.createElement("canvas");
    const frame = image.width === info.width && image.height === info.height ? info.frame : undefined;
    const factor = Math.min(1, (frame ? 1800 : 512) / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * factor));
    canvas.height = Math.max(1, Math.round(image.height * factor));
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return traceRaster(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height,
      frame && { ...frame, pixelsPerMm: frame.pixelsPerMm * factor });
  } finally {
    image.close();
  }
}

export async function openReliefRaster(bytes: Uint8Array, format: RasterFormat): Promise<ReliefImage> {
  const { image } = await decodeRaster(bytes, format);
  try {
    const factor = Math.min(1, reliefSampleLimit / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    const columns = canvas.width = Math.max(2, Math.round(image.width * factor));
    const rows = canvas.height = Math.max(2, Math.round(image.height * factor));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("The image preview is unavailable.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, columns, rows);
    return { imageWidth: image.width, imageHeight: image.height, columns, rows,
      pixels: context.getImageData(0, 0, columns, rows).data };
  } finally { image.close(); }
}

export function rasterProjection(stl: Uint8Array) {
  const triangleHeader = 84, normalBytes = 12, triangleBytes = 50;
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const triangleCount = view.getUint32(80, true);
  if (!triangleCount || triangleHeader + triangleCount * triangleBytes !== stl.length) {
    throw new Error("The model did not yield valid triangles for image export.");
  }
  const points = new Float32Array(triangleCount * 6);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let face = 0; face < triangleCount; face++) for (let corner = 0; corner < 3; corner++) {
    const offset = triangleHeader + normalBytes + face * triangleBytes + corner * 12;
    const x = view.getFloat32(offset, true), y = view.getFloat32(offset + 4, true);
    points[face * 6 + corner * 2] = x;
    points[face * 6 + corner * 2 + 1] = y;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { points, minX, maxX, minY, maxY };
}

export async function exportRaster(stl: Uint8Array, format: RasterFormat) {
  const { points, minX, maxX, minY, maxY } = rasterProjection(stl);
  const extent = Math.max(maxX - minX, maxY - minY);
  if (!Number.isFinite(extent) || extent <= 0) throw new Error("The design has no usable top-view footprint.");
  const pixelsPerMm = Math.min(16, 1584 / extent);
  const frame = { x: minX - 4 / pixelsPerMm, y: maxY + 4 / pixelsPerMm, pixelsPerMm };
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((maxX - minX) * pixelsPerMm) + 8;
  canvas.height = Math.ceil((maxY - minY) * pixelsPerMm) + 8;
  const context = canvas.getContext("2d")!;
  if (format === "jpg") {
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.fillStyle = "black";
  context.beginPath();
  for (let face = 0; face < points.length; face += 6) {
    const vertices = Array.from({ length: 3 }, (_, corner) => {
      const offset = face + corner * 2;
      return [(points[offset] - frame.x) * pixelsPerMm, (frame.y - points[offset + 1]) * pixelsPerMm] as const;
    });
    const [a, b, c] = vertices;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) continue;
    context.moveTo(...a);
    context.lineTo(...(area > 0 ? b : c));
    context.lineTo(...(area > 0 ? c : b));
    context.closePath();
  }
  context.fill();
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value =>
    value?.type === mime ? resolve(value) : reject(new Error("The image could not be encoded.")), mime, 0.95));
  return attachRasterFrame(new Uint8Array(await blob.arrayBuffer()), format, frame);
}
