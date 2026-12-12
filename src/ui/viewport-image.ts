import { applyShadedPreviewAppearance } from "./viewport-appearance";
import { setOrthographicFrustum, type ViewportCamera } from "./viewport-camera";
import { Box3, Color, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Scene, Vector3, WebGLRenderer, WebGLRenderTarget,
  type Light } from "three";
import type { RasterFormat } from "../interchange/raster";

export const previewImageSize = { width: 1600, height: 1200 };
const margin = 0.85;
const background = new Color("#f0f0f0");

export function framePreview(bounds: Box3, source: ViewportCamera) {
  const aspect = previewImageSize.width / previewImageSize.height;
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3()).length();
  if ("isOrthographicCamera" in source) {
    const radius = Math.max(size / 2, 0.01);
    const camera = new OrthographicCamera(-1, 1, 1, -1, radius / 2, radius * 4);
    camera.quaternion.copy(source.quaternion);
    camera.position.set(0, 0, radius * 2).applyQuaternion(camera.quaternion).add(center);
    setOrthographicFrustum(camera, radius * 2 / margin, aspect);
    camera.updateMatrixWorld();
    return camera;
  }
  const camera = new PerspectiveCamera(source.fov, aspect);
  camera.quaternion.copy(source.quaternion);
  const inverse = camera.quaternion.clone().invert();
  const h = Math.tan(camera.fov * Math.PI / 360) * margin;
  const w = h * camera.aspect;
  let distance = Math.max(size * 0.03, 0.01);
  let closest = -Infinity, furthest = Infinity;
  const point = new Vector3();
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
    for (const z of [bounds.min.z, bounds.max.z]) {
      point.set(x, y, z).sub(center).applyQuaternion(inverse);
      distance = Math.max(distance, Math.abs(point.x) / w + point.z, Math.abs(point.y) / h + point.z);
      closest = Math.max(closest, point.z);
      furthest = Math.min(furthest, point.z);
    }
  }
  distance = Math.max(distance, closest + Math.max(size * 0.02, 0.001));
  camera.position.set(0, 0, distance).applyQuaternion(camera.quaternion).add(center);
  camera.near = Math.max(0.0001, (distance - closest) * 0.5);
  camera.far = distance - furthest + Math.max(size * 0.1, 1);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

const srgb = (linear: number) => {
  const value = Math.min(linear, 1);
  return 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
};

export function previewPixels(input: Uint8Array, width: number, height: number, format: RasterFormat) {
  if (input.length !== width * height * 4) throw new Error("The graphics driver returned an incomplete preview.");
  const result = new Uint8ClampedArray(input.length);
  const jpg = format === "jpg";
  const backing = background.toArray();
  let painted = false;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = ((height - 1 - y) * width + x) * 4;
    const to = (y * width + x) * 4;
    const alpha = input[from + 3] / 255;
    painted ||= alpha > 0;
    for (let channel = 0; channel < 3; channel++) {
      // The render target stores premultiplied linear colour. ImageData uses straight sRGB.
      const linear = input[from + channel] / 255;
      result[to + channel] = srgb(jpg ? linear + (1 - alpha) * backing[channel] : alpha ? linear / alpha : 0);
    }
    result[to + 3] = jpg ? 255 : input[from + 3];
  }
  if (!painted) throw new Error("The 3D preview was empty. Check that the design is visible in the viewport.");
  return result;
}

export function createPreviewScene(objects: readonly Mesh[], lights: readonly Light[], ownedGeometry = false) {
  if (!objects.length) throw new Error("Show a solid in Design Studio before opening a 3D preview.");
  const scene = new Scene();
  for (const light of lights) scene.add(light.clone());
  const copies = objects.map(object => {
    const material = (object.material as MeshStandardMaterial).clone();
    material.emissive.setHex(0);
    material.emissiveIntensity = 0;
    material.clippingPlanes = null;
    applyShadedPreviewAppearance(material);
    const clone = new Mesh(ownedGeometry ? object.geometry.clone() : object.geometry, material);
    clone.position.copy(object.position);
    clone.quaternion.copy(object.quaternion);
    clone.scale.copy(object.scale);
    scene.add(clone);
    return clone;
  });
  return { scene, dispose() {
    for (const object of copies) {
      object.material.dispose();
      if (ownedGeometry) object.geometry.dispose();
    }
  } };
}

export async function renderPreviewImage(renderer: WebGLRenderer, sourceCamera: ViewportCamera,
  objects: readonly Mesh[], lights: readonly Light[], format: RasterFormat) {
  const { scene, dispose } = createPreviewScene(objects, lights);
  const { width, height } = previewImageSize;
  const target = new WebGLRenderTarget(width, height, { samples: Math.min(4, renderer.capabilities.maxSamples) });
  const previousTarget = renderer.getRenderTarget();
  const previousClear = renderer.getClearColor(new Color());
  const previousAlpha = renderer.getClearAlpha();
  const input = new Uint8Array(width * height * 4);
  try {
    const bounds = new Box3().setFromObject(scene);
    const camera = framePreview(bounds, sourceCamera);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, input);
  } finally {
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousClear, previousAlpha);
    target.dispose();
    dispose();
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The image encoder is unavailable.");
  context.putImageData(new ImageData(previewPixels(input, width, height, format), width, height), 0, 0);
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value =>
    value?.type === mime ? resolve(value) : reject(new Error("The 3D preview image could not be encoded.")), mime, 0.95));
  return new Uint8Array(await blob.arrayBuffer());
}
