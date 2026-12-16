import { describe, expect, it } from 'vitest';
import type { Plan, PlannedStop } from '@wonderlust/engine';
import { DEFAULT_TRANSFER, newTrip, toggleVisited, upgradeTrip, type Trip } from '../plan/trip';
import type { PackSource } from '../solver/protocol';
import { buildBoard, tripRoute } from './board';

const places = {
  1: { lat: 50.0, lng: 14.0, neighborhood: '', openingHours: null },
  2: { lat: 50.01, lng: 14.0, neighborhood: '', openingHours: null },
  3: { lat: 50.02, lng: 14.0, neighborhood: '', openingHours: null },
};

function stop(place: number, start: number): PlannedStop {
  return {
    place,
    osmId: `node/${place}`,
    name: `Place ${place}`,
    category: 'museum',
    role: 'visit',
    pinned: false,
    arrive: start,
    start,
    end: start + 60,
    walkMinutesFromPrevious: 0,
    closes: 1440,
    hoursAssumed: false,
    score: 1,
    factors: [],
    why: '',
  };
}

const plan: Plan = {
  packId: 'prague@v1',
  warnings: [],
  days: [
    {
      dayIndex: 0,
      weekday: 1,
      walkMinutes: 0,
      visitMinutes: 0,
      score: 0,
      stops: [stop(1, 600), stop(2, 700)],
    },
    { dayIndex: 1, weekday: 2, walkMinutes: 0, visitMinutes: 0, score: 0, stops: [stop(3, 600)] },
  ],
};

function trip(id: string, startDate: string, source: PackSource = 'prague'): Trip {
  const fresh = newTrip(source, id, new Date(2027, 0, 1));
  return { ...fresh, startDate, legs: fresh.legs.map((l) => ({ ...l, days: 2, plan, places })) };
}

/** Mark stops visited in the order given, like a user tapping through the trip. */
function visit(t: Trip, ...stops: [dayIndex: number, place: number][]): Trip {
  return stops.reduce((acc, [dayIndex, place]) => {
    const s = plan.days[dayIndex]?.stops.find((x) => x.place === place);
    return s ? toggleVisited(acc, s, { leg: 0, dayIndex }, places[place as 1 | 2 | 3]) : acc;
  }, t);
}

describe('toggleVisited', () => {
  it('records the place and its day, and unmarks on a second tap', () => {
    const marked = visit(trip('a', '2027-09-14'), [1, 3]);
    expect(marked.visited['node/3']).toEqual({
      name: 'Place 3',
      category: 'museum',
      lat: 50.02,
      lng: 14.0,
      date: '2027-09-15',
      time: 600,
    });
    expect(visit(marked, [1, 3]).visited).toEqual({});
  });

  it('upgrades trips saved before visits existed', () => {
    const old = { ...trip('a', '2027-09-14'), visited: undefined } as unknown as Trip;
    expect(upgradeTrip(old).visited).toEqual({});
  });
});

describe('buildBoard', () => {
  it('counts visited places, trips, cities and walked distance', () => {
    const done = visit(trip('a', '2026-05-01'), [0, 2], [0, 1], [1, 3]);
    const board = buildBoard([done], '2026-12-15');
    // Day 1: place 1 to place 2, 0.01° of latitude (≈1.11 km), times the 1.3 detour.
    expect(board.stats).toEqual({ countries: 1, cities: 1, trips: 1, places: 3, walkedKm: 1.4 });
    expect(board.trips.map((t) => [t.id, t.visitedCount, t.upcoming])).toEqual([['a', 3, false]]);
  });

  it('shows future planned trips as upcoming and drops past ones with no visits', () => {
    const board = buildBoard(
      [trip('past', '2026-01-01'), trip('soon', '2027-09-14')],
      '2026-12-15',
    );
    expect(board.trips.map((t) => [t.id, t.upcoming])).toEqual([['soon', true]]);
    expect(board.stats.trips).toBe(0);
  });

  it('leaves demo-city trips off the board', () => {
    const demo = visit(trip('d', '2026-05-01', 'demo'), [0, 1]);
    const board = buildBoard([demo], '2026-12-15');
    expect(board.trips).toEqual([]);
    expect(board.stats.places).toBe(0);
    expect(board.demoTrips).toBe(1);
  });
});

describe('tripRoute', () => {
  it('follows visits by day and time, whatever order they were marked in', () => {
    const route = tripRoute(visit(trip('a', '2027-09-14'), [1, 3], [0, 2], [0, 1]));
    expect(route.map((d) => [d.label, d.stops.map((s) => s.name)])).toEqual([
      ['Day 1 · Tue, Sep 14', ['Place 1', 'Place 2']],
      ['Day 2 · Wed, Sep 15', ['Place 3']],
    ]);
    expect(route[0]?.stops[0]?.time).toBe('10am');
  });

  it('names the city each day is in, and both on a travel day, for the replay camera', () => {
    const prague = trip('a', '2027-09-14');
    const route: Trip = {
      ...prague,
      legs: [...prague.legs, { ...(prague.legs[0] as Trip['legs'][number]), source: 'vienna' }],
      transfers: [DEFAULT_TRANSFER],
    };
    expect(tripRoute(route).map((d) => d.scene)).toEqual(['Prague', 'Prague → Vienna', 'Vienna']);
  });

  it('uses the plan when nothing is visited yet', () => {
    const route = tripRoute(trip('a', '2027-09-14'));
    expect(route.map((d) => d.stops.length)).toEqual([2, 1]);
  });
});
