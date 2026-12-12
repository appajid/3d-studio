import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { freehandOutline, maxFreehandPoints, minSketchSize, maxSketchCutouts, maxSketchSize, sketchIssue, type Point2, type Sketch } from "../create/sketch";

const mmPerPixel = 25.4 / 96;
const maxRegions = 64;
const numeric = "[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?";
const absoluteLength = new RegExp(`^(${numeric})(px|mm|cm|in|pt|pc|q)?$`, "i");
const units: Record<string, number> = { px: mmPerPixel, mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, q: 0.25 };
const shapeTags = new Set(["path", "rect", "circle", "ellipse", "polygon", "polyline", "line"]);
const allowedTags = new Set(["svg", "g", ...shapeTags]);

export type SvgProfiles = {
  dimensionsMm: Point2;
  regions: { sketch: Sketch; origin: Point2 }[];
  skipped: number;
};
export type SvgRegionLoops = { outline: Point2[]; holes: Point2[][] };

function svgLength(value: string | null): number | undefined {
  if (value === null) return undefined;
  const match = absoluteLength.exec(value.trim());
  const size = match && Number(match[1]) * units[match[2]?.toLowerCase() ?? "px"];
  if (!size || !Number.isFinite(size) || size < 0) throw new Error("Use positive absolute SVG width and height, such as 40 mm or 200 px.");
  return size;
}

export function svgProfileScale(width: string | null, height: string | null, viewBox: string | null, aspect: string | null): Point2 {
  const w = svgLength(width), h = svgLength(height);
  const preserve = aspect?.trim() || "xMidYMid meet";
  if (!/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?:\s+meet)?)$/.test(preserve)) {
    throw new Error("Use a standard SVG viewBox fit or preserveAspectRatio=none.");
  }
  if (viewBox === null) return [mmPerPixel, mmPerPixel];
  const extents = viewBox.trim().split(/[\s,]+/).map(Number);
  if (extents.length !== 4 || !extents.every(Number.isFinite) || extents[2] <= 0 || extents[3] <= 0) {
    throw new Error("The SVG viewBox must have positive width and height.");
  }
  // Artwork is centered on import, so viewBox alignment only contributes scale.
  const x = w === undefined ? (h === undefined ? mmPerPixel : h / extents[3]) : w / extents[2];
  const y = h === undefined ? x : h / extents[3];
  return preserve === "none" ? [x, y] : [Math.min(x, y), Math.min(x, y)];
}

function bounds(points: Point2[]) {
  const min: Point2 = [Infinity, Infinity], max: Point2 = [-Infinity, -Infinity];
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("The SVG contains invalid coordinates.");
    min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y);
    max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y);
  }
  return { min, max };
}

export function svgRegions(loops: SvgRegionLoops[], scale: Point2, skipped = 0, kind = "SVG"): SvgProfiles {
  if (!loops.length || loops.length > maxRegions) throw new Error(`Choose artwork with 1 to 64 filled regions.`);
  const mapped = loops.map(shape => {
    const convert = ([x, y]: Point2): Point2 => [x * scale[0], -y * scale[1]];
    return { outline: shape.outline.map(convert), holes: shape.holes.map(hole => hole.map(convert)) };
  });
  const layout = bounds(mapped.flatMap(region => region.outline));
  const dimensionsMm: Point2 = [layout.max[0] - layout.min[0], layout.max[1] - layout.min[1]];
  if (dimensionsMm.some(value => !Number.isFinite(value) || value > maxSketchSize)) {
    throw new Error(`${kind} artwork must fit within 1,000 × 1,000 mm.`);
  }
  const regions = mapped.map(({ outline, holes }, index) => {
    if (holes.length > maxSketchCutouts) throw new Error(`Use up to 12 cutouts per ${kind} region.`);
    const { min } = bounds(outline);
    const local = (loop: Point2[]) => {
      const normalized = loop.map(([x, y]): Point2 => [x - min[0], y - min[1]]);
      // Keep valid polygon vertices as supplied so a Studio SVG can round-trip precisely.
      const exact = normalized.filter((point, i) => {
        const prev = normalized[(i - 1 + normalized.length) % normalized.length];
        return Math.hypot(point[0] - prev[0], point[1] - prev[1]) >= minSketchSize - 1e-8;
      });
      if (exact.length >= 3 && exact.length <= maxFreehandPoints && !sketchIssue({
        outline: { kind: "svg", points: exact }, cutouts: [], depth: 5,
      })) return exact;
      return freehandOutline(normalized, 0.1).points;
    };
    try {
      const sketch: Sketch = { outline: { kind: "svg", points: local(outline) },
        cutouts: holes.map(hole => ({ kind: "polygon", points: local(hole) })), depth: 5 };
      const issue = sketchIssue(sketch);
      if (issue) throw new Error(issue);
      return { sketch, origin: [min[0] - layout.min[0], min[1] - layout.min[1]] as Point2 };
    } catch (error) {
      throw new Error(`${kind} region ${index + 1}. ${(error as Error).message}`);
    }
  });
  return { regions, dimensionsMm, skipped };
}

