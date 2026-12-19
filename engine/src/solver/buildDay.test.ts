import { describe, expect, it } from 'vitest';
import { createWalkMinutes } from '../pack/walking';
import { DEFAULT_PREFERENCES, type Pace, type Preferences } from '../scoring/preferences';
import { scorePlace } from '../scoring/score';
import { daily, fixturePack, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { buildDay, IDLE_COST_PER_MINUTE, IDLE_FREE_MINUTES, routeValue } from './buildDay';
import { PACES } from './rules';
import { scheduleDay, type DayContext } from './schedule';

function setup(places: FixturePlace[], prefs: Partial<Preferences> = {}, pace: Pace = 'normal') {
  const pack = fixturePack(places);
  const preferences = { ...DEFAULT_PREFERENCES, ...prefs };
  const ctx: DayContext = {
    pack,
    weekday: 0,
    pace: PACES[pace],
    walkMinutes: createWalkMinutes(pack),
  };
  const scores = pack.places.map((p) => scorePlace(p, preferences));
  const all = pack.places.map((_, i) => i);
  return { ctx, scores, all };
}

const allDay = daily(0, h(24));
/** Outdoor categories, always open when hours are unknown. */
const SIGHTS = ['park', 'viewpoint', 'monument', 'historic', 'castle', 'attraction'] as const;
const names = (ctx: DayContext, route: readonly { place: number }[]) =>
  route.map((s) => ctx.pack.places[s.place]?.name);

describe('routeValue', () => {
  it('charges long waits between stops on a busy day, not a late first start', () => {
    const { ctx, scores } = setup([
      { name: 'Museum', category: 'museum', x: 0, y: 0, hours: allDay },
      { name: 'Show', category: 'theatre', x: 0, y: 0, hours: allDay },
    ]);
    const route = [
      { place: 0, role: 'visit' as const, pinned: false },
      { place: 1, role: 'visit' as const, pinned: false },
    ];
    const scheduled = (start0: number, start1: number) => ({
      walkMinutes: 0,
      visitMinutes: 0,
      homeMinutes: 0,
      stops: [
        {
          ...at(route, 0),
          arrive: h(9),
          start: start0,
          end: start0 + 60,
          walkMinutes: 0,
          closes: h(24),
          hoursAssumed: false,
        },
        {
          ...at(route, 1),
          arrive: start0 + 60,
          start: start1,
          end: start1 + 60,
          walkMinutes: 0,
          closes: h(24),
          hoursAssumed: false,
        },
      ],
    });
    const tight = routeValue({ ctx, scores }, route, scheduled(h(10), h(11)));
    const waiting = routeValue({ ctx, scores }, route, scheduled(h(10), h(14)));
    const lateStart = routeValue({ ctx, scores }, route, scheduled(h(13), h(14)));
    expect(tight - waiting).toBeCloseTo(IDLE_COST_PER_MINUTE * (180 - IDLE_FREE_MINUTES));
    expect(lateStart).toBeCloseTo(tight);
  });
});

describe('buildDay', () => {
  it('fills a day with nearby places within the pace budget', () => {
    const places: FixturePlace[] = Array.from({ length: 12 }, (_, i) => ({
      name: `Spot ${i}`,
      category: at(SIGHTS, i % SIGHTS.length),
      x: i * 200,
      y: 0,
    }));
    const { ctx, scores, all } = setup(places);
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(day.route.length).toBeGreaterThan(3);
    expect(day.route.length).toBeLessThanOrEqual(PACES.normal.maxStops);
    expect(day.schedule.walkMinutes + day.schedule.visitMinutes).toBeLessThanOrEqual(
      PACES.normal.budgetMinutes,
    );
  });

  it('plans at most one show a night, even for a theatre lover', () => {
    const places: FixturePlace[] = Array.from({ length: 4 }, (_, i) => ({
      name: `Theatre ${i}`,
      category: 'theatre',
      x: i * 100,
      y: 0,
      hours: daily(h(17), h(23)),
    }));
    const { ctx, scores, all } = setup(places, { interests: { nightlife: 3 } });
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(day.route.filter((s) => s.role === 'visit')).toHaveLength(1);
  });

  it('respects max stops per pace', () => {
    const places: FixturePlace[] = Array.from({ length: 12 }, (_, i) => ({
      name: `Spot ${i}`,
      category: at(SIGHTS, i % SIGHTS.length),
      x: i * 50,
      y: 0,
    }));
    const { ctx, scores, all } = setup(places, {}, 'relaxed');
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(day.route.filter((s) => s.role === 'visit')).toHaveLength(PACES.relaxed.maxStops);
  });

  it('prefers what the user is into', () => {
    const places: FixturePlace[] = [
      { name: 'Books', category: 'bookshop', x: 0, y: 0, hours: allDay },
      ...Array.from({ length: 8 }, (_, i) => ({
        name: `Memorial ${i}`,
        category: 'memorial' as const,
        x: 100 + i * 20,
        y: 0,
      })),
    ];
    const { ctx, scores, all } = setup(places, { interests: { bookshops: 3 } }, 'relaxed');
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(names(ctx, day.route)).toContain('Books');
  });

  it('plans lunch and dinner at food places, and restaurants only as meals', () => {
    const places: FixturePlace[] = [
      { name: 'Bistro', category: 'restaurant', x: 0, y: 0, hours: daily(h(11), h(23)) },
      { name: 'Tavern', category: 'restaurant', x: 50, y: 0, hours: daily(h(11), h(23)) },
      { name: 'Diner', category: 'restaurant', x: 80, y: 0, hours: daily(h(11), h(23)) },
      ...Array.from({ length: 8 }, (_, i) => ({
        name: `Park ${i}`,
        category: 'park' as const,
        x: i * 100,
        y: 100,
        hours: allDay,
      })),
    ];
    const { ctx, scores, all } = setup(places);
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    const roles = day.route.map((s) => s.role);
    expect(roles).toContain('lunch');
    expect(roles).toContain('dinner');
    for (const stop of day.route) {
      if (ctx.pack.places[stop.place]?.category === 'restaurant') {
        expect(stop.role).not.toBe('visit');
      }
    }
    const lunch = day.schedule.stops.find((s) => s.role === 'lunch');
    expect(lunch?.start).toBeGreaterThanOrEqual(h(12));
    expect(lunch?.start).toBeLessThanOrEqual(h(14));
  });

  it('mixes categories instead of repeating one', () => {
    const places: FixturePlace[] = [
      ...Array.from({ length: 6 }, (_, i) => ({
        name: `Gallery ${i}`,
        category: 'gallery' as const,
        x: i * 30,
        y: 0,
        hours: allDay,
      })),
      { name: 'Garden', category: 'park', x: 0, y: 60, hours: allDay },
      { name: 'Lookout', category: 'viewpoint', x: 30, y: 60 },
    ];
    const { ctx, scores, all } = setup(places, {}, 'relaxed');
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(names(ctx, day.route)).toEqual(expect.arrayContaining(['Garden', 'Lookout']));
  });

  it('always includes a pinned stop, even a low-scoring one', () => {
    const places: FixturePlace[] = [
      { name: 'Plain Plaque', category: 'memorial', x: 400, y: 0 },
      ...Array.from({ length: 10 }, (_, i) => ({
        name: `Castle ${i}`,
        category: 'castle' as const,
        x: i * 40,
        y: 0,
      })),
    ];
    const { ctx, scores, all } = setup(places, {}, 'relaxed');
    const day = buildDay({ ctx, scores, candidates: all, pins: [0] });
    expect(day.route.find((s) => s.place === 0)).toMatchObject({ pinned: true });
    expect(day.unplacedPins).toEqual([]);
  });

  it('reports a pin that cannot fit that day', () => {
    const places: FixturePlace[] = [
      { name: 'Tuesday Only', category: 'museum', x: 0, y: 0, hours: [[1, h(10), h(18)]] },
      { name: 'Park', category: 'park', x: 0, y: 0, hours: allDay },
    ];
    const { ctx, scores, all } = setup(places);
    const day = buildDay({ ctx, scores, candidates: all, pins: [0] });
    expect(day.unplacedPins).toEqual([0]);
    expect(day.route.map((s) => s.place)).not.toContain(0);
  });

  it('only uses the candidates it is given', () => {
    const places: FixturePlace[] = Array.from({ length: 6 }, (_, i) => ({
      name: `Park ${i}`,
      category: 'park' as const,
      x: i * 100,
      y: 0,
      hours: allDay,
    }));
    const { ctx, scores } = setup(places);
    const day = buildDay({ ctx, scores, candidates: [1, 3], pins: [] });
    expect(day.route.map((s) => s.place).sort()).toEqual([1, 3]);
  });

  it('skips places with a non-positive score', () => {
    const places: FixturePlace[] = [
      { name: 'Chain Cafe', category: 'cafe', x: 0, y: 0, chain: true, hours: allDay },
      { name: 'Park', category: 'park', x: 0, y: 0, hours: allDay },
    ];
    const { ctx, scores, all } = setup(places, { noChains: true });
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(names(ctx, day.route)).toEqual(['Park']);
  });

  it('orders stops to keep walking short', () => {
    // Three sights on a line; visiting them out of order would double back.
    const places: FixturePlace[] = [
      { name: 'West', category: 'park', x: 0, y: 0, hours: allDay },
      { name: 'East', category: 'viewpoint', x: 2000, y: 0 },
      { name: 'Middle', category: 'castle', x: 1000, y: 0 },
    ];
    const { ctx, scores, all } = setup(places);
    const day = buildDay({ ctx, scores, candidates: all, pins: [] });
    const order = names(ctx, day.route);
    expect(order[1]).toBe('Middle');
  });

  it('is deterministic', () => {
    const places: FixturePlace[] = Array.from({ length: 20 }, (_, i) => ({
      name: `Spot ${i}`,
      category: at(['park', 'museum', 'cafe', 'viewpoint'] as const, i % 4),
      x: (i * 137) % 900,
      y: (i * 251) % 700,
    }));
    const { ctx, scores, all } = setup(places);
    const a = buildDay({ ctx, scores, candidates: all, pins: [] });
    const b = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(a.route).toEqual(b.route);
  });
});

describe('must-see headliners', () => {
  it('gives a must-see a slot when well-known stops use up the time', () => {
    const quick: FixturePlace[] = Array.from({ length: 14 }, (_, i) => ({
      name: `Quick ${i}`,
      category: 'church',
      x: i * 20,
      y: 0,
      hours: allDay,
      signals: { wikipedia: true, website: true },
    }));
    const { ctx, scores, all } = setup([
      ...quick,
      { name: 'Big Museum', category: 'museum', x: 100, y: 0, hours: allDay, mustSee: true },
    ]);
    const built = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(names(ctx, built.route)).toContain('Big Museum');
  });

  it('lets a second must-see of the same kind in when it is about as famous', () => {
    const { ctx, scores, all } = setup([
      { name: 'Met', category: 'museum', x: 0, y: 0, hours: allDay, mustSee: true },
      { name: 'Guggenheim', category: 'museum', x: 100, y: 0, hours: allDay, mustSee: true },
    ]);
    const built = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(names(ctx, built.route).sort()).toEqual(['Guggenheim', 'Met']);
  });

  it('skips a must-see that is closed that day', () => {
    const { ctx, scores, all } = setup([
      { name: 'Closed Museum', category: 'museum', x: 0, y: 0, hours: [], mustSee: true },
      { name: 'Park', category: 'park', x: 0, y: 0, hours: allDay },
    ]);
    const built = buildDay({ ctx, scores, candidates: all, pins: [] });
    expect(names(ctx, built.route)).toEqual(['Park']);
  });
});

describe('routeValue', () => {
  it('prefers a day that ends earlier, all else equal', () => {
    const places: FixturePlace[] = [
      { name: 'Early', category: 'park', x: 0, y: 0, hours: daily(h(9), h(12)) },
      { name: 'Late', category: 'park', x: 0, y: 0, hours: daily(h(20), h(22)) },
    ];
    const { ctx, scores } = setup(places);
    const early = [{ place: 0, role: 'visit' as const, pinned: false }];
    const late = [{ place: 1, role: 'visit' as const, pinned: false }];
    const value = (route: typeof early) => {
      const schedule = scheduleDay(route, ctx);
      if (!schedule) throw new Error('expected a feasible schedule');
      return routeValue({ ctx, scores }, route, schedule);
    };
    expect(value(early)).toBeGreaterThan(value(late));
  });
});
