import { BufferGeometry, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry,
  Float32BufferAttribute, IcosahedronGeometry, OctahedronGeometry, TetrahedronGeometry, TorusGeometry,
  TorusKnotGeometry, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { FontLoader, type FontData } from "three/addons/loaders/FontLoader.js";
import fontData from "three/examples/fonts/helvetiker_bold.typeface.json";
import type { CatalogShape } from "../create/catalog-shapes";
import type { PrimitiveParameters } from "../create/design";
import type { Point2 } from "../create/sketch";
import { profileGeometry } from "./extrusion";
import { revolveGeometry } from "./revolve";

const font = new FontLoader().parse(fontData as FontData);
const tau = 2 * Math.PI;
const samples = (n: number, from: number, through: number, point: (angle: number) => Point2) =>
  Array.from({ length: n + 1 }, (_, i) => point(from + (through - from) * i / n));
const polar = (angle: number, radius = 1): Point2 => [radius * Math.cos(angle), radius * Math.sin(angle)];
const polygon = (count: number, radius = 1) => Array.from({ length: count }, (_, i) => polar(i * tau / count, radius));
const shape = (outline: Point2[], cutouts: Point2[][] = []) => profileGeometry(outline, cutouts, 1, [0, 0]);
const sectionAlongY = (outline: Point2[]) => shape(outline).rotateX(Math.PI / 2);
const lathe = (profile: Point2[]) => revolveGeometry({ profile, sweep: 360 });
const rectangle = (x: number, y: number): [number, number][] => [[-x, -y], [x, -y], [x, y], [-x, y]];
const star = (count: number, inner: number) =>
  shape(Array.from({ length: count * 2 }, (_, i) => polar(Math.PI / 2 + i * Math.PI / count, i % 2 ? inner : 1)));

function solidBowl() {
  const outer = samples(20, 0, Math.PI / 2, a => [Math.sin(a), -Math.cos(a)]);
  const inner = samples(20, Math.PI / 2, 0, a => [0.82 * Math.sin(a), -0.78 * Math.cos(a)]);
  return lathe([...outer, ...inner]);
}

function steppedBox(withFloor: boolean) {
  if (!withFloor) return shape(rectangle(1, 1), [rectangle(0.77, 0.77)]);
  const rings = [rectangle(1, 1), rectangle(1, 1), rectangle(0.78, 0.78), rectangle(0.78, 0.78)];
  const levels = [0, 1, 1, 0.18];
  const points = rings.flatMap((ring, i) => ring.flatMap(([x, y]) => [x, y, levels[i]]));
  const triangles = [0, 2, 1, 0, 3, 2, 12, 13, 14, 12, 14, 15];
  for (let level = 0; level < 3; level++) {
    for (let i = 0; i < 4; i++) {
      const a = level * 4 + i, b = level * 4 + (i + 1) % 4;
      triangles.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3)).setIndex(triangles);
}

function spring() {
  const steps = 144, sides = 12;
  const points: number[] = [], faces: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = i / steps * 4 * tau;
    const axis = new Vector3(Math.cos(angle), Math.sin(angle), 0);
    const tangent = new Vector3(-Math.sin(angle), Math.cos(angle), 0.21).normalize();
    const vertical = axis.clone().cross(tangent).normalize();
    const center = axis.clone().setZ(0.21 * angle);
    for (let j = 0; j < sides; j++) {
      const turn = j / sides * tau;
      points.push(...center.clone().addScaledVector(axis, 0.17 * Math.cos(turn))
        .addScaledVector(vertical, 0.17 * Math.sin(turn)).toArray());
      if (i < steps) {
        const a = i * sides + j, b = i * sides + (j + 1) % sides;
        faces.push(a, a + sides, b + sides, a, b + sides, b);
      }
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const last = steps * sides;
    faces.push(0, j, j + 1, last, last + j + 1, last + j);
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3)).setIndex(faces);
}

