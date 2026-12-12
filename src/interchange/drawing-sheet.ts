import type { ObjectNode } from "../create/design";
import type { MeshData } from "../geometry/mesh";
import { drawingGeometry, projectDrawing, type DrawingPoint } from "./drawing-projection";

export const drawingPaper = { a4: [297, 210], a3: [420, 297] } as const;
export const drawingScales = [1, 2, 5, 10, 20, 50, 100, 200, 500] as const;
export type DrawingSheetOptions = {
  paper: keyof typeof drawingPaper;
  denominator: typeof drawingScales[number] | 0;
  title: string;
};
export const maxDrawingPdfBytes = 24 * 1024 * 1024;

const pointsPerMm = 72 / 25.4;
const number = (value: number) => String(Number(value.toFixed(5)));
const dimension = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 3, useGrouping: false });
const plainText = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\x20-\x7e]/g, " ");
const escapeText = (value: string) => plainText(value).replace(/[()\\]/g, "\\$&");
const encoder = new TextEncoder();

function pdfPage(width: number, height: number, drawing: string) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(width * pointsPerMm)} ${number(height * pointsPerMm)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    `<< /Length ${drawing.length} >>\nstream\n${drawing}endstream`,
  ];
  let file = "%PDF-1.7\n";
  const offsets = ["0000000000 65535 f \n"];
  for (const [index, object] of objects.entries()) {
    offsets.push(String(file.length).padStart(10, "0") + " 00000 n \n");
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = file.length;
  file += `xref\n0 ${offsets.length}\n${offsets.join("")}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = encoder.encode(file);
  if (bytes.length > maxDrawingPdfBytes) throw new Error("The drawing exceeds the PDF size limit.");
  return bytes;
}

export function exportDrawingSheet(options: DrawingSheetOptions, objects: ObjectNode[], meshes: Record<string, MeshData>) {
  const [width, height] = drawingPaper[options.paper];
  const geometry = drawingGeometry(objects, meshes);
  const [x, y, z] = geometry.size;
  const maxScale = Math.min((width - 81) / (x + y), (height - 99) / (y + z));
  const denominator = options.denominator || drawingScales.find(value => 1 / value <= maxScale);
  if (!denominator || 1 / denominator > maxScale) throw new Error("The drawing does not fit at this scale. Choose a smaller scale or larger paper.");
  const scale = 1 / denominator;
  const sheetX = 27 + (width - 81 - (x + y) * scale) / 2;
  const sheetY = 47 + (height - 99 - (y + z) * scale) / 2;
  const topY = sheetY + z * scale + 22;
  const sideX = sheetX + x * scale + 33;
  const commands: string[] = [`q\n${number(pointsPerMm)} 0 0 ${number(pointsPerMm)} 0 0 cm`, "1 J 1 j", "0.12 G 0.12 g"];
  const point = (x: number, y: number) => `${number(x)} ${number(y)}`;
  const line = (x: number, y: number, a: number, b: number) => commands.push(`${point(x, y)} m ${point(a, b)} l S`);
  function text(x: number, y: number, content: string, size = 3.2, bold = false, rotate = false) {
    commands.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${rotate ? "0 1 -1 0" : "1 0 0 1"} ${point(x, y)} Tm (${escapeText(content)}) Tj ET`);
  }
  function arrow(x: number, y: number, axis: "x" | "y", sign: number, size: number) {
    const u = axis === "x" ? x + sign * size : x;
    const v = axis === "y" ? y + sign * size : y;
    const a = axis === "y" ? 0.65 : 0, b = axis === "x" ? 0.65 : 0;
    commands.push(`${point(x, y)} m ${point(u + a, v + b)} l ${point(u - a, v - b)} l h f`);
  }
  function horizontal(x: number, y: number, length: number, label: string) {
    const t = y - 7, end = x + length;
    line(x, y - 1, x, t - 2);
    line(end, y - 1, end, t - 2);
    line(x, t, end, t);
    if (length > 5) {
      arrow(x, t, "x", 1, 2.2);
      arrow(end, t, "x", -1, 2.2);
    }
    text(length >= 20 ? x + length / 2 - label.length * 0.68 : end + 4, t + 1.6, label);
  }
  function vertical(x: number, y: number, length: number, label: string, side: number) {
    const t = x + side * 7, end = y + length;
    line(x + side, y, t + side * 2, y);
    line(x + side, end, t + side * 2, end);
    line(t, y, t, end);
    if (length > 5) {
      arrow(t, y, "y", 1, 2.2);
      arrow(t, end, "y", -1, 2.2);
    }
    text(t - 1.6, length >= 20 ? y + length / 2 - label.length * 0.66 : end + 3, label, 3.0, false, true);
  }
  function view(name: "top" | "front" | "right", origin: DrawingPoint, drawingHeight: number) {
    const [x, y] = origin;
    text(x, y + drawingHeight + 5, name.toUpperCase(), 3.2, true);
    commands.push("0.28 w");
    for (const [a, b] of projectDrawing(geometry, name)) {
      line(x + a[0] * scale, y + a[1] * scale, x + b[0] * scale, y + b[1] * scale);
    }
  }
  const titleLimit = Math.floor((width - 85) / 5.5);
  const cleanTitle = plainText(options.title).trim();
  const title = cleanTitle.length > titleLimit ? cleanTitle.slice(0, titleLimit - 3).trimEnd() + "..." : cleanTitle;
  commands.push("0.20 w");
  line(12, height - 30, width - 12, height - 30);
  text(12, height - 20, title || "Design Studio drawing", 5.5, true);
  text(width - 64, height - 19, "3D STUDIO", 4.0, true);
  text(width - 64, height - 24, "ORTHOGRAPHIC DRAWING", 2.8);
  view("top", [sheetX, topY], y * scale);
  view("front", [sheetX, sheetY], z * scale);
  view("right", [sideX, sheetY], z * scale);
  commands.push("0.16 w");
  horizontal(sheetX, topY, x * scale, `X ${dimension(x)}`);
  vertical(sheetX, topY, y * scale, `Y ${dimension(y)}`, -1);
  vertical(sideX + y * scale, sheetY, z * scale, `Z ${dimension(z)}`, 1);
  line(12, 29, width - 12, 29);
  text(12, 20, "Third-angle projection", 3.2, true);
  text(12, 14, "Overall dimensions in millimetres", 2.9);
  text(width / 2 - 23, 20, `MODEL SCALE 1:${denominator}`, 3.2, true);
  text(width / 2 - 23, 14, `${options.paper.toUpperCase()} LANDSCAPE  |  SHEET 1 OF 1`, 2.9);
  const bar = width - 63;
  line(bar, 18, bar + 25, 18);
  line(bar, 16.5, bar, 19.5);
  line(bar + 25, 16.5, bar + 25, 19.5);
  text(bar, 22, "25 mm page check", 2.9);
  text(bar, 12, "Actual size (100%)", 2.9);
  commands.push("Q");
  return pdfPage(width, height, commands.join("\n") + "\n");
}
