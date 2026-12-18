export class WalkGraphFormatError extends Error {
  override name = 'WalkGraphFormatError';
}

/**
 * A city's footpath network (`<city>.v1.walk.json`, written by `build-walk-graph`): junctions
 * and the paths between them, in compact arrays so a city loads and searches quickly.
 */
export interface WalkGraph {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly lats: Float64Array;
  readonly lngs: Float64Array;
  /** Edges leaving node `n` are `offsets[n]` to `offsets[n + 1]` in `neighbors`/`edgeOf`. */
  readonly offsets: Int32Array;
  readonly neighbors: Int32Array;
  readonly edgeOf: Int32Array;
  /** Which end of its edge each adjacency entry leaves from: false = `from`, true = `to`. */
  readonly reversed: Uint8Array;
  /** Path length of each edge in meters, through its shape points. */
  readonly lengths: Float64Array;
  /** Edge `e`'s shape points are `shapeLats/Lngs[shapeOffsets[e]..shapeOffsets[e + 1]]`. */
  readonly shapeOffsets: Int32Array;
  readonly shapeLats: Float64Array;
  readonly shapeLngs: Float64Array;
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

function meters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function fail(message: string): never {
  throw new WalkGraphFormatError(`The footpath file is damaged: ${message}.`);
}

function integers(value: unknown, name: string): readonly number[] {
  if (!Array.isArray(value) || !value.every((n) => Number.isInteger(n))) {
    return fail(`${name} isn't a list of whole numbers`);
  }
  return value as number[];
}

/** Validates the file once and unpacks it; the router then trusts the arrays. */
export function parseWalkGraph(data: unknown): WalkGraph {
  if (typeof data !== 'object' || data === null) return fail('not an object');
  const file = data as Record<string, unknown>;
  if (file['v'] !== 1) return fail('unknown version');
  const scale = file['scale'];
  if (typeof scale !== 'number' || !(scale > 0)) return fail('no scale');
  const rawNodes = integers(file['nodes'], 'nodes');
  const rawEdges = integers(file['edges'], 'edges');
  if (rawNodes.length % 2 !== 0) return fail('odd node list');

  const nodeCount = rawNodes.length / 2;
  const lats = new Float64Array(nodeCount);
  const lngs = new Float64Array(nodeCount);
  let lat = 0;
  let lng = 0;
  for (let i = 0; i < nodeCount; i++) {
    lat += rawNodes[2 * i] ?? 0;
    lng += rawNodes[2 * i + 1] ?? 0;
    lats[i] = lat / scale;
    lngs[i] = lng / scale;
  }

  // First pass: find each edge, with its shape points.
  const from: number[] = [];
  const to: number[] = [];
  const shapeOffsets: number[] = [0];
  const shapeLats: number[] = [];
  const shapeLngs: number[] = [];
  const lengths: number[] = [];
  for (let i = 0; i < rawEdges.length;) {
    const a = rawEdges[i] ?? -1;
    const b = rawEdges[i + 1] ?? -1;
    const k = rawEdges[i + 2] ?? -1;
    if (a < 0 || a >= nodeCount || b < 0 || b >= nodeCount || k < 0) return fail('bad edge');
    if (i + 3 + 2 * k > rawEdges.length) return fail('edge runs past the end');
    let pLat = Math.round((lats[a] ?? 0) * scale);
    let pLng = Math.round((lngs[a] ?? 0) * scale);
    let length = 0;
    let lastLat = lats[a] ?? 0;
    let lastLng = lngs[a] ?? 0;
    for (let j = 0; j < k; j++) {
      pLat += rawEdges[i + 3 + 2 * j] ?? 0;
      pLng += rawEdges[i + 4 + 2 * j] ?? 0;
      shapeLats.push(pLat / scale);
      shapeLngs.push(pLng / scale);
      length += meters(lastLat, lastLng, pLat / scale, pLng / scale);
      lastLat = pLat / scale;
      lastLng = pLng / scale;
    }
    length += meters(lastLat, lastLng, lats[b] ?? 0, lngs[b] ?? 0);
    from.push(a);
    to.push(b);
    shapeOffsets.push(shapeLats.length);
    lengths.push(length);
    i += 3 + 2 * k;
  }

  // Second pass: adjacency in compressed rows, each edge listed at both its ends.
  const edgeCount = from.length;
  const degree = new Int32Array(nodeCount + 1);
  for (let e = 0; e < edgeCount; e++) {
    degree[(from[e] ?? 0) + 1] = (degree[(from[e] ?? 0) + 1] ?? 0) + 1;
    degree[(to[e] ?? 0) + 1] = (degree[(to[e] ?? 0) + 1] ?? 0) + 1;
  }
  for (let n = 0; n < nodeCount; n++) degree[n + 1] = (degree[n + 1] ?? 0) + (degree[n] ?? 0);
  const offsets = degree;
  const fill = offsets.slice(0, nodeCount);
  const neighbors = new Int32Array(2 * edgeCount);
  const edgeOf = new Int32Array(2 * edgeCount);
  const reversed = new Uint8Array(2 * edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const a = from[e] ?? 0;
    const b = to[e] ?? 0;
    const slotA = fill[a] ?? 0;
    fill[a] = slotA + 1;
    neighbors[slotA] = b;
    edgeOf[slotA] = e;
    const slotB = fill[b] ?? 0;
    fill[b] = slotB + 1;
    neighbors[slotB] = a;
    edgeOf[slotB] = e;
    reversed[slotB] = 1;
  }

  return {
    nodeCount,
    edgeCount,
    lats,
    lngs,
    offsets,
    neighbors,
    edgeOf,
    reversed,
    lengths: Float64Array.from(lengths),
    shapeOffsets: Int32Array.from(shapeOffsets),
    shapeLats: Float64Array.from(shapeLats),
    shapeLngs: Float64Array.from(shapeLngs),
  };
}
