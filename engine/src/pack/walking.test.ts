import { describe, expect, it } from 'vitest';
import { fixturePack } from '../testing/fixtures';
import { BOAT_MINUTES, boatLegsOf, createWalkMinutes } from './walking';

describe('createWalkMinutes', () => {
  const pack = fixturePack([
    { name: 'A', category: 'park', x: 0, y: 0, walk: [{ to: 1, meters: 300 }] },
    { name: 'B', category: 'park', x: 200, y: 0, walk: [] },
    { name: 'C', category: 'park', x: 0, y: 750 },
  ]);
  const walkMinutes = createWalkMinutes(pack);

  it('is zero from a place to itself', () => {
    expect(walkMinutes(0, 0)).toBe(0);
  });

  it('uses the routed distance when the pack has one', () => {
    expect(walkMinutes(0, 1)).toBeCloseTo(300 / 75, 9);
  });

  it('uses the routed distance from either end', () => {
    // Only A lists B; B→A must still use the routed 300 m.
    expect(walkMinutes(1, 0)).toBeCloseTo(300 / 75, 9);
  });

  it('falls back to straight line × detour factor', () => {
    // 750 m straight × 1.3 / 75 m per minute = 13 minutes.
    expect(walkMinutes(0, 2)).toBeCloseTo(13, 1);
  });

  it('prefers the shorter route when both ends list the pair', () => {
    const both = fixturePack([
      { name: 'A', category: 'park', x: 0, y: 0, walk: [{ to: 1, meters: 400 }] },
      { name: 'B', category: 'park', x: 300, y: 0, walk: [{ to: 0, meters: 380 }] },
    ]);
    const walk = createWalkMinutes(both);
    expect(walk(0, 1)).toBeCloseTo(380 / 75, 9);
    expect(walk(1, 0)).toBeCloseTo(380 / 75, 9);
  });
});

describe('boat legs', () => {
  const places = [
    ...Array.from({ length: 20 }, (_, i) => ({
      name: `Town ${i}`,
      category: 'park' as const,
      x: i * 100,
      y: 0,
      walk: i < 19 ? [{ to: i + 1, meters: 100 }] : [],
    })),
    { name: 'Island A', category: 'park' as const, x: 3000, y: 0, walk: [{ to: 21, meters: 90 }] },
    { name: 'Island B', category: 'park' as const, x: 3090, y: 0, walk: [] },
  ];
  const pack = fixturePack(places);

  it('takes a boat between the mainland and a cut-off island', () => {
    const walkMinutes = createWalkMinutes(pack);
    expect(walkMinutes(0, 20)).toBe(BOAT_MINUTES);
    expect(walkMinutes(21, 5)).toBe(BOAT_MINUTES);
    expect(walkMinutes(20, 21)).toBeCloseTo(90 / 75, 9);
  });

  it('walks between places that merely lack a footpath leg', () => {
    const isolated = fixturePack([...places, { name: 'Lone', category: 'park', x: 1000, y: 800 }]);
    expect(createWalkMinutes(isolated)(0, 22)).not.toBe(BOAT_MINUTES);
  });

  it('keeps places on the same island a walk even when their footpaths are split', () => {
    const split = fixturePack([
      ...places.slice(0, 20),
      { name: 'Dock', category: 'park', x: 3000, y: 0, walk: [{ to: 21, meters: 50 }] },
      { name: 'Fort', category: 'park', x: 3050, y: 0, walk: [] },
      { name: 'Lawn', category: 'park', x: 3200, y: 0, walk: [{ to: 23, meters: 40 }] },
      { name: 'Pier', category: 'park', x: 3240, y: 0, walk: [] },
    ]);
    const walkMinutes = createWalkMinutes(split);
    expect(walkMinutes(20, 22)).toBeLessThan(BOAT_MINUTES);
    expect(boatLegsOf(split).island(22)).toBe(true);
  });
});
