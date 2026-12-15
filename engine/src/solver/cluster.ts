import type { CityPack } from '../pack/types';

const ITERATIONS = 25;
const METERS_PER_DEGREE = 111_195;

interface Point {
  x: number;
  y: number;
}

/**
 * Split places into `k` areas with score-weighted k-means, so each day stays in one part of
 * the city (PRD §4.3 step 1). Deterministic: seeds from the best place, then the place that is
 * most valuable × furthest from the seeds so far (a greedy k-means++). Returns `k` lists of
 * place indices; some may be empty when there are fewer places than `k`.
 */
export function clusterPlaces(
  pack: CityPack,
  places: readonly number[],
  weights: readonly number[],
  k: number,
): number[][] {
  if (k < 1) throw new RangeError('k must be at least 1');
  if (weights.length !== places.length) throw new RangeError('one weight per place');
  if (k === 1 || places.length === 0) {
    return [[...places], ...Array.from({ length: k - 1 }, () => [])];
  }

  const points = project(pack, places);
  const centers = seed(points, weights, Math.min(k, places.length));
  let assignment = assign(points, centers);
  for (let iter = 0; iter < ITERATIONS; iter++) {
    centers.forEach((_, c) => {
      let sx = 0;
      let sy = 0;
      let sw = 0;
      points.forEach((p, i) => {
        if (assignment[i] !== c) return;
        const w = weights[i] ?? 0;
        sx += p.x * w;
        sy += p.y * w;
        sw += w;
      });
      if (sw > 0) centers[c] = { x: sx / sw, y: sy / sw };
    });
    const next = assign(points, centers);
    if (next.every((c, i) => c === assignment[i])) break;
    assignment = next;
  }

  const clusters: number[][] = Array.from({ length: k }, () => []);
  assignment.forEach((c, i) => clusters[c]?.push(places[i] ?? -1));
  return clusters;
}

/** Local flat projection in meters; plenty accurate across one city. */
function project(pack: CityPack, places: readonly number[]): Point[] {
  const coords = places.map((i) => {
    const p = pack.places[i];
    if (!p) throw new RangeError(`no place at index ${i}`);
    return p;
  });
  const meanLat = coords.reduce((s, p) => s + p.lat, 0) / coords.length;
  const lngScale = METERS_PER_DEGREE * Math.cos((meanLat * Math.PI) / 180);
  return coords.map((p) => ({ x: p.lng * lngScale, y: p.lat * METERS_PER_DEGREE }));
}

function seed(points: readonly Point[], weights: readonly number[], k: number): Point[] {
  const first = argmax(points.map((_, i) => weights[i] ?? 0));
  const centers: Point[] = [points[first] ?? { x: 0, y: 0 }];
  while (centers.length < k) {
    const next = argmax(
      points.map((p, i) => Math.max(weights[i] ?? 0, 1e-6) * nearest(p, centers).d2),
    );
    centers.push(points[next] ?? { x: 0, y: 0 });
  }
  return centers;
}

function assign(points: readonly Point[], centers: readonly Point[]): number[] {
  return points.map((p) => nearest(p, centers).index);
}

function nearest(p: Point, centers: readonly Point[]): { index: number; d2: number } {
  let index = 0;
  let d2 = Infinity;
  centers.forEach((c, i) => {
    const d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
    if (d < d2) {
      d2 = d;
      index = i;
    }
  });
  return { index, d2 };
}

/** Index of the largest value; the first one on ties. */
function argmax(values: readonly number[]): number {
  let best = 0;
  values.forEach((v, i) => {
    if (v > (values[best] ?? -Infinity)) best = i;
  });
  return best;
}
