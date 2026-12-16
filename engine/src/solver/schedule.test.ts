import { describe, expect, it } from 'vitest';
import { createWalkMinutes } from '../pack/walking';
import { daily, fixturePack, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { PACES } from './rules';
import {
  delayMorning,
  scheduleDay,
  type DayContext,
  type RouteStop,
  type Schedule,
} from './schedule';

function context(places: FixturePlace[], weekday: 0 | 1 = 0): DayContext {
  const pack = fixturePack(places);
  return { pack, weekday, pace: PACES.normal, walkMinutes: createWalkMinutes(pack) };
}

const visit = (place: number): RouteStop => ({ place, role: 'visit', pinned: false });

function feasible(s: Schedule | null): Schedule {
  if (!s) throw new Error('expected a feasible schedule');
  return s;
}

describe('scheduleDay', () => {
  // 750 m straight line apart → 13 min walk with the 1.3 detour factor at 75 m/min.
  const places: FixturePlace[] = [
    { name: 'Museum', category: 'museum', x: 0, y: 0, hours: daily(h(10), h(18)) },
    { name: 'Park', category: 'park', x: 0, y: 750, hours: daily(0, h(24)) },
    { name: 'Bistro', category: 'restaurant', x: 0, y: 0, hours: daily(h(11), h(23)) },
    { name: 'Closed Mondays', category: 'gallery', x: 0, y: 0, hours: [[1, h(10), h(18)]] },
    { name: 'Late Gallery', category: 'gallery', x: 0, y: 0, hours: daily(h(19), h(20)) },
  ];

  it('waits for a place to open', () => {
    const s = scheduleDay([visit(0)], context(places));
    expect(s?.stops[0]).toMatchObject({ arrive: h(9, 30), start: h(10), end: h(11, 30) });
  });

  it('adds walking time between stops', () => {
    const s = scheduleDay([visit(0), visit(1)], context(places));
    expect(s?.stops[1]?.walkMinutes).toBeCloseTo(13, 0);
    expect(s?.stops[1]?.arrive).toBeCloseTo(h(11, 30) + 13, 0);
    expect(s?.walkMinutes).toBeCloseTo(13, 0);
    expect(s?.visitMinutes).toBe(90 + 45);
  });

  it('rejects a place that is closed that weekday', () => {
    expect(scheduleDay([visit(3)], context(places, 0))).toBeNull();
    expect(scheduleDay([visit(3)], context(places, 1))).not.toBeNull();
  });

  it('rejects a visit that would run past closing or past the end of the day', () => {
    // Late Gallery is open 19:00-20:00; a 60-minute visit just fits.
    expect(scheduleDay([visit(4)], context(places))?.stops[0]?.end).toBe(h(20));
    const tooShort = [{ ...at(places, 4), hours: daily(h(19), h(19, 30)) }];
    expect(scheduleDay([visit(0)], context(tooShort))).toBeNull();
  });

  it('starts a meal inside its window', () => {
    const s = scheduleDay([{ place: 2, role: 'lunch', pinned: false }], context(places));
    expect(s?.stops[0]?.start).toBe(h(12));
    const dinner = scheduleDay([{ place: 2, role: 'dinner', pinned: false }], context(places));
    expect(dinner?.stops[0]?.start).toBe(h(18));
  });

  it('rejects a meal that cannot start by the end of its window', () => {
    // Museum 10:00-11:30, then 4 parks of 45 min each push lunch past 14:00.
    const route: RouteStop[] = [
      visit(0),
      visit(1),
      visit(1),
      visit(1),
      visit(1),
      { place: 2, role: 'lunch', pinned: false },
    ];
    expect(scheduleDay(route, context(places))).toBeNull();
  });

  it('rejects a day over the pace budget', () => {
    const route = Array.from({ length: 6 }, () => visit(0)); // 6 × 90 min > 450
    expect(scheduleDay(route, context(places))).toBeNull();
  });

  it('rejects a single walk longer than the pace allows', () => {
    // 2,500 m straight × 1.3 / 75 ≈ 43 min, over the normal pace's limit.
    const far: FixturePlace[] = [
      { name: 'Here', category: 'park', x: 0, y: 0 },
      { name: 'Far', category: 'park', x: 0, y: 2500 },
    ];
    expect(scheduleDay([visit(0), visit(1)], context(far))).toBeNull();
    expect(PACES.normal.maxLegMinutes).toBeLessThan(43);
  });

  it('records the closing time of the window used', () => {
    expect(scheduleDay([visit(0)], context(places))?.stops[0]).toMatchObject({
      closes: h(18),
      hoursAssumed: false,
    });
  });
});

describe('delayMorning', () => {
  const places: FixturePlace[] = [
    { name: 'Park', category: 'park', x: 0, y: 0, hours: daily(0, h(24)) },
    { name: 'Lookout', category: 'viewpoint', x: 0, y: 750 },
    { name: 'Bistro', category: 'restaurant', x: 0, y: 0, hours: daily(h(11), h(23)) },
    { name: 'Early Museum', category: 'museum', x: 0, y: 0, hours: daily(h(9), h(11)) },
  ];
  const lunch: RouteStop = { place: 2, role: 'lunch', pinned: false };

  it('moves the morning later so it runs into lunch instead of waiting for it', () => {
    const ctx = context(places);
    const s = delayMorning(feasible(scheduleDay([visit(0), visit(1), lunch], ctx)));
    const [park, lookout, meal] = s.stops;
    expect(meal?.start).toBe(h(12));
    // Lookout (20 min) ends 13 min before lunch; the park ends 13 min before the lookout.
    expect(lookout?.end).toBeCloseTo(h(12) - 13, 0);
    expect(park?.end).toBeCloseTo((lookout?.start ?? 0) - 13, 0);
    expect(park?.arrive).toBe(park?.start);
    expect(lookout?.arrive).toBeCloseTo((park?.end ?? 0) + (lookout?.walkMinutes ?? 0), 6);
  });

  it('keeps a stop inside its opening hours', () => {
    const ctx = context(places);
    const s = delayMorning(feasible(scheduleDay([visit(3), lunch], ctx)));
    expect(s.stops[0]?.end).toBeLessThanOrEqual(h(11));
  });

  it('leaves a day without lunch alone', () => {
    const ctx = context(places);
    const before = feasible(scheduleDay([visit(0), visit(1)], ctx));
    expect(delayMorning(before)).toEqual(before);
  });

  describe('food stops', () => {
    const food: FixturePlace[] = [
      { name: 'Cafe', category: 'cafe', x: 0, y: 0, hours: daily(h(7), h(20)) },
      { name: 'Bistro', category: 'restaurant', x: 0, y: 0, hours: daily(h(11), h(23)) },
      { name: 'Cafe 2', category: 'cafe', x: 0, y: 0, hours: daily(h(7), h(20)) },
      { name: 'Park', category: 'park', x: 0, y: 0, hours: daily(0, h(24)) },
    ];
    const meal = (place: number, role: RouteStop['role']): RouteStop => ({
      place,
      role,
      pinned: false,
    });

    it('plans breakfast at a cafe in the morning', () => {
      const s = feasible(scheduleDay([meal(0, 'breakfast')], context(food)));
      expect(s.stops[0]).toMatchObject({ start: h(9, 30), end: h(10) });
    });

    it('keeps two hours between food stops, waiting if it must', () => {
      const s = feasible(scheduleDay([meal(1, 'lunch'), visit(2)], context(food)));
      expect(s.stops[1]?.start).toBe(h(13) + 120);
    });

    it('lets sights fill the time between food stops', () => {
      const s = feasible(
        scheduleDay([meal(0, 'breakfast'), visit(3), meal(1, 'lunch')], context(food)),
      );
      expect(s.stops[2]?.start).toBe(h(12));
    });
  });
});
