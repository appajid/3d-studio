// Adapted from DabbleCAD v2.0.0 (Apache-2.0). See licenses/dabblecad-2.0.0.txt.
import * as THREE from 'three';
import opentype from 'opentype.js';
import robotoRegular from '@fontsource/roboto/files/roboto-latin-400-normal.woff';
import robotoBold from '@fontsource/roboto/files/roboto-latin-700-normal.woff';

const fonts = new Map();
const builtIn = { Sans: robotoRegular, 'Sans Bold': robotoBold };
function parseFont(bytes) {
  return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

function getFont(name, localBytes) {
  if (localBytes) {
    try { return parseFont(localBytes); }
    catch { throw new Error(`The installed “${name}” font could not be opened as an outline font.`); }
  }
  if (!fonts.has(name)) {
    const bytes = builtIn[name];
    fonts.set(name, parseFont(bytes));
  }
  return fonts.get(name);
}

// Simple left-to-right layout with pair kerning. Glyphs are laid out one by one
// (rather than through font.getPath) so fonts with unsupported substitution tables still work.
function layoutLine(font, line, size) {
  const scale = size / font.unitsPerEm;
  const glyphs = [];
  let x = 0, prev = null;
  for (const ch of line) {
    const glyph = font.charToGlyph(ch);
    if (prev) { try { x += font.getKerningValue(prev, glyph) * scale; } catch { /* no kerning data */ } }
    glyphs.push({ glyph, x });
    x += (glyph.advanceWidth || font.unitsPerEm * 0.5) * scale;
    prev = glyph;
  }
  return { glyphs, width: x };
}

/** Build THREE.Shape[] for a (possibly multi-line) string. size = em height in mm. */
export function textShapes(text, fontName, size = 10, align = 'left', localBytes) {
  const font = getFont(fontName, localBytes);
  const lines = String(text || ' ').split(/\r?\n/).map((l) => layoutLine(font, l, size));
  const lineHeight = size * 1.2;
  const maxW = Math.max(...lines.map((l) => l.width), 0);
  const shapePath = new THREE.ShapePath();
  lines.forEach((line, i) => {
    const ox = align === 'center' ? (maxW - line.width) / 2 : align === 'right' ? maxW - line.width : 0;
    for (const { glyph, x } of line.glyphs) {
      const path = glyph.getPath(ox + x, i * lineHeight, size);
      for (const c of path.commands) {
        if (c.type === 'M') shapePath.moveTo(c.x, -c.y);
        else if (c.type === 'L') shapePath.lineTo(c.x, -c.y);
        else if (c.type === 'Q') shapePath.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
        else if (c.type === 'C') shapePath.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
        else if (c.type === 'Z' && shapePath.currentPath) shapePath.currentPath.closePath();
      }
    }
  });
  // Some fonts keep stray anchor points as contours. They enclose nothing and break triangulation.
  shapePath.subPaths = shapePath.subPaths.filter((path) => Math.abs(THREE.ShapeUtils.area(path.getPoints())) > 1e-9);
  if (!shapePath.subPaths.length) return [];
  return shapePath.toShapes();
}
