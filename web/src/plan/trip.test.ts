import { describe, expect, it } from 'vitest';
import type { Plan } from '@wonderlust/engine';
import {
  dateOfDay,
  isoDate,
  newPlaces,
  newTrip,
  planRequest,
  removePlace,
  setNote,
  togglePin,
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
      exclude: [7],
    });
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
