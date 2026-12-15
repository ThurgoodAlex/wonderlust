import type { CityPack } from '../pack/types';

const METERS_PER_DEGREE = 111_195;
const DENSITY_RADIUS = 800;
const SEED_SEPARATION = 1000;

interface Point {
  x: number;
  y: number;
}

/**
 * Split places into `k` areas so each day stays in one part of the city (PRD §4.3 step 1).
 * Area centres sit where value is densest among the `coreSize` best places (see `seed`), and
 * every place joins its nearest centre, so sparse outskirts don't pull a day out of town.
 * Places further than `maxRadiusMeters` from every centre are left out.
 * Deterministic. Returns `k` lists of
 * place indices; some may be empty when there are fewer places than `k`.
 */
export function clusterPlaces(
  pack: CityPack,
  places: readonly number[],
  weights: readonly number[],
  k: number,
  coreSize: number = places.length,
  maxRadiusMeters = Infinity,
): number[][] {
  if (k < 1) throw new RangeError('k must be at least 1');
  if (weights.length !== places.length) throw new RangeError('one weight per place');
  if (places.length === 0 || (k === 1 && maxRadiusMeters === Infinity)) {
    return [[...places], ...Array.from({ length: k - 1 }, () => [])];
  }

  const points = project(pack, places);
  const core = points
    .map((_, i) => i)
    .sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0) || a - b)
    .slice(0, Math.max(coreSize, k))
    .sort((a, b) => a - b);
  const corePoints = core.map((i) => points[i] ?? { x: 0, y: 0 });
  const coreWeights = core.map((i) => weights[i] ?? 0);

  // No k-means refinement: tried on Prague, it let outlying places drag centres to the suburbs.
  const centers = seed(corePoints, coreWeights, Math.min(k, core.length));

  const clusters: number[][] = Array.from({ length: k }, () => []);
  points.forEach((p, i) => {
    const { index, d2 } = nearest(p, centers);
    if (d2 <= maxRadiusMeters ** 2) clusters[index]?.push(places[i] ?? -1);
  });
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

/**
 * Seeds go where value is densest: the place with the most value within `DENSITY_RADIUS`,
 * then the densest place at least `SEED_SEPARATION` from every seed so far. A city's
 * high-value core gets the days instead of far-flung one-offs.
 */
function seed(points: readonly Point[], weights: readonly number[], k: number): Point[] {
  const density = points.map((p) =>
    points.reduce(
      (sum, q, j) =>
        (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= DENSITY_RADIUS ** 2 ? sum + (weights[j] ?? 0) : sum,
      0,
    ),
  );
  const centers: Point[] = [];
  while (centers.length < k) {
    const far = points.map((p) => (centers.length ? nearest(p, centers).d2 : Infinity));
    const separated = density.map((d, i) =>
      (far[i] ?? 0) >= SEED_SEPARATION ** 2 ? d : -Infinity,
    );
    // When every place is near a seed already, fall back to the furthest one.
    const next = separated.some((d) => d > -Infinity) ? argmax(separated) : argmax(far);
    centers.push(points[next] ?? { x: 0, y: 0 });
  }
  return centers;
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
