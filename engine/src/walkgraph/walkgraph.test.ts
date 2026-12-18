import { describe, expect, it } from 'vitest';
import { haversineMeters } from '../geo/haversine';
import { parseWalkGraph, WalkGraphFormatError } from './parse';
import { routeWalk } from './route';

const SCALE = 100_000;

/**
 * Three junctions with no direct path between the first and last (a river runs between them,
 * with a bridge to the east):
 *
 *   N2 (0.005, 0) ── bend ──┐          N0 (0, 0) ──────── N1 (0, 0.010)
 *   edge N1-N2 goes up the east bank, bending east first: shape point (0.002, 0.012)
 */
const DATA = {
  v: 1,
  scale: SCALE,
  // deltas: N0 (0,0), N1 (0, +1000), N2 (+500, -1000) = (0.005, 0)
  nodes: [0, 0, 0, 1000, 500, -1000],
  // N0-N1 straight; N1-N2 with one shape point at (0.002, 0.012) = delta (200, 200) from N1
  edges: [0, 1, 0, 1, 2, 1, 200, 200],
};

const at = (lat: number, lng: number) => ({ lat, lng });

describe('parseWalkGraph', () => {
  it('reads nodes and edges', () => {
    const graph = parseWalkGraph(DATA);
    expect(graph.nodeCount).toBe(3);
    expect(graph.edgeCount).toBe(2);
  });

  it('rejects a damaged file', () => {
    expect(() => parseWalkGraph({ v: 2 })).toThrow(WalkGraphFormatError);
    expect(() => parseWalkGraph({ ...DATA, edges: [0, 9, 0] })).toThrow(WalkGraphFormatError);
    expect(() => parseWalkGraph({ ...DATA, nodes: [1] })).toThrow(WalkGraphFormatError);
  });
});

describe('routeWalk', () => {
  const graph = parseWalkGraph(DATA);

  it('goes round by the junction instead of straight across', () => {
    const path = routeWalk(graph, at(0.0001, 0.0001), at(0.0049, 0.0001));
    expect(path).not.toBeNull();
    const points = path ?? [];
    // from, N0, N1, the bend, N2, to
    expect(points).toHaveLength(6);
    expect(points[2]).toEqual(at(0, 0.01));
    expect(points[3]?.lat).toBeCloseTo(0.002, 5);
    expect(points[3]?.lng).toBeCloseTo(0.012, 5);
    let length = 0;
    points.forEach((point, i) => {
      const before = points[i - 1];
      if (before) length += haversineMeters(before, point);
    });
    expect(length).toBeGreaterThan(haversineMeters(at(0.0001, 0.0001), at(0.0049, 0.0001)) * 3);
  });

  it('walks an edge backwards with its shape reversed', () => {
    const path = routeWalk(graph, at(0.0049, 0.0001), at(0.0001, 0.0001)) ?? [];
    expect(path).toHaveLength(6);
    expect(path[2]?.lng).toBeCloseTo(0.012, 5);
    expect(path[3]).toEqual(at(0, 0.01));
  });

  it('gives nothing for a point far from every path', () => {
    expect(routeWalk(graph, at(0.0001, 0.0001), at(0.5, 0.5))).toBeNull();
  });

  it('gives a plain line when both ends meet the same junction', () => {
    const path = routeWalk(graph, at(0.0001, 0.0001), at(-0.0001, 0.0002));
    expect(path).toEqual([at(0.0001, 0.0001), at(-0.0001, 0.0002)]);
  });

  it('gives nothing between separate islands', () => {
    const islands = parseWalkGraph({
      v: 1,
      scale: SCALE,
      nodes: [0, 0, 0, 1000, 5000, -1000, 0, 1000],
      edges: [0, 1, 0, 2, 3, 0],
    });
    expect(routeWalk(islands, at(0, 0), at(0.05, 0.0))).toBeNull();
  });
});
