import type { MeshStandardMaterial } from "three";

export type ViewAppearance = "shaded" | "wireframe" | "xray";
const xrayOpacity = 0.32;

function applyMaterial(material: MeshStandardMaterial, opacity: number, wireframe: boolean) {
  const transparent = opacity < 1;
  material.opacity = opacity;
  if (material.transparent !== transparent || material.wireframe !== wireframe) {
    material.transparent = transparent;
    material.wireframe = wireframe;
    material.needsUpdate = true;
  }
  material.depthWrite = !transparent;
}

export function applyViewportAppearance(material: MeshStandardMaterial, appearance: ViewAppearance,
  objectOpacity: number, wireframePreview = false) {
  material.userData.designOpacity = objectOpacity;
  const opacity = appearance === "xray" ? Math.min(objectOpacity, xrayOpacity) : objectOpacity;
  applyMaterial(material, opacity, appearance === "wireframe" || wireframePreview);
}

export function applyShadedPreviewAppearance(material: MeshStandardMaterial) {
  const designOpacity = material.userData.designOpacity;
  applyMaterial(material, typeof designOpacity === "number" ? designOpacity : material.opacity, false);
}
