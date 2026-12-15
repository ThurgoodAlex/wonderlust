import { describe, expect, it } from 'vitest';
import { fixturePack } from '../testing/fixtures';
import { createWalkMinutes } from './walking';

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
