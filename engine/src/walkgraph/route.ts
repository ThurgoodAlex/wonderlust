import { haversineMeters, type LatLng } from '../geo/haversine';
import type { WalkGraph } from './parse';

/** A stop further than this from every footpath isn't joined to the network. */
export const MAX_SNAP_METERS = 300;

const CELL_DEGREES = 0.002; // about 220 m of latitude

interface Grid {
  readonly cells: Map<number, number[]>;
}

const grids = new WeakMap<WalkGraph, Grid>();

const cellKey = (row: number, col: number): number => row * 100_003 + col;

function gridOf(graph: WalkGraph): Grid {
  const cached = grids.get(graph);
  if (cached) return cached;
  const cells = new Map<number, number[]>();
  for (let n = 0; n < graph.nodeCount; n++) {
    const key = cellKey(
      Math.floor((graph.lats[n] ?? 0) / CELL_DEGREES),
      Math.floor((graph.lngs[n] ?? 0) / CELL_DEGREES),
    );
    const list = cells.get(key);
    if (list) list.push(n);
    else cells.set(key, [n]);
  }
  const grid = { cells };
  grids.set(graph, grid);
  return grid;
}

/** The junction nearest to `point`, within `MAX_SNAP_METERS`, or -1. */
function nearestNode(graph: WalkGraph, point: LatLng): number {
  const { cells } = gridOf(graph);
  const row = Math.floor(point.lat / CELL_DEGREES);
  const col = Math.floor(point.lng / CELL_DEGREES);
  // Longitude cells are narrower than latitude cells away from the equator.
  const colReach = Math.ceil(1 / Math.max(0.2, Math.cos((point.lat * Math.PI) / 180))) + 1;
  let best = -1;
  let bestMeters = MAX_SNAP_METERS;
  for (let r = row - 2; r <= row + 2; r++) {
    for (let c = col - colReach; c <= col + colReach; c++) {
      for (const n of cells.get(cellKey(r, c)) ?? []) {
        const d = haversineMeters(point, { lat: graph.lats[n] ?? 0, lng: graph.lngs[n] ?? 0 });
        if (d < bestMeters) {
          best = n;
          bestMeters = d;
        }
      }
    }
  }
  return best;
}

/** A minimal binary min-heap of `[priority, node]` pairs. */
class Heap {
  private readonly priorities: number[] = [];
  private readonly nodes: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(priority: number, node: number): void {
    let i = this.nodes.length;
    this.priorities.push(priority);
    this.nodes.push(node);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((this.priorities[parent] ?? 0) <= priority) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number {
    const top = this.nodes[0] ?? -1;
    const lastPriority = this.priorities.pop() ?? 0;
    const lastNode = this.nodes.pop() ?? -1;
    const n = this.nodes.length;
    if (n > 0) {
      this.priorities[0] = lastPriority;
      this.nodes[0] = lastNode;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < n && (this.priorities[left] ?? 0) < (this.priorities[smallest] ?? 0)) {
          smallest = left;
        }
        if (right < n && (this.priorities[right] ?? 0) < (this.priorities[smallest] ?? 0)) {
          smallest = right;
        }
        if (smallest === i) break;
        this.swap(i, smallest);
        i = smallest;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.priorities[a], this.priorities[b]] = [this.priorities[b] ?? 0, this.priorities[a] ?? 0];
    [this.nodes[a], this.nodes[b]] = [this.nodes[b] ?? 0, this.nodes[a] ?? 0];
  }
}

/**
 * The walking path between two points along the footpath network: the points themselves, then
 * the junctions and path shapes between the junctions nearest to each. A straight line when both
 * meet the same junction. Null when either point is far from every path, or the two sit on
 * separate islands of the network (callers then draw a straight line).
 */
export function routeWalk(graph: WalkGraph, from: LatLng, to: LatLng): LatLng[] | null {
  const start = nearestNode(graph, from);
  const goal = nearestNode(graph, to);
  if (start < 0 || goal < 0) return null;
  if (start === goal) return [from, to];

  const goalPoint = { lat: graph.lats[goal] ?? 0, lng: graph.lngs[goal] ?? 0 };
  const cost = new Map<number, number>([[start, 0]]);
  // The slot in `neighbors` each node was reached through, to rebuild the path.
  const cameBy = new Map<number, { node: number; slot: number }>();
  const open = new Heap();
  const heuristic = (n: number): number =>
    haversineMeters({ lat: graph.lats[n] ?? 0, lng: graph.lngs[n] ?? 0 }, goalPoint);
  open.push(heuristic(start), start);
  const settled = new Set<number>();

  while (open.size > 0) {
    const node = open.pop();
    if (node === goal) break;
    if (settled.has(node)) continue;
    settled.add(node);
    const base = cost.get(node) ?? 0;
    for (let slot = graph.offsets[node] ?? 0; slot < (graph.offsets[node + 1] ?? 0); slot++) {
      const next = graph.neighbors[slot] ?? 0;
      if (settled.has(next)) continue;
      const total = base + (graph.lengths[graph.edgeOf[slot] ?? 0] ?? 0);
      if (total < (cost.get(next) ?? Infinity)) {
        cost.set(next, total);
        cameBy.set(next, { node, slot });
        open.push(total + heuristic(next), next);
      }
    }
  }
  if (!cameBy.has(goal)) return null;

  // Walk back from the goal, then flip into travel order.
  const legs: { node: number; slot: number }[] = [];
  for (let at = goal; at !== start;) {
    const step = cameBy.get(at);
    if (!step) return null;
    legs.push({ node: at, slot: step.slot });
    at = step.node;
  }
  legs.reverse();

  const path: LatLng[] = [from, { lat: graph.lats[start] ?? 0, lng: graph.lngs[start] ?? 0 }];
  for (const { node, slot } of legs) {
    const edge = graph.edgeOf[slot] ?? 0;
    const first = graph.shapeOffsets[edge] ?? 0;
    const last = graph.shapeOffsets[edge + 1] ?? 0;
    const backwards = graph.reversed[slot] === 1;
    for (let i = 0; i < last - first; i++) {
      const k = backwards ? last - 1 - i : first + i;
      path.push({ lat: graph.shapeLats[k] ?? 0, lng: graph.shapeLngs[k] ?? 0 });
    }
    path.push({ lat: graph.lats[node] ?? 0, lng: graph.lngs[node] ?? 0 });
  }
  path.push(to);
  return path;
}
