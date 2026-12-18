import { describe, expect, it } from 'vitest';
import { PLANNER_VERSION, type DayPlan, type Plan } from '@wonderlust/engine';
import {
  addLeg,
  calendarDays,
  calendarIndex,
  dateOfDay,
  DEFAULT_TRANSFER,
  fasterDay,
  isFromNewerApp,
  isOutdated,
  isoDate,
  legStart,
  moveLeg,
  moveTargets,
  moveToDay,
  reorderLeg,
  toggleCity,
  nextStop,
  newPlaces,
  newTrip,
  planRequest,
  removeLeg,
  removePlace,
  toggleMustSee,
  setNote,
  togglePin,
  tripDayIndex,
  tripDays,
  tripTiming,
  upgradeTrip,
  weekdayOf,
  withLeg,
  withLegDays,
  withLegSource,
  withLodging,
  withTransfer,
  type Trip,
} from './trip';

const trip = newTrip('demo', 't1', new Date(2027, 8, 14, 10));

function planWith(...days: number[][]): Plan {
  return {
    packId: 'demo@v1',
    warnings: [],
    days: days.map((places, dayIndex) => ({
      dayIndex,
      weekday: 0,
      walkMinutes: 0,
      visitMinutes: 0,
      score: 0,
      stops: places.map((place) => ({ place }) as Plan['days'][number]['stops'][number]),
    })),
  };
}

