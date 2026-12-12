import type { GltfFormat } from "./gltf";
import type { RasterFormat } from "./raster";

export type MeshFormat = "stl" | "3mf" | "obj" | GltfFormat | "ply" | "step";
export type ReliefFormat = "relief-png" | "relief-jpg";
export const isReliefFormat = (format: ExchangeFormat): format is ReliefFormat => format === "relief-png" || format === "relief-jpg";
export type ExchangeFormat = ReliefFormat | "dabble" | MeshFormat | "svg" | RasterFormat | "part-bundle" | "pdf" | "preview-png" | "preview-jpg" | "webm";

export type ExportFileFormat = Exclude<ExchangeFormat, ReliefFormat | "dabble" | "part-bundle" | "preview-png" | "preview-jpg">;

export const meshFormats: readonly MeshFormat[] = ["stl", "3mf", "obj", "glb", "gltf", "ply", "step"];
export const designExchangeFormats: readonly ExchangeFormat[] = ["part-bundle", ...meshFormats, "svg", "png", "jpg"];
export const designImportFormats: readonly ExchangeFormat[] = ["dabble", "relief-png", "relief-jpg", ...designExchangeFormats];
export const designExportFormats: readonly ExchangeFormat[] = ["preview-png", "preview-jpg", "webm", "pdf", ...designExchangeFormats];
export const exchangeLabels: Record<ExchangeFormat, string> = {
  "relief-png": "PNG Height Relief", "relief-jpg": "JPG Height Relief",
  dabble: "DabbleCAD Project (.dabble)", "preview-png": "3D Preview PNG", "preview-jpg": "3D Preview JPG", webm: "Turntable Video WebM", pdf: "Drawing Sheet PDF", "part-bundle": "Part Bundle", stl: "STL", "3mf": "3MF", obj: "OBJ", glb: "GLB", gltf: "glTF", ply: "PLY", step: "STEP", svg: "SVG", png: "PNG", jpg: "JPG",
};
