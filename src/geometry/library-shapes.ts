import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Vector3 } from "three";
import type { CatalogShape } from "../create/catalog-shapes";
import type { Primitive, PrimitiveParameters } from "../create/design";

const mesh = (points: number[], faces: number[]) => {
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3)).setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
};

export function libraryShape(kind: Exclude<Primitive, "box" | "sphere" | "cylinder" | CatalogShape>, parameters: PrimitiveParameters) {
  const { widthMm: w, depthMm: d, heightMm: h } = parameters;
  if (kind === "wedge") return mesh([
    -w / 2, -d / 2, -h / 2, w / 2, -d / 2, -h / 2, w / 2, -d / 2, h / 2,
    -w / 2, d / 2, -h / 2, w / 2, d / 2, -h / 2, w / 2, d / 2, h / 2,
  ], [0,1,2, 3,5,4, 0,3,4, 0,4,1, 1,4,5, 1,5,2, 2,5,3, 2,3,0]);

  if (kind === "tube") {
    const count = 64;
    const bore = (parameters.borePercent ?? 60) / 100;
    const points: number[] = [], faces: number[] = [];
    for (let i = 0; i < count; i++) {
      const angle = i * 2 * Math.PI / count;
      const x = Math.cos(angle) * w / 2, y = Math.sin(angle) * d / 2;
      points.push(x, y, -h / 2, x, y, h / 2, x * bore, y * bore, -h / 2, x * bore, y * bore, h / 2);
      const a = i * 4, b = ((i + 1) % count) * 4;
      faces.push(a,b,b+1, a,b+1,a+1, a+2,b+3,b+2, a+2,a+3,b+3,
        a,a+2,b+2, a,b+2,b, a+1,b+1,b+3, a+1,b+3,a+3);
    }
    return mesh(points, faces);
  }

  const radius = kind === "cone" ? (parameters.topPercent ?? 0) / 200 : 0.5;
  const sides = kind === "prism" ? parameters.sides ?? 6 : 64;
  const geometry = new CylinderGeometry(radius, 0.5, 1, sides).rotateX(Math.PI / 2);
  geometry.computeBoundingBox();
  const extent = geometry.boundingBox!.getSize(new Vector3());
  const center = geometry.boundingBox!.getCenter(new Vector3());
  return geometry.translate(-center.x, -center.y, -center.z).scale(w / extent.x, d / extent.y, h / extent.z);
}