describe('trip', () => {
  it('starts today in one city for three days, with no preferences', () => {
    expect(trip.startDate).toBe('2027-09-14');
    expect(trip.schemaVersion).toBe(2);
    expect(trip.legs).toHaveLength(1);
    expect(tripDays(trip)).toBe(3);
    expect(trip.legs[0]?.plan).toBeNull();
    expect(trip.transfers).toEqual([]);
  });

  it('gives one day a faster pace for "More time", up to packed', () => {
    const day = { leg: 0, dayIndex: 1 };
    const once = fasterDay(trip, day);
    expect(once.legs[0]?.dayPaces).toEqual({ 1: 'packed' });
    expect(fasterDay(once, day).legs[0]?.dayPaces).toEqual({ 1: 'packed' });
    const relaxed = { ...trip, preferences: { ...trip.preferences, pace: 'relaxed' as const } };
    expect(fasterDay(relaxed, { leg: 0, dayIndex: 0 }).legs[0]?.dayPaces).toEqual({ 0: 'normal' });
    expect(planRequest(once, 0).dayPaces).toEqual({ 1: 'packed' });
  });

  it('counts weekdays from Monday, like the engine', () => {
    expect(weekdayOf('2027-09-13')).toBe(0); // a Monday
    expect(weekdayOf('2027-09-19')).toBe(6); // a Sunday
    expect(isoDate(dateOfDay('2027-09-30', 1)).length).toBe(10);
    expect(dateOfDay('2027-09-30', 1).toISOString().slice(0, 10)).toBe('2027-10-01');
  });

  it('builds the solver request from the trip', () => {
    const pinned = togglePin(removePlace(trip, 0, 7), { leg: 0, dayIndex: 1 }, 3);
    expect(planRequest(pinned, 0)).toEqual({
      days: 3,
      firstWeekday: 1,
      preferences: trip.preferences,
      pins: [{ place: 3, dayIndex: 1 }],
      mustInclude: [],
      exclude: [7],
      dayPaces: {},
    });
  });

  it('picks must-sees for the solver, bringing back a removed one', () => {
    const picked = toggleMustSee(removePlace(trip, 0, 5), 0, 5);
    expect(picked.legs[0]).toMatchObject({ mustSees: [5], exclude: [] });
    expect(planRequest(picked, 0).mustInclude).toEqual([5]);
    expect(toggleMustSee(picked, 0, 5).legs[0]?.mustSees).toEqual([]);
    expect(removePlace(picked, 0, 5).legs[0]).toMatchObject({ mustSees: [], exclude: [5] });
  });

  it('keeps must-sees per city', () => {
    const route = addLeg(trip, 'vienna');
    const picked = toggleMustSee(route, 1, 5);
    expect(picked.legs[0]?.mustSees).toEqual([]);
    expect(planRequest(picked, 1).mustInclude).toEqual([5]);
  });

  it('toggles pins and unpins removed places', () => {
    const day = { leg: 0, dayIndex: 0 };
    const pinned = togglePin(trip, day, 3);
    expect(pinned.legs[0]?.pins).toEqual([{ place: 3, dayIndex: 0 }]);
    expect(togglePin(pinned, day, 3).legs[0]?.pins).toEqual([]);
    expect(removePlace(pinned, 0, 3).legs[0]).toMatchObject({ pins: [], exclude: [3] });
  });

  it('moves a stop to another day by pinning it there, leaving other pins alone', () => {
    const pinned = togglePin(
      togglePin(trip, { leg: 0, dayIndex: 0 }, 3),
      { leg: 0, dayIndex: 0 },
      4,
    );
    const moved = moveToDay(pinned, 0, 3, 2);
    expect(moved.legs[0]?.pins).toEqual([
      { place: 4, dayIndex: 0 },
      { place: 3, dayIndex: 2 },
    ]);
    expect(moveToDay(trip, 0, 7, 1).legs[0]?.pins).toEqual([{ place: 7, dayIndex: 1 }]);
  });

  it("offers the other days of the stop's own city as places to move it", () => {
    expect(moveTargets(trip, { leg: 0, dayIndex: 1 })).toEqual([0, 2]);
    const route = withLegDays(addLeg(trip, 'vienna'), 1, 2);
    expect(moveTargets(route, { leg: 1, dayIndex: 0 })).toEqual([1]);
  });

  it('clamps the number of days and drops pins past the end', () => {
    const pinned = togglePin(trip, { leg: 0, dayIndex: 2 }, 3);
    expect(withLegDays(pinned, 0, 2).legs[0]).toMatchObject({ days: 2, pins: [] });
    expect(withLegDays(trip, 0, 0).legs[0]?.days).toBe(1);
    expect(withLegDays(trip, 0, 40).legs[0]?.days).toBe(7);
  });

  it('keeps notes by OSM id and clears empty ones', () => {
    const noted = setNote(trip, 'node/1', 'Ask about the rooftop');
    expect(noted.notes).toEqual({ 'node/1': 'Ask about the rooftop' });
    expect(setNote(noted, 'node/1', '  ').notes).toEqual({});
  });

  it('finds the places a re-solve added', () => {
    expect([...newPlaces(planWith([1, 2], [3]), planWith([1, 4], [3, 5]))]).toEqual([4, 5]);
    expect(newPlaces(null, planWith([1])).size).toBe(0);
  });
});

describe('trips over time', () => {
  it('knows which trip day today is', () => {
    expect(tripDayIndex(trip, '2027-09-13')).toBeNull();
    expect(tripDayIndex(trip, '2027-09-14')).toBe(0);
    expect(tripDayIndex(trip, '2027-09-16')).toBe(2);
    expect(tripDayIndex(trip, '2027-09-17')).toBeNull();
    expect(tripDayIndex({ ...trip, startDate: '2027-10-30' }, '2027-11-01')).toBe(2);
  });

  it('sorts a trip into now, upcoming or past', () => {
    expect(tripTiming(trip, '2027-09-15')).toBe('now');
    expect(tripTiming(trip, '2027-09-01')).toBe('upcoming');
    expect(tripTiming(trip, '2027-09-20')).toBe('past');
  });

  it('finds the next stop: not visited and not over yet', () => {
    const stop = (osmId: string, start: number, end: number) =>
      ({ osmId, start, end }) as DayPlan['stops'][number];
    const day = {
      stops: [stop('a', 600, 660), stop('b', 670, 700), stop('c', 720, 800)],
    } as unknown as DayPlan;
    expect(nextStop(day, 500, {})?.osmId).toBe('a');
    expect(nextStop(day, 665, {})?.osmId).toBe('b');
    const visited = { b: { name: 'b', category: 'x', lat: 0, lng: 0, date: '', time: 0 } };
    expect(nextStop(day, 665, visited)?.osmId).toBe('c');
    expect(nextStop(day, 900, {})).toBeNull();
  });

  it('flags plans from an older planner, including ones saved before versions', () => {
    const planned = (version: number | null) =>
      withLeg(trip, 0, (leg) => ({ ...leg, plan: planWith([1]), plannerVersion: version }));
    expect(isOutdated(trip)).toBe(false);
    expect(isOutdated(planned(PLANNER_VERSION))).toBe(false);
    expect(isOutdated(planned(PLANNER_VERSION - 1))).toBe(true);
    expect(isOutdated(planned(null))).toBe(true);
  });
});

