import { describe, expect, it } from 'vitest';
import type { Weekday } from '../pack/types';
import { DEFAULT_PREFERENCES, type Preferences } from '../scoring/preferences';
import { daily, fixturePack, h, seededRandom, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { REPEAT_CATEGORY_PENALTY } from './buildDay';
import { checkPlan } from './check';
import { CANDIDATES_PER_DAY, solvePlan, type PlanRequest } from './solve';

const CATEGORIES = [
  'museum',
  'gallery',
  'viewpoint',
  'park',
  'castle',
  'church',
  'cafe',
  'restaurant',
  'bookshop',
  'market',
  'monument',
  'bar',
] as const;

/**
 * A synthetic city: `n` places scattered over ~6 × 5 km around a denser centre, with a mix of
 * listed, unknown and closed-on-Monday hours. Fictional, for tests only.
 */
function syntheticCity(n: number, seed = 1): FixturePlace[] {
  const random = seededRandom(seed);
  return Array.from({ length: n }, (_, i) => {
    const category = at(CATEGORIES, Math.floor(random() * CATEGORIES.length));
    const spread = random() < 0.5 ? 1200 : 3000;
    const roll = random();
    const hours =
      roll < 0.15
        ? null
        : roll < 0.3
          ? ([1, 2, 3, 4, 5, 6] as const).map((d) => [d, h(10), h(18)] as const) // closed Mondays
          : category === 'bar'
            ? daily(h(17), h(26))
            : daily(h(9), h(21));
    return {
      name: `${category} ${i}`,
      category,
      x: (random() * 2 - 1) * spread,
      y: (random() * 2 - 1) * spread * 0.8,
      hours: category === 'park' || category === 'viewpoint' ? null : hours,
      chain: random() < 0.1,
      signals: { wikipedia: random() < 0.1, website: random() < 0.5 },
    };
  });
}

const request = (r: Partial<PlanRequest> & { prefs?: Partial<Preferences> } = {}): PlanRequest => ({
  days: 3,
  firstWeekday: 0,
  ...r,
  preferences: { ...DEFAULT_PREFERENCES, ...r.prefs },
});

describe('solvePlan', () => {
  const pack = fixturePack(syntheticCity(600));

  it('produces a feasible plan for every pace', () => {
    for (const pace of ['relaxed', 'normal', 'packed'] as const) {
      const req = request({ days: 4, prefs: { pace } });
      const plan = solvePlan(pack, req);
      expect(checkPlan(pack, req, plan)).toEqual([]);
      expect(plan.days).toHaveLength(4);
      for (const day of plan.days) expect(day.stops.length).toBeGreaterThan(2);
    }
  });

  it('explains every stop', () => {
    const plan = solvePlan(pack, request({ days: 2, prefs: { interests: { cafes: 2 } } }));
    for (const day of plan.days) {
      day.stops.forEach((stop, i) => {
        expect(stop.why).toMatch(
          /^(Pinned by you\. )?((Breakfast|Lunch|Dinner)\. )?Picked because: /,
        );
        expect(stop.why).toContain(i === 0 ? 'first stop of the day' : 'min walk from');
      });
    }
  });

  it('gives each day the right weekday', () => {
    const plan = solvePlan(pack, request({ days: 3, firstWeekday: 5 }));
    expect(plan.days.map((d) => d.weekday)).toEqual([5, 6, 0]);
  });

  it('never plans a place twice', () => {
    const plan = solvePlan(pack, request({ days: 5 }));
    const places = plan.days.flatMap((d) => d.stops.map((s) => s.place));
    expect(new Set(places).size).toBe(places.length);
  });

  it('plans lunch every day when food places exist', () => {
    const plan = solvePlan(pack, request({ days: 3 }));
    for (const day of plan.days) expect(day.stops.map((s) => s.role)).toContain('lunch');
  });

  it('plans lunch even when many sights outscore every food place', () => {
    const city = fixturePack([
      ...Array.from({ length: CANDIDATES_PER_DAY + 30 }, (_, i) => ({
        name: `Museum ${i}`,
        category: 'museum' as const,
        x: (i % 15) * 60,
        y: Math.floor(i / 15) * 60,
        hours: daily(h(9), h(21)),
        signals: { wikipedia: true },
      })),
      { name: 'Canteen', category: 'restaurant', x: 300, y: 300, hours: daily(h(11), h(22)) },
    ]);
    const plan = solvePlan(city, request({ days: 1 }));
    expect(plan.days[0]?.stops.find((s) => s.role === 'lunch')?.name).toBe('Canteen');
  });

  it('plans one stop for places that share a Wikipedia article, however far apart', () => {
    const city = fixturePack([
      { name: 'Long Bridge', category: 'attraction', x: 0, y: 0, mustSee: true, wikipedia: 'LB' },
      // OSM's centre of a sprawling relation can land kilometres away.
      { name: 'Long Bridge', category: 'attraction', x: 0, y: -9000, wikipedia: 'LB' },
      { name: 'Hus', category: 'memorial', x: 400, y: 0, wikipedia: 'Hus Memorial' },
      { name: 'Hus Monument', category: 'memorial', x: 402, y: 0, wikipedia: 'Hus Memorial' },
      { name: 'Park', category: 'park', x: 100, y: 100 },
    ]);
    const plan = solvePlan(city, request({ days: 2, prefs: { pace: 'packed' } }));
    const places = plan.days.flatMap((d) => d.stops).map((s) => s.place);
    expect(places).not.toContain(1);
    expect(places.filter((p) => p === 2 || p === 3).length).toBeLessThanOrEqual(1);
  });

  it('plans one stop for a place the pack maps several times nearby', () => {
    const city = fixturePack([
      ...[0, 150, 300].map((x) => ({
        name: 'Long Bridge',
        category: 'attraction' as const,
        x,
        y: 0,
        signals: { wikipedia: true },
      })),
      { name: 'Long Bridge', category: 'attraction', x: 5000, y: 0, signals: { wikipedia: true } },
      { name: 'Park', category: 'park', x: 100, y: 100 },
    ]);
    const plan = solvePlan(city, request({ days: 1 }));
    const bridges = plan.days.flatMap((d) => d.stops).filter((s) => s.name === 'Long Bridge');
    expect(bridges.filter((s) => s.place < 3)).toHaveLength(1);
  });

  it('keeps each stop score equal to its factors, and the day score to its stops', () => {
    const plan = solvePlan(pack, request({ days: 2 }));
    for (const day of plan.days) {
      for (const stop of day.stops) {
        expect(stop.score).toBeCloseTo(
          stop.factors.reduce((s, f) => s + f.points, 0),
          9,
        );
      }
      expect(day.score).toBeCloseTo(
        day.stops.reduce((s, x) => s + x.score, 0),
        9,
      );
    }
  });

  it('shows the repeat-category penalty on later visits of a category that day', () => {
    const plan = solvePlan(pack, request({ days: 2, prefs: { interests: { museums: 3 } } }));
    for (const day of plan.days) {
      const visits = day.stops.filter((s) => s.role === 'visit');
      visits.forEach((stop, i) => {
        const earlier = visits.slice(0, i).filter((s) => s.category === stop.category).length;
        const penalty = stop.factors.find((f) => f.kind === 'repeatCategory');
        expect(penalty?.points ?? 0).toBeCloseTo(-REPEAT_CATEGORY_PENALTY * earlier, 9);
      });
    }
  });

  it('follows interests', () => {
    const plain = solvePlan(pack, request({ days: 3 }));
    const bookish = solvePlan(pack, request({ days: 3, prefs: { interests: { bookshops: 3 } } }));
    const count = (p: typeof plain) =>
      p.days.flatMap((d) => d.stops).filter((s) => s.category === 'bookshop').length;
    expect(count(bookish)).toBeGreaterThan(count(plain));
  });

  it('plans no chains when "no chains" is on', () => {
    const req = request({ days: 3, prefs: { noChains: true } });
    const plan = solvePlan(pack, req);
    const chains = plan.days.flatMap((d) => d.stops).filter((s) => pack.places[s.place]?.chain);
    expect(
      chains.filter((s) => ['cafe', 'restaurant', 'bar', 'bookshop'].includes(s.category)),
    ).toEqual([]);
  });

  it('never plans excluded places', () => {
    const first = solvePlan(pack, request({ days: 2 }));
    const removed = first.days.flatMap((d) => d.stops.map((s) => s.place));
    const req = request({ days: 2, exclude: removed });
    const second = solvePlan(pack, req);
    expect(checkPlan(pack, req, second)).toEqual([]);
    expect(second.days.flatMap((d) => d.stops).some((s) => removed.includes(s.place))).toBe(false);
  });

  it('puts pinned places on their day', () => {
    const pins = [
      { place: 3, dayIndex: 0 },
      { place: 400, dayIndex: 2 },
    ];
    const req = request({ days: 3, pins });
    const plan = solvePlan(pack, req);
    expect(checkPlan(pack, req, plan)).toEqual([]);
    for (const pin of pins) {
      const onDay = plan.days[pin.dayIndex]?.stops.some((s) => s.place === pin.place && s.pinned);
      const warned = plan.warnings.some((w) => w.place === pin.place);
      expect(onDay || warned).toBe(true);
    }
  });

  it('plans every picked must-see, close picks on one day, without marking them pinned', () => {
    // Low scorers on purpose: only the pick brings them in.
    const picks = [5, 17, 230, 451];
    const req = request({ days: 3, mustInclude: picks, prefs: { pace: 'normal' } });
    const plan = solvePlan(pack, req);
    expect(checkPlan(pack, req, plan)).toEqual([]);
    for (const place of picks) {
      const stop = plan.days.flatMap((d) => d.stops).find((s) => s.place === place);
      const warned = plan.warnings.some((w) => w.place === place);
      expect(stop !== undefined || warned).toBe(true);
      if (stop) expect(stop.pinned).toBe(false);
    }
  });

  it('keeps the user pin when a must-see pick is also pinned', () => {
    const req = request({ days: 3, pins: [{ place: 5, dayIndex: 2 }], mustInclude: [5] });
    const plan = solvePlan(pack, req);
    const stop = plan.days[2]?.stops.find((s) => s.place === 5);
    expect(stop === undefined ? plan.warnings.length > 0 : stop.pinned).toBe(true);
  });

  it('feeds a day near a pin that lies outside its area', () => {
    // The day's sights are around x = 0; the only café is next to a pin 3.5 km east, beyond
    // the area's radius.
    const sights: FixturePlace[] = Array.from({ length: 30 }, (_, i) => ({
      name: `Sight ${i}`,
      category: 'museum',
      x: (i % 6) * 120,
      y: Math.floor(i / 6) * 120,
      hours: daily(h(10), h(18)),
    }));
    const city = fixturePack([
      { name: 'Far Gallery', category: 'gallery', x: 3500, y: 0, hours: daily(h(10), h(18)) },
      { name: 'Halfway Park', category: 'park', x: 1800, y: 0 },
      { name: 'Corner Café', category: 'cafe', x: 3550, y: 50, hours: daily(h(8), h(18)) },
      ...sights,
    ]);
    const pins = [
      { place: 0, dayIndex: 0 },
      { place: 1, dayIndex: 0 },
    ];
    const req = request({ days: 1, pins, prefs: { pace: 'packed' } });
    const plan = solvePlan(city, req);
    expect(checkPlan(city, req, plan)).toEqual([]);
    expect(plan.days[0]?.stops.some((s) => s.place === 2 && s.role !== 'visit')).toBe(true);
  });

  it('warns about a pin that cannot fit its day', () => {
    const tiny = fixturePack([
      { name: 'Tuesday Museum', category: 'museum', x: 0, y: 0, hours: [[1, h(10), h(18)]] },
      { name: 'Park', category: 'park', x: 100, y: 0 },
    ]);
    const req = request({ days: 1, firstWeekday: 0, pins: [{ place: 0, dayIndex: 0 }] });
    const plan = solvePlan(tiny, req);
    expect(plan.warnings).toEqual([{ kind: 'pinUnplaced', place: 0, dayIndex: 0 }]);
    expect(checkPlan(tiny, req, plan)).toEqual([]);
  });

  it('warns about a pin for a day outside the trip', () => {
    const plan = solvePlan(pack, request({ days: 2, pins: [{ place: 3, dayIndex: 5 }] }));
    expect(plan.warnings).toEqual([{ kind: 'pinInvalid', place: 3, dayIndex: 5 }]);
  });

  it('schedules a museum closed on Mondays on another day', () => {
    const city = fixturePack([
      {
        name: 'Grand Museum',
        category: 'museum',
        x: 0,
        y: 0,
        hours: ([1, 2, 3, 4, 5, 6] as const).map((d) => [d, h(10), h(18)] as const),
        signals: { wikipedia: true },
      },
      { name: 'Park', category: 'park', x: 100, y: 0 },
      { name: 'Far Park', category: 'park', x: 4000, y: 0 },
      { name: 'Far Lookout', category: 'viewpoint', x: 4100, y: 0 },
    ]);
    const plan = solvePlan(city, request({ days: 2, firstWeekday: 0 }));
    const museumDay = plan.days.find((d) => d.stops.some((s) => s.name === 'Grand Museum'));
    expect(museumDay?.weekday).toBe(1);
  });

  it('works on an empty pack area without throwing', () => {
    const tiny = fixturePack([{ name: 'Park', category: 'park', x: 0, y: 0 }]);
    const plan = solvePlan(tiny, request({ days: 3 }));
    expect(plan.days).toHaveLength(3);
    expect(plan.days.flatMap((d) => d.stops)).toHaveLength(1);
  });

  it('rejects a trip with no days', () => {
    expect(() => solvePlan(pack, request({ days: 0 }))).toThrow(RangeError);
  });

  it('is deterministic', () => {
    const req = request({ days: 3, prefs: { interests: { parks: 2 } } });
    expect(solvePlan(pack, req)).toEqual(solvePlan(pack, req));
  });

  it('plans 5 days of a 5,000-place city in under a second', () => {
    const big = fixturePack(syntheticCity(5000, 7));
    const req = request({
      days: 5,
      firstWeekday: 3 as Weekday,
      prefs: { interests: { museums: 2, cafes: 1 } },
    });
    const started = Date.now();
    const plan = solvePlan(big, req);
    const elapsed = Date.now() - started;
    expect(checkPlan(big, req, plan)).toEqual([]);
    expect(elapsed).toBeLessThan(1000);
  });
});
