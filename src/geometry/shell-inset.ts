import { Box3, Ray, Triangle, Vector3 } from "three";
import type loadManifold from "manifold-3d";
import type { Manifold } from "manifold-3d";
import type { Vec3 } from "../create/design";
import type { Topology } from "./topology";

type Kernel = Awaited<ReturnType<typeof loadManifold>>;
type Facet = { triangle: Triangle; box: Box3; center: Vector3 };
type FacetTree = { box: Box3 } & ({ facets: Facet[] } | { left: FacetTree; right: FacetTree });

const gridCellLimit = 1_500_000;

function buildTree(facets: Facet[]): FacetTree {
  const box = new Box3();
  facets.forEach(facet => box.union(facet.box));
  if (facets.length <= 8) return { box, facets };
  const size = box.getSize(new Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
  facets.sort((a, b) => a.center[axis] - b.center[axis]);
  const middle = Math.floor(facets.length / 2);
  return { box, left: buildTree(facets.slice(0, middle)), right: buildTree(facets.slice(middle)) };
}

function boxDistanceSquared(box: Box3, point: Vector3) {
  const dx = Math.max(box.min.x - point.x, point.x - box.max.x, 0);
  const dy = Math.max(box.min.y - point.y, point.y - box.max.y, 0);
  const dz = Math.max(box.min.z - point.z, point.z - box.max.z, 0);
  return dx * dx + dy * dy + dz * dz;
}

function nearestDistanceSquared(node: FacetTree, point: Vector3, nearest: number, closest: Vector3): number {
  if ("facets" in node) {
    for (const { triangle, box } of node.facets) {
      if (boxDistanceSquared(box, point) < nearest) {
        nearest = Math.min(nearest, triangle.closestPointToPoint(point, closest).distanceToSquared(point));
      }
    }
    return nearest;
  }
  const left = boxDistanceSquared(node.left.box, point);
  const right = boxDistanceSquared(node.right.box, point);
  if (left <= right) {
    if (left < nearest) nearest = nearestDistanceSquared(node.left, point, nearest, closest);
    if (right < nearest) nearest = nearestDistanceSquared(node.right, point, nearest, closest);
  } else {
    if (right < nearest) nearest = nearestDistanceSquared(node.right, point, nearest, closest);
    if (left < nearest) nearest = nearestDistanceSquared(node.left, point, nearest, closest);
  }
  return nearest;
}

type RaySearch = { ray: Ray; hit: Vector3; distanceSquared: number; facet?: Facet };

function inside(search: RaySearch, normal: Vector3) {
  return search.facet && search.facet.triangle.getNormal(normal).dot(search.ray.direction) > 0;
}

function findFirstFacet(node: FacetTree, search: RaySearch) {
  const { ray, hit } = search;
  if (!ray.intersectBox(node.box, hit)) return;
  if (!node.box.containsPoint(ray.origin) && hit.distanceToSquared(ray.origin) > search.distanceSquared) return;
  if ("facets" in node) {
    for (const facet of node.facets) {
      const { a, b, c } = facet.triangle;
      if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
      const distance = hit.distanceToSquared(ray.origin);
      if (distance >= search.distanceSquared) continue;
      search.distanceSquared = distance;
      search.facet = facet;
    }
    return;
  }
  findFirstFacet(node.left, search);
  findFirstFacet(node.right, search);
}

function samplingBounds(min: Vec3, max: Vec3, wallMm: number, edge: number) {
  // An inset point is at least wallMm from every exterior supporting plane.
  const padding = 2 * edge;
  const lower = min.map(value => value + wallMm - padding) as Vec3;
  const upper = max.map(value => value - wallMm + padding) as Vec3;
  const cells = lower.reduce((total, value, axis) => total * (Math.ceil((upper[axis] - value) / edge) + 2), 1);
  return { min: lower, max: upper, cells };
}

export function sampledShellInset(api: Kernel, data: Topology, original: Manifold, wallMm: number) {
  const idealEdge = Math.min(wallMm / 3, 0.8);
  const stock = original.boundingBox();
  if (stock.min.some((value, axis) => stock.max[axis] - value <= 2 * wallMm)) {
    throw new Error("The wall thickness leaves no usable cavity. Reduce it and try again.");
  }
  const grid = (edge: number) => samplingBounds(stock.min, stock.max, wallMm, edge);
  let edge = idealEdge;
  if (grid(edge).cells > gridCellLimit) {
    const limit = Math.min(1.5 * wallMm, 0.8);
    if (grid(limit).cells > gridCellLimit) {
      throw new Error("The requested dense shell exceeds the sampling budget. Increase the wall thickness or reduce the stock size.");
    }
    // Use the finest spacing that fits, limiting coarsening to the scale of the wall itself.
    let lower = edge, upper = limit;
    for (let step = 0; step < 16; step++) {
      const midpoint = (lower + upper) / 2;
      if (grid(midpoint).cells > gridCellLimit) lower = midpoint;
      else upper = midpoint;
    }
    edge = upper;
  }

  const tree = buildTree(data.faces.map(([a, b, c]) => {
    const triangle = new Triangle(new Vector3().fromArray(data.points, 3 * a),
      new Vector3().fromArray(data.points, 3 * b), new Vector3().fromArray(data.points, 3 * c));
    const box = new Box3().setFromPoints([triangle.a, triangle.b, triangle.c]);
    return { triangle, box, center: box.getCenter(new Vector3()) };
  }));
  const point = new Vector3();
  const sample = new Vector3();
  const direction = new Vector3(1, 0.037, 0.019).normalize();
  const normal = new Vector3();
  const search: RaySearch = { ray: new Ray(point, direction), hit: sample, distanceSquared: Infinity };
  const distanceLimit = (wallMm + 2 * edge) ** 2;
  const signedDistance = (coordinates: Vec3) => {
    point.fromArray(coordinates);
    const distance = Math.sqrt(nearestDistanceSquared(tree, point, distanceLimit, sample));
    search.distanceSquared = Infinity;
    search.facet = undefined;
    findFirstFacet(tree, search);
    // With outward winding the first crossing leaves the solid only from an interior starting point.
    return inside(search, normal) ? distance : -distance;
  };
  const { min, max } = grid(edge);
  if (edge === idealEdge) return api.Manifold.levelSet(signedDistance, { min, max }, edge,
    wallMm + edge * 0.08, Math.min(0.01, edge * 0.02));
  const simplificationMm = Math.min(0.012, wallMm * 0.025);
  const sampled = api.Manifold.levelSet(signedDistance, { min, max }, edge,
    wallMm + Math.max(edge * 0.08, 2 * simplificationMm), Math.min(0.005, edge * 0.015));
  try {
    // Keep thin-wall results within the export budget without touching the exterior stock.
    return sampled.simplify(simplificationMm);
  } finally { sampled.delete(); }
}
