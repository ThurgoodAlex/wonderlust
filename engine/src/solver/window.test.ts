import { describe, expect, it } from 'vitest';
import { walkMinutesFromPoint } from '../pack/walking';
import { DEFAULT_PREFERENCES } from '../scoring/preferences';
import { daily, fixturePack, fixturePlace, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { checkPlan } from './check';
import { replanDay } from './replan';
import { replanRestOfDay } from './restOfDay';
import { solvePlan, type PlanRequest } from './solve';

/**
 * Two districts 4 km apart: a station quarter in the west and an old town in the east, so a day
 * that must start or end at the station can be told apart from one that ignores it. Fictional.
 */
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
/** A station in the west district, as a point: stations aren't plannable places. */
const STATION = (() => {
  const p = fixturePlace({ name: 'Station', category: 'historic', x: -2100, y: 100 }, 0);
  return { lat: p.lat, lng: p.lng };
})();
const base: PlanRequest = {
  days: 2,
  firstWeekday: 2,
  preferences: { ...DEFAULT_PREFERENCES, interests: { history: 2, museums: 2, parks: 1 } },
};
const isWest = (place: number) => at(pack.places, place).name.startsWith('West');

describe('day windows', () => {
  it('keeps a windowed day inside its hours, budget and stop count', () => {
    const request: PlanRequest = {
      ...base,
      windows: { 1: { dayStart: h(14), dayEnd: h(19), budgetMinutes: 200, maxStops: 2 } },
    };
    const plan = solvePlan(pack, request);
    const day = at(plan.days, 1);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    expect(day.stops.length).toBeGreaterThan(0);
    expect(day.stops.every((s) => s.start >= h(14) && s.end <= h(19))).toBe(true);
    expect(day.stops.filter((s) => s.role === 'visit').length).toBeLessThanOrEqual(2);
  });

  it('starts an arrival afternoon at the station, with stops near it', () => {
    const request: PlanRequest = {
      ...base,
      windows: { 0: { dayStart: h(14), startAt: STATION } },
    };
    const plan = solvePlan(pack, request);
    const day = at(plan.days, 0);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    const first = at(day.stops, 0);
    expect(first.walkMinutesFromPrevious).toBeCloseTo(
      walkMinutesFromPoint(pack, STATION, first.place),
    );
    expect(first.arrive).toBeGreaterThanOrEqual(h(14) + first.walkMinutesFromPrevious - 1e-6);
    expect(day.stops.every((s) => isWest(s.place))).toBe(true);
    // The other day still gets the rest of the city.
    expect(at(plan.days, 1).stops.some((s) => !isWest(s.place))).toBe(true);
  });

  it('ends a travel morning near the station, with time to walk there before the train', () => {
    const request: PlanRequest = {
      ...base,
      windows: { 1: { dayEnd: h(13), endAt: STATION } },
    };
    const plan = solvePlan(pack, request);
    const day = at(plan.days, 1);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    const last = day.stops.at(-1);
    expect(last).toBeDefined();
    if (!last) return;
    expect(last.end + walkMinutesFromPoint(pack, STATION, last.place)).toBeLessThanOrEqual(h(13));
    expect(day.stops.every((s) => isWest(s.place))).toBe(true);
  });

  it('plans nothing on a day with no room', () => {
    const request: PlanRequest = {
      ...base,
      windows: { 1: { maxStops: 0, budgetMinutes: 0 } },
    };
    const plan = solvePlan(pack, request);
    expect(at(plan.days, 1).stops).toEqual([]);
    expect(checkPlan(pack, request, plan)).toEqual([]);
  });

  it('flags a stop that leaves no time to walk to the station', () => {
    const request: PlanRequest = { ...base, windows: { 1: { dayEnd: h(13), endAt: STATION } } };
    const plan = solvePlan(pack, request);
    const last = plan.days[1]?.stops.at(-1);
    expect(last).toBeDefined();
    if (!last) return;
    // Push the whole day later so its last stop ends right at 13:00, with no time to walk.
    const shift = h(13) - last.end;
    const rushed = {
      ...plan,
      days: plan.days.map((d) =>
        d.dayIndex === 1
          ? {
              ...d,
              stops: d.stops.map((s) => ({
                ...s,
                arrive: s.arrive + shift,
                start: s.start + shift,
                end: s.end + shift,
              })),
            }
          : d,
      ),
    };
    expect(checkPlan(pack, request, rushed).some((v) => v.rule === 'dayWindow')).toBe(true);
  });

  it('keeps a re-planned travel day inside its window', () => {
    const request: PlanRequest = { ...base, windows: { 1: { dayEnd: h(13), endAt: STATION } } };
    const plan = solvePlan(pack, request);
    const again = replanDay(pack, request, plan, 1);
    expect(checkPlan(pack, request, again)).toEqual([]);
    const rest = replanRestOfDay(pack, request, plan, 1, { now: h(10), adjust: 'tired' });
    expect(checkPlan(pack, request, rest)).toEqual([]);
    const late = replanRestOfDay(pack, request, plan, 1, { now: h(10), adjust: 'late' });
    expect(checkPlan(pack, request, late)).toEqual([]);
  });

  it('plans picked must-sees on full days, not on the halves of a travel day', () => {
    const east = pack.places.findIndex((p) => p.name === 'East Museum');
    const request: PlanRequest = {
      ...base,
      days: 3,
      mustInclude: [east],
      // Arrival afternoon on day 0 and a morning before the train on day 2: day 1 is free.
      windows: {
        0: { dayStart: h(15), budgetMinutes: 150, maxStops: 2, startAt: STATION },
        2: { dayEnd: h(12), budgetMinutes: 120, maxStops: 2, endAt: STATION },
      },
    };
    const plan = solvePlan(pack, request);
    expect(plan.warnings).toEqual([]);
    expect(at(plan.days, 1).stops.map((s) => s.place)).toContain(east);
  });
});
