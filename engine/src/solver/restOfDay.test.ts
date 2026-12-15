import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../scoring/preferences';
import { daily, fixturePack, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { checkPlan } from './check';
import { replanRestOfDay } from './restOfDay';
import { INDOOR, TIRED_MAX_WALK_MINUTES } from './rules';
import { solvePlan, type PlanRequest } from './solve';

/** One walkable neighbourhood with indoor and outdoor places. Fictional, for tests only. */
function town(): FixturePlace[] {
  return [
    { name: 'Town Museum', category: 'museum', x: 0, y: 0, hours: daily(h(9), h(18)) },
    { name: 'Print Gallery', category: 'gallery', x: 250, y: 0, hours: daily(h(10), h(18)) },
    { name: 'Clock Museum', category: 'museum', x: 500, y: 200, hours: daily(h(9), h(19)) },
    { name: 'River Park', category: 'park', x: 0, y: 400 },
    { name: 'Hill Lookout', category: 'viewpoint', x: 400, y: 600 },
    { name: 'Old Wall', category: 'historic', x: -300, y: 200 },
    { name: 'Square Statue', category: 'monument', x: 200, y: -300 },
    { name: 'Corner Books', category: 'bookshop', x: -200, y: -200, hours: daily(h(10), h(20)) },
    { name: 'Spin Records', category: 'records', x: 600, y: -100, hours: daily(h(11), h(20)) },
    { name: 'Bean Café', category: 'cafe', x: 100, y: -150, hours: daily(h(8), h(20)) },
    { name: 'Lamp Bistro', category: 'restaurant', x: -100, y: 250, hours: daily(h(11), h(23)) },
    { name: 'Fork Diner', category: 'restaurant', x: 300, y: 300, hours: daily(h(11), h(23)) },
    { name: 'Stone Church', category: 'church', x: -250, y: -50, signals: { heritage: true } },
  ];
}

describe('replanRestOfDay', () => {
  const pack = fixturePack(town());
  const request: PlanRequest = {
    days: 1,
    firstWeekday: 2,
    preferences: { ...DEFAULT_PREFERENCES, interests: { history: 2, parks: 1, viewpoints: 1 } },
  };
  const plan = solvePlan(pack, request);
  const day = at(plan.days, 0);
  // Just after the third stop starts: the first three are done or under way.
  const now = at(day.stops, 2).start + 1;
  const past = day.stops.slice(0, 3);

  it('keeps what is done or under way, and plans the rest from now on', () => {
    for (const adjust of ['tired', 'rain'] as const) {
      const next = replanRestOfDay(pack, request, plan, 0, { now, adjust });
      const stops = at(next.days, 0).stops;
      expect(stops.slice(0, 3)).toEqual(past);
      for (const stop of stops.slice(3)) expect(stop.start).toBeGreaterThanOrEqual(now);
      expect(checkPlan(pack, request, next)).toEqual([]);
    }
  });

  it("when it's raining, plans only indoor places", () => {
    const next = replanRestOfDay(pack, request, plan, 0, { now, adjust: 'rain' });
    const added = at(next.days, 0).stops.slice(3);
    expect(added.length).toBeGreaterThan(0);
    for (const stop of added) expect(INDOOR.has(stop.category)).toBe(true);
  });

  it('when tired, plans fewer stops and only short walks', () => {
    const before = day.stops.slice(3).filter((s) => s.role === 'visit').length;
    const next = replanRestOfDay(pack, request, plan, 0, { now, adjust: 'tired' });
    const added = at(next.days, 0).stops.slice(3);
    expect(added.filter((s) => s.role === 'visit').length).toBeLessThan(Math.max(before, 1));
    for (const stop of added) {
      expect(stop.walkMinutesFromPrevious).toBeLessThanOrEqual(TIRED_MAX_WALK_MINUTES);
    }
  });

  it('a tired traveler still gets dinner', () => {
    expect(day.stops.some((s) => s.role === 'dinner')).toBe(true);
    // Late in the afternoon, when little time is left: halving it all would leave no dinner.
    const dinner = day.stops.findIndex((s) => s.role === 'dinner');
    const late = at(day.stops, dinner - 1).start + 1;
    const next = replanRestOfDay(pack, request, plan, 0, { now: late, adjust: 'tired' });
    expect(at(next.days, 0).stops.some((s) => s.role === 'dinner')).toBe(true);
  });

  it('walks from the last stop, and never repeats a meal already eaten', () => {
    const afterLunch = at(day.stops, day.stops.findIndex((s) => s.role === 'lunch') + 1).start;
    const next = replanRestOfDay(pack, request, plan, 0, { now: afterLunch + 1, adjust: 'rain' });
    const stops = at(next.days, 0).stops;
    expect(stops.filter((s) => s.role === 'lunch')).toHaveLength(1);
    expect(checkPlan(pack, request, next)).toEqual([]);
    const kept = stops.findIndex((s) => s.start > afterLunch + 1);
    if (kept > 0) expect(at(stops, kept).why).toContain(`walk from ${at(stops, kept - 1).name}`);
  });

  it('after the day is over, keeps the day as it was lived', () => {
    const late = h(23, 30);
    const next = replanRestOfDay(pack, request, plan, 0, { now: late, adjust: 'tired' });
    expect(at(next.days, 0).stops).toEqual(day.stops);
  });

  it('finds somewhere for dinner even among many better-scoring sights', () => {
    // A hundred heritage sights outscore the two diners, which must still be found for meals.
    const sights: FixturePlace[] = Array.from({ length: 100 }, (_, k) => ({
      name: `Sight ${k}`,
      category: 'historic',
      x: (k % 10) * 60,
      y: Math.floor(k / 10) * 60,
      signals: { heritage: true, wikipedia: true },
    }));
    const busy = fixturePack([
      ...sights,
      { name: 'Noon Diner', category: 'restaurant', x: 300, y: 300, hours: daily(h(11), h(23)) },
      { name: 'Late Diner', category: 'restaurant', x: 360, y: 300, hours: daily(h(11), h(23)) },
    ]);
    const req: PlanRequest = {
      ...request,
      preferences: { ...request.preferences, pace: 'packed' },
    };
    const full = solvePlan(busy, req);
    const next = replanRestOfDay(busy, req, full, 0, { now: h(16), adjust: 'tired' });
    expect(at(next.days, 0).stops.some((s) => s.role === 'dinner')).toBe(true);
    expect(checkPlan(busy, req, next)).toEqual([]);
  });
});