/** A one-city trip as saved before multi-city trips (ADR-017). */
function savedV1(): Trip {
  const rest: Record<string, unknown> = { ...trip };
  delete rest.legs;
  delete rest.transfers;
  delete rest.schemaVersion;
  return {
    ...rest,
    source: 'prague',
    packId: 'prague@v1',
    days: 2,
    pins: [{ place: 4, dayIndex: 1 }],
    exclude: [9],
    plan: planWith([1], [4]),
    places: {},
  } as unknown as Trip;
}

describe('multi-city trips', () => {
  // Prague 3 nights, Vienna 3 nights, Munich 2 nights: 1 + 3 + 3 + 2 = 9 days.
  const route = withLegDays(addLeg(addLeg(withLegDays(trip, 0, 4), 'vienna'), 'munich'), 2, 3);

  it('shares each travel day between two cities', () => {
    expect(route.legs.map((l) => l.days)).toEqual([4, 4, 3]);
    expect(route.transfers).toHaveLength(2);
    expect(tripDays(route)).toBe(9);
    expect(legStart(route, 1)).toBe(3);
    expect(legStart(route, 2)).toBe(6);
    const days = calendarDays(route);
    expect(days).toHaveLength(9);
    expect(days[3]).toEqual({
      index: 3,
      parts: [
        { leg: 0, dayIndex: 3 },
        { leg: 1, dayIndex: 0 },
      ],
      transfer: 0,
    });
    expect(days[4]).toEqual({ index: 4, parts: [{ leg: 1, dayIndex: 1 }], transfer: null });
    expect(calendarIndex(route, { leg: 2, dayIndex: 2 })).toBe(8);
  });

  it("counts each city's weekdays from its own first day", () => {
    // 2027-09-14 is a Tuesday; Vienna starts on day 3, a Friday.
    expect(planRequest(route, 1).firstWeekday).toBe(4);
    expect(planRequest(route, 1).days).toBe(4);
  });

  it('gives every city at least a night once there are two', () => {
    const two = addLeg(withLegDays(trip, 0, 1), 'vienna');
    expect(two.legs[0]?.days).toBe(2);
    expect(withLegDays(two, 0, 1).legs[0]?.days).toBe(2);
  });

  it('keeps a transfer while its two cities stay next to each other', () => {
    const typed = withTransfer(route, 0, { depart: 600, note: 'RJ 73' });
    expect(removeLeg(typed, 2).transfers).toEqual([typed.transfers[0]]);
    const swapped = moveLeg(typed, 1, 1);
    expect(swapped.legs.map((l) => l.source)).toEqual(['demo', 'munich', 'vienna']);
    expect(swapped.transfers).toEqual([DEFAULT_TRANSFER, DEFAULT_TRANSFER]);
    expect(removeLeg(removeLeg(typed, 2), 1).transfers).toEqual([]);
    expect(removeLeg(trip, 0)).toBe(trip);
  });

  it('moves a city anywhere in the route, keeping its nights', () => {
    const nights = withLegDays(route, 2, 3);
    const moved = reorderLeg(nights, 2, 0);
    expect(moved.legs.map((l) => l.source)).toEqual(['munich', 'demo', 'vienna']);
    expect(moved.legs[0]?.days).toBe(3);
    expect(reorderLeg(route, 1, 1)).toBe(route);
    expect(reorderLeg(route, 1, 9)).toBe(route);
  });

  it('adds a tapped city at the end and drops it when tapped again', () => {
    const added = toggleCity(route, 'salzburg');
    expect(added.legs.map((l) => l.source)).toEqual(['demo', 'vienna', 'munich', 'salzburg']);
    expect(toggleCity(added, 'vienna').legs.map((l) => l.source)).toEqual([
      'demo',
      'munich',
      'salzburg',
    ]);
  });

  it('keeps at least one city when its only city is tapped', () => {
    const one = newTrip('vienna', 't2', new Date(2027, 8, 14, 10));
    expect(toggleCity(one, 'vienna')).toBe(one);
  });

  it('upgrades a one-city trip saved before ADR-017 to one city with no transfers', () => {
    const upgraded = upgradeTrip(savedV1());
    expect(upgraded.schemaVersion).toBe(2);
    expect(upgraded.transfers).toEqual([]);
    expect(upgraded.legs).toEqual([
      {
        source: 'prague',
        packId: 'prague@v1',
        days: 2,
        pins: [{ place: 4, dayIndex: 1 }],
        exclude: [9],
        mustSees: [],
        dayPaces: {},
        plan: planWith([1], [4]),
        plannerVersion: null,
        places: {},
        lodging: null,
      },
    ]);
    expect(upgraded).not.toHaveProperty('source');
    expect(upgradeTrip(upgraded)).toEqual(upgraded);
  });

  it('spots a trip from a newer app, so it is not overwritten', () => {
    expect(isFromNewerApp(trip)).toBe(false);
    expect(isFromNewerApp(savedV1())).toBe(false);
    expect(isFromNewerApp({ ...trip, schemaVersion: 3 })).toBe(true);
  });
});

