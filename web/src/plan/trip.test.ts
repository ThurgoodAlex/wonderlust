import { describe, expect, it } from 'vitest';
import { PLANNER_VERSION, type DayPlan, type Plan } from '@wonderlust/engine';
import {
  dateOfDay,
  fasterDay,
  isOutdated,
  isoDate,
  nextStop,
  newPlaces,
  newTrip,
  planRequest,
  removePlace,
  toggleMustSee,
  setNote,
  togglePin,
  tripDayIndex,
  tripTiming,
  upgradeTrip,
  weekdayOf,
  withDays,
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
  it('starts today with three days and no preferences', () => {
    expect(trip.startDate).toBe('2027-09-14');
    expect(trip.days).toBe(3);
    expect(trip.plan).toBeNull();
  });

  it('gives one day a faster pace for "More time", up to packed', () => {
    const once = fasterDay(trip, 1);
    expect(once.dayPaces).toEqual({ 1: 'packed' });
    expect(fasterDay(once, 1).dayPaces).toEqual({ 1: 'packed' });
    const relaxed = { ...trip, preferences: { ...trip.preferences, pace: 'relaxed' as const } };
    expect(fasterDay(relaxed, 0).dayPaces).toEqual({ 0: 'normal' });
    expect(planRequest(once).dayPaces).toEqual({ 1: 'packed' });
  });

  it('counts weekdays from Monday, like the engine', () => {
    expect(weekdayOf('2027-09-13')).toBe(0); // a Monday
    expect(weekdayOf('2027-09-19')).toBe(6); // a Sunday
    expect(isoDate(dateOfDay('2027-09-30', 1)).length).toBe(10);
    expect(dateOfDay('2027-09-30', 1).toISOString().slice(0, 10)).toBe('2027-10-01');
  });

  it('builds the solver request from the trip', () => {
    const pinned = togglePin(removePlace(trip, 7), 3, 1);
    expect(planRequest(pinned)).toEqual({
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
    const picked = toggleMustSee(removePlace(trip, 5), 5);
    expect(picked).toMatchObject({ mustSees: [5], exclude: [] });
    expect(planRequest(picked).mustInclude).toEqual([5]);
    expect(toggleMustSee(picked, 5).mustSees).toEqual([]);
    expect(removePlace(picked, 5)).toMatchObject({ mustSees: [], exclude: [5] });
  });

  it('toggles pins and unpins removed places', () => {
    const pinned = togglePin(trip, 3, 0);
    expect(pinned.pins).toEqual([{ place: 3, dayIndex: 0 }]);
    expect(togglePin(pinned, 3, 0).pins).toEqual([]);
    expect(removePlace(pinned, 3)).toMatchObject({ pins: [], exclude: [3] });
  });

  it('clamps the number of days and drops pins past the end', () => {
    const pinned = togglePin(trip, 3, 2);
    expect(withDays(pinned, 2)).toMatchObject({ days: 2, pins: [] });
    expect(withDays(trip, 0).days).toBe(1);
    expect(withDays(trip, 40).days).toBe(7);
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
    expect(tripDayIndex({ startDate: '2027-10-30', days: 3 }, '2027-11-01')).toBe(2);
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
    const planned = { ...trip, plan: planWith([1]) };
    expect(isOutdated(trip)).toBe(false);
    expect(isOutdated({ ...planned, plannerVersion: PLANNER_VERSION })).toBe(false);
    expect(isOutdated({ ...planned, plannerVersion: PLANNER_VERSION - 1 })).toBe(true);
    const old = { ...planned } as Partial<typeof planned>;
    delete old.plannerVersion;
    expect(isOutdated(upgradeTrip(old as typeof planned))).toBe(true);
  });
});
