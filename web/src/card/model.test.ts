import { describe, expect, it } from 'vitest';
import type { Plan, PlannedStop } from '@wonderlust/engine';
import { addLeg, newTrip, withLeg, withLegDays, withTransfer, type Trip } from '../plan/trip';
import { buildCardModel, dateRange } from './model';

const context = { city: 'Prague', attribution: '© OpenStreetMap contributors', demo: false };

function stop(place: number, extra: Partial<PlannedStop> = {}): PlannedStop {
  return {
    place,
    osmId: `node/${place}`,
    name: `Place ${place}`,
    category: 'museum',
    role: 'visit',
    pinned: false,
    arrive: 600,
    start: 600,
    end: 690,
    walkMinutesFromPrevious: 0,
    closes: 1080,
    hoursAssumed: false,
    score: 2,
    factors: [],
    why: `Picked because: a museum (+2); first stop of the day.`,
    ...extra,
  };
}

function tripWith(plan: Plan | null): Trip {
  const fresh = newTrip('prague', 't1', new Date(2027, 8, 14, 10));
  const places = {
    1: { lat: 50.08, lng: 14.42, neighborhood: 'Staré Město', openingHours: null },
    2: { lat: 50.09, lng: 14.4, neighborhood: 'Staré Město', openingHours: null },
    3: { lat: 50.1, lng: 14.41, neighborhood: 'Letná', openingHours: null },
  };
  return {
    ...fresh,
    legs: fresh.legs.map((leg) => ({ ...leg, plan, places })),
    notes: { 'node/2': '  Ask for the rooftop  ' },
  };
}

const plan: Plan = {
  packId: 'prague@v1',
  warnings: [],
  days: [
    {
      dayIndex: 0,
      weekday: 1,
      walkMinutes: 12.4,
      visitMinutes: 200,
      score: 6,
      stops: [stop(1), stop(2, { role: 'lunch', category: 'restaurant', start: 720, end: 780 })],
    },
    { dayIndex: 1, weekday: 2, walkMinutes: 0, visitMinutes: 90, score: 2, stops: [stop(3)] },
  ],
};

describe('buildCardModel', () => {
  it('shows what each place is, and credits Wikipedia when its text is used', () => {
    const trip = tripWith(plan);
    const described = withLeg(trip, 0, (leg) => ({
      ...leg,
      places: {
        ...leg.places,
        1: {
          lat: 50.08,
          lng: 14.42,
          neighborhood: 'Hradčany',
          openingHours: null,
          description: {
            kind: 'Art museum',
            text: 'A museum of art.',
            source: 'wikipedia',
            wikipediaTitle: 'Some Museum',
          },
        },
      },
    }));
    const model = buildCardModel(described, context);
    expect(model?.days[0]?.stops[0]).toMatchObject({
      kind: 'Art museum · Hradčany',
      about: 'A museum of art.',
    });
    expect(model?.days[0]?.stops[1]?.about).toBe('');
    expect(model?.attribution).toBe(
      '© OpenStreetMap contributors; text from Wikipedia, CC BY-SA 4.0',
    );
    expect(buildCardModel(trip, context)?.attribution).toBe('© OpenStreetMap contributors');
  });

  it('returns null until the trip has a plan', () => {
    expect(buildCardModel(tripWith(null), context)).toBeNull();
  });

  it("uses the plan's own stops, times and whys", () => {
    const model = buildCardModel(tripWith(plan), context);
    expect(model?.title).toBe('Prague, 3 days');
    expect(model?.dates).toBe('Sep 14 – 15, 2027');
    expect(model?.totalStops).toBe(3);
    expect(model?.totalWalkMinutes).toBe(12);
    const [first, lunch] = model?.days[0]?.stops ?? [];
    expect(first).toMatchObject({
      number: 1,
      name: 'Place 1',
      time: '10am–11:30am',
      kind: 'Museum · Staré Město',
      meal: null,
      why: 'Picked because: a museum (+2); first stop of the day.',
      lat: 50.08,
      lng: 14.42,
    });
    expect(lunch).toMatchObject({
      number: 2,
      meal: 'Lunch',
      time: 'noon–1pm',
      note: 'Ask for the rooftop',
    });
  });

  it("names each day's main neighbourhood and date", () => {
    const model = buildCardModel(tripWith(plan), context);
    expect(model?.days.map((d) => [d.date, d.area, d.busyMinutes])).toEqual([
      ['Tuesday, Sep 14', 'Staré Město', 212],
      ['Wednesday, Sep 15', 'Letná', 90],
    ]);
  });
});

describe('buildCardModel for a route of cities', () => {
  // Prague for 2 days, then Vienna for 2: 3 calendar days, the middle one a travel day.
  const two = withLegDays(addLeg(withLegDays(tripWith(plan), 0, 2), 'vienna'), 1, 2);
  const route: Trip = {
    ...two,
    legs: two.legs.map((leg) => ({ ...leg, plan, places: tripWith(plan).legs[0]?.places ?? {} })),
  };

  it('names the route and puts the ride on its travel day', () => {
    const model = buildCardModel(withTransfer(route, 0, { depart: 660, arrive: 915 }), context);
    expect(model?.route).toBe('Prague → Vienna');
    expect(model?.days.map((d) => d.ride)).toEqual([null, 'Train to Vienna, 11am–3:15pm', null]);
  });

  it('says only where the ride goes when its times are not typed yet', () => {
    const model = buildCardModel(withTransfer(route, 0, { mode: 'bus' }), context);
    expect(model?.days[1]?.ride).toBe('Bus to Vienna');
  });

  it('has no route line for one city', () => {
    expect(buildCardModel(tripWith(plan), context)?.route).toBe('');
  });
});

describe('dateRange', () => {
  it('formats one day, one month, two months and two years', () => {
    expect(dateRange('2027-09-14', 1)).toBe('Sep 14, 2027');
    expect(dateRange('2027-09-14', 3)).toBe('Sep 14 – 16, 2027');
    expect(dateRange('2027-09-29', 4)).toBe('Sep 29 – Oct 2, 2027');
    expect(dateRange('2027-12-30', 4)).toBe('Dec 30, 2027 – Jan 2, 2028');
  });
});