describe('lodging', () => {
  const base = newTrip('prague', 't', new Date(2027, 8, 1));

  it('starts unset and is passed to the planner once set', () => {
    expect(base.legs[0]?.lodging).toBeNull();
    expect(planRequest(base, 0)).not.toHaveProperty('lodging');
    const set = withLodging(base, 0, { name: 'Flat', lat: 50.08, lng: 14.42 });
    expect(set.legs[0]?.lodging).toEqual({ name: 'Flat', lat: 50.08, lng: 14.42 });
    expect(planRequest(set, 0).lodging).toEqual({ lat: 50.08, lng: 14.42 });
    expect(withLodging(set, 0, null).legs[0]?.lodging).toBeNull();
  });

  it('gives trips saved before lodgings none', () => {
    const old = {
      ...base,
      legs: base.legs.map((leg) =>
        Object.fromEntries(Object.entries(leg).filter(([k]) => k !== 'lodging')),
      ),
    };
    expect(upgradeTrip(old as unknown as Trip).legs[0]?.lodging).toBeNull();
  });

  it('drops the lodging when a city is swapped for another', () => {
    const set = withLodging(base, 0, { name: 'Flat', lat: 50.08, lng: 14.42 });
    expect(withLegSource(set, 0, 'vienna').legs[0]?.lodging).toBeNull();
  });
});

describe('a trip saved against a quick-built copy of a curated city', () => {
  it('moves to the curated pack and plans again', () => {
    const trip = newTrip('prague', 't1', new Date('2026-12-17T00:00:00Z'));
    const saved = {
      ...trip,
      legs: trip.legs.map((leg) => ({
        ...leg,
        source: 'r435514' as const,
        packId: 'r435514@x',
        plannerVersion: 3,
        places: { 1: { lat: 0, lng: 0, neighborhood: '', openingHours: null } },
      })),
    };
    const [leg] = upgradeTrip(saved).legs;
    expect(leg?.source).toBe('prague');
    expect(leg?.packId).toBeNull();
    expect(leg?.plan).toBeNull();
    expect(leg?.places).toEqual({});
  });

  it('leaves other on-demand cities alone', () => {
    const trip = newTrip('r5400890', 't2', new Date('2026-12-17T00:00:00Z'));
    expect(upgradeTrip(trip).legs[0]?.source).toBe('r5400890');
  });
});