export function parseSvgProfiles(text: string): SvgProfiles {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text)) throw new Error("Choose an SVG without document types or external styles.");
  const document = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = document.documentElement;
  if (root.nodeName !== "svg" || document.getElementsByTagName("parsererror").length) throw new Error("The SVG file is not valid XML.");
  for (const node of root.querySelectorAll("metadata, title, desc, defs")) node.remove();
  const elements = [root, ...root.querySelectorAll("*")];
  if (elements.length > 512) throw new Error("This SVG has too many elements. Simplify the outlines first.");
  const scale = svgProfileScale(root.getAttribute("width"), root.getAttribute("height"),
    root.getAttribute("viewBox"), root.getAttribute("preserveAspectRatio"));
  for (const node of elements) {
    if (!allowedTags.has(node.nodeName) || (node !== root && node.nodeName === "svg")) {
      throw new Error(`SVG element <${node.nodeName}> is unsupported. Convert artwork to filled paths first.`);
    }
    const attrs = [...node.attributes];
    if (attrs.some(({ localName, value }) => /^(?:on|href$|clip-path$|mask$|filter$)/i.test(localName) ||
        /url\s*\(/i.test(value) || (localName === "style" && /(?:clip-path|mask|filter|transform)\s*:/i.test(value)))) {
      throw new Error("Use filled SVG paths without references, clipping, masks or filters.");
    }
    if (attrs.some(({ localName, value }) => ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height"].includes(localName) &&
        (node === root ? (localName !== "width" && localName !== "height" && value.trim() !== "0") : !absoluteLength.test(value.trim())))) {
      throw new Error("Use absolute dimensions for SVG shapes.");
    }
    if ((node.getAttribute("d")?.match(/[mlhvcsqtaz]/gi)?.length ?? 0) > 256 ||
        (node.getAttribute("d")?.length ?? 0) > 64000 || (node.getAttribute("points")?.length ?? 0) > 12000) {
      throw new Error("An SVG path is too detailed. Simplify it before importing.");
    }
    const element = node as SVGElement;
    if (element.style?.display === "none" || node.getAttribute("display") === "none" ||
        element.style?.opacity === "0" || node.getAttribute("opacity") === "0") node.remove();
  }
  const loader = new SVGLoader();
  loader.defaultDPI = 96;
  let skipped = 0;
  const loops: SvgRegionLoops[] = [];
  const toPoints = (vectors: { x: number; y: number }[]): Point2[] => vectors.map(({ x, y }) => [x, y]);
  const { paths } = loader.parse(new XMLSerializer().serializeToString(root));
  for (const path of paths) {
    const { style, node } = path.userData!;
    if (style.visibility === "hidden" || style.visibility === "collapse") continue;
    if (style.fill === "none" || Number(style.fillOpacity) === 0 || node.nodeName === "line") { skipped++; continue; }
    const shapes = SVGLoader.createShapes(path);
    if (!shapes.length) throw new Error("A filled SVG path has no usable contour.");
    for (const shape of shapes) {
      const { shape: outline, holes } = shape.extractPoints(24);
      loops.push({ outline: toPoints(outline), holes: holes.map(toPoints) });
      if (loops.length > maxRegions) throw new Error("Choose an SVG with up to 64 filled regions.");
    }
  }
  return svgRegions(loops, scale, skipped);
}
