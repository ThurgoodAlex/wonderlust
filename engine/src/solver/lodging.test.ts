import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../scoring/preferences';
import { daily, fixturePack, fixturePlace, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { checkPlan } from './check';
import { homeLeg, legBetween, TRANSIT_MINUTES_PER_KM, TRANSIT_OVERHEAD_MINUTES } from './lodging';
import { replanDay } from './replan';
import { replanRestOfDay } from './restOfDay';
import { PACES } from './rules';
import { solvePlan, type PlanRequest } from './solve';

/** Two districts 4 km apart, west and east, each with sights and food. Fictional. */
function city(): FixturePlace[] {
  const district = (x: number, tag: string): FixturePlace[] => [
    { name: `${tag} Museum`, category: 'museum', x, y: 0, hours: daily(h(9), h(18)) },
    { name: `${tag} Gallery`, category: 'gallery', x: x + 250, y: 0, hours: daily(h(10), h(18)) },
    { name: `${tag} Park`, category: 'park', x, y: 400 },
    { name: `${tag} Lookout`, category: 'viewpoint', x: x + 400, y: 500 },
    { name: `${tag} Wall`, category: 'historic', x: x - 300, y: 200 },
    { name: `${tag} Statue`, category: 'monument', x: x + 200, y: -300 },
    { name: `${tag} Café`, category: 'cafe', x: x + 100, y: -150, hours: daily(h(8), h(20)) },
    {
      name: `${tag} Bistro`,
      category: 'restaurant',
      x: x - 100,
      y: 250,
      hours: daily(h(11), h(23)),
    },
    {
      name: `${tag} Diner`,
      category: 'restaurant',
      x: x + 300,
      y: 300,
      hours: daily(h(11), h(23)),
    },
    { name: `${tag} Church`, category: 'church', x: x - 250, y: -50, signals: { heritage: true } },
  ];
  return [...district(-2000, 'West'), ...district(2000, 'East')];
}

const pack = fixturePack(city());
const point = (x: number, y: number) => {
  const p = fixturePlace({ name: 'Point', category: 'historic', x, y }, 0);
  return { lat: p.lat, lng: p.lng };
};
const WEST_HOTEL = point(-2050, 100);
const EAST_HOTEL = point(2050, 100);
const base: PlanRequest = {
  days: 1,
  firstWeekday: 2,
  preferences: { ...DEFAULT_PREFERENCES, interests: { history: 2, museums: 2, parks: 1 } },
};
const side = (place: number) => at(pack.places, place).name.split(' ')[0];

describe('homeLeg', () => {
  it('walks when the place is within the pace’s longest walk', () => {
    const museum = pack.places.findIndex((p) => p.name === 'West Museum');
    const leg = homeLeg(pack, WEST_HOTEL, museum, 20);
    expect(leg.mode).toBe('walk');
    expect(leg.minutes).toBeLessThan(5);
  });

  it('rides across town, estimated from the distance', () => {
    const museum = pack.places.findIndex((p) => p.name === 'East Museum');
    const leg = homeLeg(pack, WEST_HOTEL, museum, 20);
    expect(leg.mode).toBe('transit');
    // About 4 km: a ride of 10 + 3 × 4 minutes, much quicker than the hour's walk.
    expect(leg.minutes).toBeCloseTo(TRANSIT_OVERHEAD_MINUTES + TRANSIT_MINUTES_PER_KM * 4.05, 0);
  });

  it('never makes a ride slower than walking', () => {
    const leg = legBetween(pack.walking, WEST_HOTEL, point(-1900, 100), 0);
    expect(leg.mode).toBe('transit');
    expect(leg.minutes).toBeLessThan(5);
  });
});

describe('planning around the lodging', () => {
  it('leaves from the lodging and comes back to it, and the times add up', () => {
    const request: PlanRequest = { ...base, days: 2, lodging: WEST_HOTEL };
    const plan = solvePlan(pack, request);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    for (const day of plan.days) {
      const first = at(day.stops, 0);
      const last = at(day.stops, day.stops.length - 1);
      expect(day.fromHome).toBeDefined();
      expect(day.toHome).toBeDefined();
      expect(day.fromHome?.leave).toBeGreaterThanOrEqual(PACES.normal.dayStart);
      expect((day.fromHome?.leave ?? 0) + (day.fromHome?.minutes ?? 0)).toBeCloseTo(first.arrive);
      expect(day.toHome?.arrive).toBeCloseTo(last.end + (day.toHome?.minutes ?? 0));
    }
  });

  it('plans a short stay near where the traveler sleeps', () => {
    for (const [hotel, tag] of [
      [WEST_HOTEL, 'West'],
      [EAST_HOTEL, 'East'],
    ] as const) {
      const plan = solvePlan(pack, { ...base, lodging: hotel });
      const stops = at(plan.days, 0).stops;
      expect(stops.length).toBeGreaterThan(2);
      expect(stops.every((s) => side(s.place) === tag)).toBe(true);
      expect(at(plan.days, 0).fromHome?.mode).toBe('walk');
    }
  });

  it('rides to a day across town instead of refusing the long walk', () => {
    // Pinned to the far district: the day still happens, with a ride each way.
    const museum = pack.places.findIndex((p) => p.name === 'East Museum');
    const request: PlanRequest = {
      ...base,
      lodging: WEST_HOTEL,
      pins: [{ place: museum, dayIndex: 0 }],
    };
    const plan = solvePlan(pack, request);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    const day = at(plan.days, 0);
    expect(day.stops.some((s) => s.place === museum)).toBe(true);
    expect(day.fromHome?.mode).toBe('transit');
  });

  it('plans without a lodging just as before', () => {
    const plan = solvePlan(pack, base);
    expect(at(plan.days, 0).fromHome).toBeUndefined();
    expect(at(plan.days, 0).toHome).toBeUndefined();
  });

  it('leaves the lodging for the station on a departure morning', () => {
    const station = point(-2100, -100);
    const request: PlanRequest = {
      ...base,
      lodging: EAST_HOTEL,
      windows: { 0: { dayEnd: h(13), endAt: station } },
    };
    const plan = solvePlan(pack, request);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    const day = at(plan.days, 0);
    expect(day.fromHome).toBeDefined();
    // The day ends at the train, not back at the lodging.
    expect(day.toHome).toBeUndefined();
  });

  it('keeps the lodging when one day is planned again', () => {
    const request: PlanRequest = { ...base, days: 2, lodging: WEST_HOTEL };
    const plan = solvePlan(pack, request);
    const again = replanDay(pack, request, plan, 1);
    expect(checkPlan(pack, request, again)).toEqual([]);
    expect(at(again.days, 1).toHome).toBeDefined();
  });

  it('still heads home after the rest of the day is planned again', () => {
    const request: PlanRequest = { ...base, lodging: WEST_HOTEL };
    const plan = solvePlan(pack, request);
    const day = at(plan.days, 0);
    const midday = at(day.stops, 1).start + 1;
    const later = replanRestOfDay(pack, request, plan, 0, { now: midday, adjust: 'tired' });
    expect(checkPlan(pack, request, later)).toEqual([]);
    const after = at(later.days, 0);
    expect(after.fromHome).toEqual(day.fromHome);
    const last = at(after.stops, after.stops.length - 1);
    expect(after.toHome?.arrive).toBeCloseTo(last.end + (after.toHome?.minutes ?? 0));
  });
});
