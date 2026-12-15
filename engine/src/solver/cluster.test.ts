import { describe, expect, it } from 'vitest';
import { fixturePack, type FixturePlace } from '../testing/fixtures';
import { clusterPlaces } from './cluster';

const group = (prefix: string, cx: number, cy: number, n: number): FixturePlace[] =>
  Array.from({ length: n }, (_, i) => ({
    name: `${prefix} ${i}`,
    category: 'park' as const,
    x: cx + (i % 3) * 100,
    y: cy + Math.floor(i / 3) * 100,
  }));

describe('clusterPlaces', () => {
  const pack = fixturePack([
    ...group('West', -3000, 0, 9),
    ...group('East', 3000, 0, 9),
    ...group('North', 0, 4000, 9),
  ]);
  const all = pack.places.map((_, i) => i);
  const weights = all.map(() => 1);

  it('puts each far-apart group in its own cluster', () => {
    const clusters = clusterPlaces(pack, all, weights, 3);
    const sets = clusters.map((c) => new Set(c.map((i) => pack.places[i]?.name.split(' ')[0])));
    expect(sets.every((s) => s.size === 1)).toBe(true);
    expect(clusters.map((c) => c.length).sort()).toEqual([9, 9, 9]);
  });

  it('uses every place exactly once', () => {
    const clusters = clusterPlaces(pack, all, weights, 4);
    expect(clusters.flat().sort((a, b) => a - b)).toEqual(all);
  });

  it('returns one cluster with everything when k is 1', () => {
    expect(clusterPlaces(pack, all, weights, 1)).toEqual([all]);
  });

  it('returns k clusters, some empty, when there are fewer places than k', () => {
    const clusters = clusterPlaces(pack, [0, 1], [1, 1], 3);
    expect(clusters).toHaveLength(3);
    expect(clusters.flat().sort()).toEqual([0, 1]);
  });

  it('is deterministic', () => {
    expect(clusterPlaces(pack, all, weights, 3)).toEqual(clusterPlaces(pack, all, weights, 3));
  });
});

describe('clusterPlaces with a core', () => {
  // Two valuable groups in the centre and a scatter of low-value places far out.
  const pack = fixturePack([
    ...group('West', -1500, 0, 9),
    ...group('East', 1500, 0, 9),
    ...group('Outskirts', 0, 9000, 9),
  ]);
  const all = pack.places.map((_, i) => i);
  const weights = all.map((i) => (i < 18 ? 3 : 0.5));
  const namesOf = (cluster: number[]) =>
    new Set(cluster.map((i) => pack.places[i]?.name.split(' ')[0]));

  it('places the areas around the most valuable places', () => {
    const clusters = clusterPlaces(pack, all, weights, 2, 18);
    const west = clusters.find((c) => namesOf(c).has('West'));
    const east = clusters.find((c) => namesOf(c).has('East'));
    expect(west).toBeDefined();
    expect(east).toBeDefined();
    expect(west).not.toBe(east);
  });

  it('still assigns every place to an area', () => {
    const clusters = clusterPlaces(pack, all, weights, 2, 18);
    expect(clusters.flat().sort((a, b) => a - b)).toEqual(all);
  });
});

describe('clusterPlaces with a radius', () => {
  const pack = fixturePack([...group('Centre', 0, 0, 9), ...group('Far', 6000, 0, 3)]);
  const all = pack.places.map((_, i) => i);
  const weights = all.map(() => 1);

  it('leaves out places further than the radius from every area centre', () => {
    const [area] = clusterPlaces(pack, all, weights, 1, all.length, 2000);
    expect(area?.map((i) => pack.places[i]?.name.split(' ')[0])).toEqual(
      Array.from({ length: 9 }, () => 'Centre'),
    );
  });
});
