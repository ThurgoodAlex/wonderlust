import { describe, expect, it } from 'vitest';
import type { Plan } from '@wonderlust/engine';
import { lineRowAt, tripLine } from './line';
import { addLeg, newTrip, withLeg, withLegDays, type Trip } from './trip';

function planOf(...days: string[][]): Plan {
  return {
    packId: 'demo@v1',
    warnings: [],
    days: days.map((names, dayIndex) => ({
      dayIndex,
      weekday: 0,
      walkMinutes: 10,
      visitMinutes: 0,
      score: 0,
      stops: names.map(
        (name, i) =>
          ({
            place: dayIndex * 10 + i,
            name,
            role: 'visit',
            start: 600 + i * 60,
            end: 630 + i * 60,
          }) as Plan['days'][number]['stops'][number],
      ),
    })),
  };
}

const one = newTrip('demo', 't1', new Date(2027, 8, 14, 10));

function twoCities(): Trip {
  let trip = addLeg(withLegDays(one, 0, 2), 'prague');
  trip = withLegDays(trip, 1, 2);
  trip = withLeg(trip, 0, (leg) => ({ ...leg, plan: planOf(['Castle'], ['Tower']) }));
  return withLeg(trip, 1, (leg) => ({ ...leg, plan: planOf(['Square'], ['Park', 'Zoo']) }));
}

describe('the trip as one line', () => {
  it('runs one city: the city, then each day with its stops', () => {
    const trip = withLeg(one, 0, (leg) => ({ ...leg, plan: planOf(['Castle', 'Bridge'], []) }));
    const rows = tripLine(withLegDays(trip, 0, 2), {});
    expect(rows.map((r) => r.key)).toEqual(['city:0', 'day:0', '0:0', '0:1', 'day:1']);
    expect(rows.map((r) => r.day)).toEqual([0, 0, 0, 0, 1]);
  });

  it('rides into the next city in the middle of the travel day', () => {
    const rows = tripLine(twoCities(), {});
    expect(rows.map((r) => r.key)).toEqual([
      'city:0',
      'day:0',
      '0:0',
      'day:1',
      '0:10',
      'transfer:0',
      'city:1',
      '1:0',
      'day:2',
      '1:10',
      '1:11',
    ]);
    // The arrival belongs to the travel day, so the map stays on it.
    expect(rows.find((r) => r.key === 'city:1')?.day).toBe(1);
    expect(rows.find((r) => r.key === 'transfer:0')).toMatchObject({ kind: 'ride', day: 1 });
  });

  it('opens a new city after the ride even when the arrival half has no stops', () => {
    const trip = withLeg(twoCities(), 1, (leg) => ({ ...leg, plan: planOf([], ['Park']) }));
    const keys = tripLine(trip, {}).map((r) => r.key);
    expect(keys.slice(keys.indexOf('transfer:0'))).toEqual([
      'transfer:0',
      'city:1',
      'day:2',
      '1:10',
    ]);
  });

  it('finds the row of a day, or of a stop on it', () => {
    const rows = tripLine(twoCities(), {});
    expect(lineRowAt(rows, 2, null)?.key).toBe('day:2');
    expect(lineRowAt(rows, 2, '1:11')?.key).toBe('1:11');
    // A stop of another day doesn't count: the day's own row does.
    expect(lineRowAt(rows, 0, '1:11')?.key).toBe('day:0');
  });
});