const geometry: Record<Exclude<CatalogShape, "text">, () => BufferGeometry> = {
  pyramid: () => new CylinderGeometry(0, 1, 1, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4),
  roof: () => sectionAlongY([[-1, 0], [1, 0], [0, 1]]),
  roundRoof: () => sectionAlongY(samples(32, 0, Math.PI, a => polar(a))),
  halfSphere: () => lathe([[0, 0], ...samples(24, 0, Math.PI / 2, a => [Math.cos(a), Math.sin(a)])
    .map(([r, z]): Point2 => [r < 1e-10 ? 0 : r, z])]),
  paraboloid: () => lathe([[0, 0], ...samples(28, 0, 1, t => [1 - t, 1 - (1 - t) ** 2])]),
  torus: () => new TorusGeometry(1, 0.32, 20, 64),
  ring: () => shape(polygon(64), [polygon(64, 0.82)]),
  heart: () => shape(samples(79, 0, tau * 79 / 80, a => [
    Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16,
  ])),
  star: () => star(5, 0.48),
  icosahedron: () => new IcosahedronGeometry(1),
  dodecahedron: () => new DodecahedronGeometry(1),
  octahedron: () => new OctahedronGeometry(1),
  tetrahedron: () => new TetrahedronGeometry(1),
  diamond: () => lathe([[0, 0], [1, 0.43], [0.53, 0.8], [0, 0.8]]),
  boxShell: () => steppedBox(false),
  capsule: () => lathe([...samples(24, 0, Math.PI / 2, a => [Math.sin(a), -0.8 - Math.cos(a)]),
    ...samples(24, 0, Math.PI / 2, a => [a === Math.PI / 2 ? 0 : Math.cos(a), 0.8 + Math.sin(a)])]),
  egg: () => lathe(samples(36, 0, Math.PI, a => [
    Math.sin(a) * (1 + 0.23 * Math.cos(a)) < 1e-10 ? 0 : Math.sin(a) * (1 + 0.23 * Math.cos(a)), -Math.cos(a),
  ])),
  bowl: solidBowl,
  cup: () => lathe([[0, 0], [0.8, 0], [1, 1], [0.86, 1], [0.68, 0.15], [0, 0.15]]),
  openBox: () => steppedBox(true),
  spring,
  torusKnot: () => new TorusKnotGeometry(1, 0.22, 128, 16),
  sixPointStar: () => star(6, 0.58),
  burst: () => star(14, 0.72),
  hexagonalPrism: () => shape(polygon(6)),
  triangularPrism: () => shape(polygon(3)),
  truncatedCone: () => new CylinderGeometry(0.48, 1, 1, 64).rotateX(Math.PI / 2),
  roundedBox: () => new RoundedBoxGeometry(1, 1, 1, 4, 0.16),
  roundedCylinder: () => lathe([[0, 0], [0.8, 0], ...samples(8, -Math.PI / 2, 0, a => [0.8 + 0.2 * Math.cos(a), 0.2 + 0.2 * Math.sin(a)]).slice(1),
    ...samples(8, 0, Math.PI / 2, a => [0.8 + 0.2 * Math.cos(a), 0.8 + 0.2 * Math.sin(a)]), [0, 1]]),
  diamondPrism: () => shape([[0, -0.65], [1, 0], [0, 0.65], [-1, 0]]),
  gem: () => lathe([[0, 0], [0.65, 0], [1, 0.22], [1, 0.72], [0.68, 1], [0, 1]]),
  arrow: () => shape([[-1, -0.25], [0.16, -0.25], [0.16, -0.73], [1, 0], [0.16, 0.73], [0.16, 0.25], [-1, 0.25]]),
  plus: () => shape([[-0.28,-1],[0.28,-1],[0.28,-0.28],[1,-0.28],[1,0.28],[0.28,0.28],
    [0.28,1],[-0.28,1],[-0.28,0.28],[-1,0.28],[-1,-0.28],[-0.28,-0.28]]),
  moon: () => shape([...samples(36, Math.PI / 3, 5 * Math.PI / 3, a => polar(a)),
    ...samples(26, 5 * Math.PI / 3, 7 * Math.PI / 3, a => [0.35 * Math.cos(a) + 0.325, Math.sin(a)]).slice(1, -1)]),
  lightning: () => shape([[-0.21,-1],[0.1,-0.2],[-0.52,-0.2],[0.06,1],[0.48,1],[0.15,0.15],[0.57,0.15]]),
  drop: () => shape([...samples(40, 5 * Math.PI / 6, 13 * Math.PI / 6, a => polar(a)), [0, 1.65]]),
  speechBubble: () => shape([[-1,-0.42],[-0.83,-0.65],[-0.53,-0.65],[-0.56,-1],[-0.12,-0.65],[0.79,-0.65],
    [1,-0.43],[1,0.43],[0.79,0.65],[-0.79,0.65],[-1,0.43]]),
  roundedSlot: () => shape([...samples(24, -Math.PI / 2, Math.PI / 2, a => [0.62 + 0.38 * Math.cos(a), 0.38 * Math.sin(a)]),
    ...samples(24, Math.PI / 2, 3 * Math.PI / 2, a => [-0.62 + 0.38 * Math.cos(a), 0.38 * Math.sin(a)])]),
  trapezoid: () => shape([[-1,-0.5],[1,-0.5],[0.57,0.5],[-0.57,0.5]]),
  parallelogram: () => shape([[-1,-0.5],[0.59,-0.5],[1,0.5],[-0.59,0.5]]),
  semicircle: () => shape(samples(32, 0, Math.PI, a => polar(a))),
  quarterCircle: () => shape([[0,0], ...samples(20, 0, Math.PI / 2, a => polar(a))]),
  hexNut: () => shape(polygon(6), [polygon(48, 0.5).map(([x, y]) => new Vector2(x, y).rotateAround(new Vector2(), 0.031).toArray())]),
  washer: () => shape(polygon(64), [polygon(64, 0.52)]),
  stairs: () => sectionAlongY([[-1,0],[1,0],[1,1],[0.5,1],[0.5,0.75],[0,0.75],[0,0.5],[-0.5,0.5],[-0.5,0.25],[-1,0.25]]),
  arch: () => sectionAlongY([[-1,0],[-0.63,0], ...samples(28, Math.PI, 0, a => [0.63 * Math.cos(a), 0.55 + 0.63 * Math.sin(a)]),
    [0.63,0],[1,0], ...samples(28, 0, Math.PI, a => [Math.cos(a), 0.55 + Math.sin(a)])]),
  angleProfile: () => shape([[-1,-1],[1,-1],[1,-0.62],[-0.62,-0.62],[-0.62,1],[-1,1]]),
  channelProfile: () => shape([[-1,-1],[1,-1],[1,1],[0.64,1],[0.64,-0.64],[-0.64,-0.64],[-0.64,1],[-1,1]]),
  teeProfile: () => shape([[-1,0.62],[-0.21,0.62],[-0.21,-1],[0.21,-1],[0.21,0.62],[1,0.62],[1,1],[-1,1]]),
  iBeam: () => shape([[-1,-1],[1,-1],[1,-0.64],[0.21,-0.64],[0.21,0.64],[1,0.64],[1,1],[-1,1],
    [-1,0.64],[-0.21,0.64],[-0.21,-0.64],[-1,-0.64]]),
  zProfile: () => shape([[-1,1],[0.25,1],[0.25,-0.62],[1,-0.62],[1,-1],[-0.14,-1],[-0.14,0.62],[-1,0.62]]),
};

export function catalogShapeGeometry(kind: CatalogShape, { widthMm, depthMm, heightMm, text }: PrimitiveParameters) {
  const model = kind === "text"
    ? new ExtrudeGeometry(font.generateShapes(text ?? "TEXT", 10), { depth: 1, bevelEnabled: false, curveSegments: 9 })
    : geometry[kind]();
  model.computeBoundingBox();
  const center = model.boundingBox!.getCenter(new Vector3()), size = model.boundingBox!.getSize(new Vector3());
  model.translate(-center.x, -center.y, -center.z).scale(widthMm / size.x, depthMm / size.y, heightMm / size.z);
  if (!model.hasAttribute("normal")) model.computeVertexNormals();
  return model;
}
