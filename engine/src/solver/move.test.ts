import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../scoring/preferences';
import { daily, fixturePack, h, type FixturePlace } from '../testing/fixtures';
import { at } from '../util/at';
import { checkPlan } from './check';
import { moveStop } from './move';
import { solvePlan, type PlanRequest } from './solve';

/** Two neighbourhoods 3 km apart, each with enough to fill a day. Fictional, for tests only. */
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
  return [...area(0, 'West'), ...area(3000, 'East')];
}

describe('moveStop', () => {
  const pack = fixturePack(twoAreas());
  const base: PlanRequest = {
    days: 2,
    firstWeekday: 2,
    preferences: { ...DEFAULT_PREFERENCES, interests: { museums: 2, bookshops: 1 } },
  };
  const plan = solvePlan(pack, base);
  const sight = (day: number) => {
    const stop = at(plan.days, day).stops.find((s) => s.role === 'visit');
    if (!stop) throw new Error('fixture day has no sight');
    return stop.place;
  };

  it('puts the stop on the new day, kept there, and takes it off the old one', () => {
    const place = sight(0);
    const request = { ...base, pins: [{ place, dayIndex: 1 }] };
    const next = moveStop(pack, request, plan, place, 1);

    expect(checkPlan(pack, request, next)).toEqual([]);
    expect(at(next.days, 0).stops.map((s) => s.place)).not.toContain(place);
    const moved = at(next.days, 1).stops.find((s) => s.place === place);
    expect(moved?.pinned).toBe(true);
  });

  it('re-plans both days so neither uses a place twice', () => {
    const place = sight(0);
    const request = { ...base, pins: [{ place, dayIndex: 1 }] };
    const next = moveStop(pack, request, plan, place, 1);
    const all = next.days.flatMap((d) => d.stops.map((s) => s.place));
    expect(new Set(all).size).toBe(all.length);
    // The old day fills the gap rather than staying a stop short.
    expect(at(next.days, 0).stops.length).toBeGreaterThanOrEqual(at(plan.days, 0).stops.length - 1);
  });

  it('makes room on a full day by letting one of its own picks go, never the moved stop', () => {
    const dense = fixturePack(twoAreas().filter((p) => p.name.startsWith('West')));
    const packed: PlanRequest = { ...base, preferences: { ...base.preferences, pace: 'packed' } };
    const full = solvePlan(dense, packed);
    const place = at(at(full.days, 0).stops, 0).place;
    const request = { ...packed, pins: [{ place, dayIndex: 1 }] };
    const next = moveStop(dense, request, full, place, 1);

    expect(next.warnings).toEqual([]);
    expect(at(next.days, 1).stops.map((s) => s.place)).toContain(place);
    expect(checkPlan(dense, request, next)).toEqual([]);
  });

  it("keeps the new day's must-see when it can, and reports one that no longer fits", () => {
    const mustSee = sight(1);
    const withPick = { ...base, mustInclude: [mustSee] };
    const picked = solvePlan(pack, withPick);
    const dayOfPick = picked.days.findIndex((d) => d.stops.some((s) => s.place === mustSee));
    const other = 1 - dayOfPick;
    const far = at(picked.days, other).stops.find((s) => s.role === 'visit');
    if (!far) throw new Error('fixture day has no sight');
    const request = { ...withPick, pins: [{ place: far.place, dayIndex: dayOfPick }] };
    const next = moveStop(pack, request, picked, far.place, dayOfPick);

    const planned = next.days.flatMap((d) => d.stops.map((s) => s.place));
    const reported = next.warnings.some((w) => w.kind === 'pickUnplaced' && w.place === mustSee);
    // The two areas are too far apart to share a day, so the must-see can't stay; it is
    // either planned elsewhere or reported, never silently lost.
    expect(reported).toBe(!planned.includes(mustSee));
    expect(at(next.days, dayOfPick).stops.map((s) => s.place)).toContain(far.place);
  });

  it('leaves other days alone', () => {
    const three = { ...base, days: 3 };
    const plan3 = solvePlan(pack, three);
    const place = at(at(plan3.days, 0).stops, 0).place;
    const request = { ...three, pins: [{ place, dayIndex: 1 }] };
    const next = moveStop(pack, request, plan3, place, 1);
    expect(next.days[2]).toEqual(plan3.days[2]);
  });

  it('rejects a stop that is not in the plan, or a day outside it', () => {
    expect(() => moveStop(pack, base, plan, 9999, 1)).toThrow(RangeError);
    expect(() => moveStop(pack, base, plan, sight(0), 5)).toThrow(RangeError);
  });
});
