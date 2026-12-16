import { describe, expect, it } from 'vitest';
import type { Weekday } from '../pack/types';
import { daily, fixturePack, h, type FixturePlace } from '../testing/fixtures';
import { anchorPins } from './anchors';

const sight = (name: string, x: number, y: number, extra: Partial<FixturePlace> = {}) =>
  ({ name, category: 'museum', x, y, hours: daily(h(9), h(18)), ...extra }) as FixturePlace;

const MON_TUE_WED: Weekday[] = [0, 1, 2];

describe('anchorPins', () => {
  it('puts picks that are close together on the same day', () => {
    const pack = fixturePack([
      sight('Old A', 0, 0),
      sight('Old B', 300, 0),
      sight('Hill A', 5000, 5000),
      sight('Hill B', 5200, 5000),
    ]);
    const pins = anchorPins(pack, [0, 1, 2, 3], MON_TUE_WED, 4);
    const dayOf = new Map(pins.map((p) => [p.place, p.dayIndex]));
    expect(pins).toHaveLength(4);
    expect(dayOf.get(0)).toBe(dayOf.get(1));
    expect(dayOf.get(2)).toBe(dayOf.get(3));
    expect(dayOf.get(0)).not.toBe(dayOf.get(2));
  });

  it('spreads picks over the days when a day would get too many', () => {
    const pack = fixturePack(Array.from({ length: 6 }, (_, i) => sight(`Close ${i}`, i * 100, 0)));
    const pins = anchorPins(pack, [0, 1, 2, 3, 4, 5], MON_TUE_WED, 3);
    const perDay = [0, 1, 2].map((d) => pins.filter((p) => p.dayIndex === d).length);
    expect(Math.max(...perDay)).toBeLessThanOrEqual(3);
    expect(pins).toHaveLength(6);
  });

  it('puts more picks on a day than the cap when there are no days left', () => {
    const pack = fixturePack(Array.from({ length: 4 }, (_, i) => sight(`S${i}`, i * 4000, 0)));
    expect(anchorPins(pack, [0, 1, 2, 3], [0], 2)).toHaveLength(4);
  });

  it('moves a pick to a day it is open', () => {
    const mondayClosed = ([1, 2, 3, 4, 5, 6] as const).map((d) => [d, h(9), h(18)] as const);
    const pack = fixturePack([sight('Closed Mondays', 0, 0, { hours: mondayClosed })]);
    expect(anchorPins(pack, [0], MON_TUE_WED, 4)).toEqual([{ place: 0, dayIndex: 1 }]);
  });

  it('skips picks that are never open on the trip and unknown places', () => {
    const sundays = [[6, h(9), h(18)] as const];
    const pack = fixturePack([sight('Sundays only', 0, 0, { hours: sundays })]);
    expect(anchorPins(pack, [0, 7], MON_TUE_WED, 4)).toEqual([]);
  });
});
