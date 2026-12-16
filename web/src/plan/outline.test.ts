import { describe, expect, it } from 'vitest';
import type { Plan } from '@wonderlust/engine';
import { dayHeading, daySummary, tripOutline } from './outline';
import { addLeg, newTrip, withLeg, withLegDays, type Trip } from './trip';

function planOf(...days: [string, 'visit' | 'lunch'][][]): Plan {
  return {
    packId: 'demo@v1',
    warnings: [],
    days: days.map((stops, dayIndex) => ({
      dayIndex,
      weekday: 0,
      walkMinutes: 12,
      visitMinutes: 0,
      score: 0,
      stops: stops.map(
        ([name, role], i) =>
          ({
            place: i,
            name,
            role,
            start: 600 + i * 60,
            end: 630 + i * 60,
          }) as Plan['days'][number]['stops'][number],
      ),
    })),
  };
}

const one = newTrip('demo', 't1', new Date(2027, 8, 14, 10));

function twoCities(): Trip {
  let trip = addLeg(withLegDays(one, 0, 3), 'prague');
  trip = withLegDays(trip, 1, 2);
  trip = withLeg(trip, 0, (leg) => ({
    ...leg,
    plan: planOf(
      [['Castle', 'visit']],
      [
        ['Bridge', 'visit'],
        ['Café', 'lunch'],
      ],
      [['Tower', 'visit']],
    ),
  }));
  return withLeg(trip, 1, (leg) => ({
    ...leg,
    plan: planOf(
      [
        ['Square', 'visit'],
        ['Museum', 'visit'],
      ],
      [['Park', 'visit']],
    ),
  }));
}

describe('trip outline', () => {
  it('lists one city with its days, nothing to travel', () => {
    const trip = withLeg(one, 0, (leg) => ({
      ...leg,
      plan: planOf(
        [
          ['Castle', 'visit'],
          ['Café', 'lunch'],
        ],
        [],
        [['Tower', 'visit']],
      ),
    }));
    const [city, ...rest] = tripOutline(trip);
    expect(rest).toEqual([]);
    expect(city?.leg).toBe(0);
    expect(city?.days.map((d) => d.index)).toEqual([0, 1, 2]);
    expect(city?.days[0]).toMatchObject({ stops: 2, highlights: ['Castle'], travel: null });
    expect(city?.days[1]?.stops).toBe(0);
  });

  it('lists a travel day once, under the city being left, with the stops of both halves', () => {
    const cities = tripOutline(twoCities());
    expect(cities.map((c) => c.days.map((d) => d.index))).toEqual([[0, 1, 2], [3]]);
    const travel = cities[0]?.days[2];
    expect(travel?.travel).toEqual({ transfer: 0, from: 0, to: 1 });
    expect(travel?.stops).toBe(3);
    expect(travel?.highlights).toEqual(['Tower', 'Square', 'Museum']);
  });

  it('heads a day with its weekday, date and city', () => {
    const trip = twoCities();
    expect(dayHeading(trip, 0)).toEqual({ short: 'Tue 14', city: 'Demo city' });
    expect(dayHeading(trip, 2)).toEqual({ short: 'Thu 16', city: 'Demo city → Prague' });
  });

  it('sums up a day: stops, hours and time on foot', () => {
    const trip = twoCities();
    expect(daySummary(trip, 1)).toBe('2 stops · 10am – 11:30am · 12 min on foot');
    expect(
      daySummary(
        withLeg(one, 0, (leg) => ({ ...leg, plan: planOf([]) })),
        0,
      ),
    ).toBe('Nothing planned');
  });
});
