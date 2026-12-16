import { describe, expect, it } from 'vitest';
import type { CityPack, Category, DayPlan, Place, PlannedStop, Plan } from '@wonderlust/engine';
import { mean, planMetrics } from './metrics';

const signals = {
  wikidata: false,
  wikipedia: false,
  website: false,
  openingHours: false,
  heritage: false,
  touristAttraction: false,
  tagCount: 4,
};

let nextId = 1;

function place(category: Category, extra: Partial<Place['signals']> = {}): Place {
  return {
    osmId: `node/${nextId++}`,
    name: category,
    lat: 0,
    lng: 0,
    category,
    neighborhood: 0,
    chain: false,
    mustSee: false,
    fee: null,
    openingHours: null,
    hours: null,
    signals: { ...signals, ...extra },
    cuisine: [],
    kind: null,
    about: null,
    photo: null,
    walk: [],
  };
}

/** Fictional pack: two plain places, one famous sight, one restaurant. */
const pack: CityPack = {
  id: 'testville@v1',
  city: 'Testville',
  osmTimestamp: '2026-12-14T21:00:00Z',
  attribution: 'Fictional test data',
  bbox: null,
  walking: { metersPerMinute: 75, detourFactor: 1.3, neighborsPerPlace: 30 },
  neighborhoods: [],
  places: [
    place('museum'),
    place('museum', { wikipedia: true }),
    place('park', { touristAttraction: true }),
    place('restaurant'),
  ],
  stations: [],
  country: null,
};

function stop(
  i: number,
  role: PlannedStop['role'],
  score: number,
  hoursAssumed = false,
): PlannedStop {
  const p = pack.places[i];
  if (!p) throw new Error(`no place ${i}`);
  return {
    place: i,
    osmId: p.osmId,
    name: p.name,
    category: p.category,
    role,
    pinned: false,
    arrive: 600,
    start: 600,
    end: 660,
    walkMinutesFromPrevious: 0,
    closes: 1000,
    hoursAssumed,
    score,
    factors: [],
    why: 'because',
  };
}

function day(dayIndex: number, stops: PlannedStop[], walkMinutes: number): DayPlan {
  return { dayIndex, weekday: 0, stops, walkMinutes, visitMinutes: 0, score: 0 };
}

describe('planMetrics', () => {
  const plan: Plan = {
    packId: pack.id,
    days: [
      day(0, [stop(0, 'visit', 4), stop(1, 'visit', 3), stop(3, 'lunch', 1, true)], 30),
      day(1, [stop(2, 'visit', 2)], 50),
      day(2, [], 0),
    ],
    warnings: [{ kind: 'pinUnplaced', place: 1, dayIndex: 2 }],
  };
  const m = planMetrics(pack, plan);

  it('counts visits, meals and empty days', () => {
    expect(m).toMatchObject({ days: 3, visits: 3, meals: 1, emptyDays: 1, warnings: 1 });
  });

  it('sums scores over every stop', () => {
    expect(m.totalScore).toBe(10);
    expect(m.scorePerStop).toBe(2.5);
  });

  it('averages variety over days with visits only', () => {
    // Day 1: two museums → 1/2. Day 2: one park → 1. Day 3 has no visits.
    expect(m.variety).toBe(0.75);
  });

  it('counts a stop as off the beaten path only without tourist or encyclopedia signals', () => {
    expect(m.offBeatenRatio).toBe(0.5);
  });

  it('counts paid entry over visits, from fee tags or the category', () => {
    // Two museums (usually paid) and a park (usually free); the restaurant is a meal.
    expect(m.paidEntryShare).toBeCloseTo(2 / 3);
  });

  it('reports walking per day, including empty days', () => {
    expect(m.walkMinutesPerDay).toBeCloseTo(80 / 3);
    expect(m.maxWalkMinutesDay).toBe(50);
  });

  it('reports the share of stops on assumed hours', () => {
    expect(m.hoursAssumedShare).toBe(0.25);
  });

  it('is all zeros for an empty plan', () => {
    const empty = planMetrics(pack, { packId: pack.id, days: [], warnings: [] });
    expect(empty).toMatchObject({
      totalScore: 0,
      scorePerStop: 0,
      variety: 0,
      maxWalkMinutesDay: 0,
    });
  });
});

describe('mean', () => {
  it('is 0 for no values', () => {
    expect(mean([])).toBe(0);
    expect(mean([1, 2])).toBe(1.5);
  });
});
