import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../scoring/preferences';
import { daily, fixturePack, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { checkPlan } from './check';
import { replanDay } from './replan';
import { solvePlan, type PlanRequest } from './solve';

/** Two neighbourhoods 4 km apart, each with enough to fill a day. Fictional, for tests only. */
function twoAreas(): FixturePlace[] {
  const area = (x0: number, tag: string): FixturePlace[] => [
    { name: `${tag} Museum`, category: 'museum', x: x0, y: 0, hours: daily(h(9), h(18)) },
    { name: `${tag} Gallery`, category: 'gallery', x: x0 + 200, y: 0, hours: daily(h(10), h(18)) },
    { name: `${tag} Park`, category: 'park', x: x0, y: 300 },
    { name: `${tag} Lookout`, category: 'viewpoint', x: x0 + 300, y: 300 },
    { name: `${tag} Castle`, category: 'castle', x: x0 - 300, y: 0, hours: daily(h(9), h(17)) },
    { name: `${tag} Books`, category: 'bookshop', x: x0, y: -300, hours: daily(h(10), h(19)) },
    { name: `${tag} Café`, category: 'cafe', x: x0 + 100, y: -200, hours: daily(h(8), h(20)) },
    {
      name: `${tag} Bistro`,
      category: 'restaurant',
      x: x0 - 100,
      y: 200,
      hours: daily(h(11), h(23)),
    },
    {
      name: `${tag} Diner`,
      category: 'restaurant',
      x: x0 + 200,
      y: 200,
      hours: daily(h(11), h(23)),
    },
    {
      name: `${tag} Church`,
      category: 'church',
      x: x0 - 200,
      y: -200,
      signals: { heritage: true },
    },
    { name: `${tag} Market`, category: 'market', x: x0 + 300, y: -300, hours: daily(h(8), h(16)) },
  ];
  return [...area(0, 'West'), ...area(4000, 'East')];
}

describe('replanDay', () => {
  const pack = fixturePack(twoAreas());
  const base: PlanRequest = {
    days: 2,
    firstWeekday: 2,
    preferences: { ...DEFAULT_PREFERENCES, interests: { museums: 2, bookshops: 1 } },
  };

  it('re-solves one day around its remaining stops after a removal', () => {
    const plan = solvePlan(pack, base);
    const day = at(plan.days, 0);
    const removed = at(day.stops, 1).place;
    const request = { ...base, exclude: [removed] };
    const next = replanDay(pack, request, plan, 0);

    expect(checkPlan(pack, request, next)).toEqual([]);
    expect(next.days[1]).toEqual(plan.days[1]);
    const places = at(next.days, 0).stops.map((s) => s.place);
    expect(places).not.toContain(removed);
    for (const stop of day.stops) {
      if (stop.place !== removed) expect(places).toContain(stop.place);
    }
  });

  it('never borrows a place from another day', () => {
    const plan = solvePlan(pack, base);
    const elsewhere = new Set(at(plan.days, 1).stops.map((s) => s.place));
    const removed = at(at(plan.days, 0).stops, 0).place;
    const next = replanDay(pack, { ...base, exclude: [removed] }, plan, 0);
    for (const stop of at(next.days, 0).stops) expect(elsewhere.has(stop.place)).toBe(false);
  });

  it('keeps the day and marks only user pins as pinned', () => {
    const plan = solvePlan(pack, base);
    const pinned = at(at(plan.days, 0).stops, 0).place;
    const request = { ...base, pins: [{ place: pinned, dayIndex: 0 }] };
    const next = replanDay(pack, request, plan, 0);

    expect(checkPlan(pack, request, next)).toEqual([]);
    for (const stop of at(next.days, 0).stops) {
      expect(stop.pinned).toBe(stop.place === pinned);
      expect(stop.why.startsWith('Pinned by you.')).toBe(stop.place === pinned);
    }
    const places = at(next.days, 0).stops.map((s) => s.place);
    for (const stop of at(plan.days, 0).stops) expect(places).toContain(stop.place);
  });

  it('rejects a day outside the plan', () => {
    const plan = solvePlan(pack, base);
    expect(() => replanDay(pack, base, plan, 2)).toThrow(RangeError);
  });
});
