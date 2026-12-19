import { describe, expect, it } from 'vitest';
import type { PlannedStop } from '../solver/solve';
import { h } from '../testing/fixtures';
import { explainStop, formatTime, openingTimes, travelerReasons } from './why';

const stop = (s: Partial<PlannedStop> = {}): Omit<PlannedStop, 'why'> => ({
  place: 0,
  osmId: 'node/9000000000',
  name: 'Book Nook',
  category: 'bookshop',
  role: 'visit',
  pinned: false,
  arrive: h(14),
  start: h(14),
  end: h(14, 30),
  walkMinutesFromPrevious: 6.2,
  closes: h(20),
  hoursAssumed: false,
  score: 4.25,
  factors: [
    { kind: 'interest', points: 3, interest: 'bookshops', weight: 3 },
    { kind: 'category', points: 0.5, category: 'bookshop' },
    { kind: 'independent', points: 0.5 },
    { kind: 'website', points: 0.25 },
  ],
  ...s,
});

const lookout = stop({ name: 'Hill Lookout', category: 'viewpoint' });

describe('explainStop', () => {
  it('names the top factors with their points, the hours and the walk', () => {
    expect(explainStop(stop(), lookout, 1)).toBe(
      'Picked because: matches your interest in bookshops (+3), a bookshop (+0.5), ' +
        'independent, not a chain (+0.5); open until 8pm on Tuesday (fits); ' +
        '6 min walk from Hill Lookout.',
    );
  });

  it('calls a boat leg a boat ride', () => {
    expect(explainStop(stop({ byBoat: true, walkMinutesFromPrevious: 35 }), lookout, 1)).toMatch(
      /35 min by boat from Hill Lookout\.$/,
    );
  });

  it('says when it is the first stop of the day', () => {
    expect(explainStop(stop(), undefined, 1)).toMatch(/first stop of the day\.$/);
  });

  it('flags assumed opening hours', () => {
    expect(explainStop(stop({ hoursAssumed: true }), lookout, 1)).toContain(
      'opening hours not listed, check before going',
    );
  });

  it('leaves out closing time for places open all day', () => {
    expect(explainStop(stop({ closes: h(24) }), lookout, 1)).not.toContain('open until');
  });

  it('says so for pinned stops and meals', () => {
    expect(explainStop(stop({ pinned: true }), lookout, 1)).toMatch(/^Pinned by you\. /);
    expect(explainStop(stop({ role: 'lunch', category: 'cafe' }), lookout, 1)).toMatch(
      /^Lunch\. Picked because/,
    );
  });

  it('never mentions penalties', () => {
    const s = stop({
      factors: [
        { kind: 'category', points: 1.5, category: 'museum' },
        { kind: 'touristy', points: -1 },
        { kind: 'repeatCategory', points: -0.5, category: 'museum' },
      ],
    });
    expect(explainStop(s, lookout, 1)).not.toMatch(/-|−/);
  });

  it('names must-see sights', () => {
    const s = stop({ factors: [{ kind: 'mustSee', points: 2 }] });
    expect(explainStop(s, lookout, 1)).toContain('a must-see sight (+2)');
  });

  it('falls back to small factors when there is nothing bigger', () => {
    const s = stop({ factors: [{ kind: 'website', points: 0.25 }] });
    expect(explainStop(s, lookout, 1)).toContain('has a website (+0.25)');
  });

  it('says when a stop is free or worth paying for', () => {
    const why = (factors: PlannedStop['factors']) =>
      explainStop(stop({ factors, hoursAssumed: true }), undefined, 1);
    expect(why([{ kind: 'freeEntry', points: 1, source: 'osm' }])).toContain('free entry (+1)');
    expect(why([{ kind: 'freeEntry', points: 0.5, source: 'category' }])).toContain(
      'usually free to visit (+0.5)',
    );
    expect(why([{ kind: 'paidEntry', points: 0.5, source: 'osm' }])).toContain(
      'paid entry, fine on a splurge (+0.5)',
    );
  });

  it('always shows the budget reason, even past the top three', () => {
    const factors: PlannedStop['factors'] = [
      { kind: 'wellKnown', points: 2 },
      { kind: 'mustSee', points: 2 },
      { kind: 'category', points: 1, category: 'park' },
      { kind: 'freeEntry', points: 0.5, source: 'category' },
    ];
    expect(explainStop(stop({ factors }), undefined, 1)).toContain(
      'a park or garden (+1), usually free to visit (+0.5);',
    );
  });
});

describe('formatTime', () => {
  it('formats minutes from midnight as a 12-hour clock', () => {
    expect(formatTime(h(8))).toBe('8am');
    expect(formatTime(h(12))).toBe('noon');
    expect(formatTime(h(17, 30))).toBe('5:30pm');
    expect(formatTime(h(24))).toBe('midnight');
    expect(formatTime(h(25, 5))).toBe('1:05am');
  });
});

describe('travelerReasons', () => {
  it('says why in a traveler’s words, strongest first, with no points', () => {
    expect(travelerReasons(stop().factors)).toEqual([
      'you like bookshops',
      'independent, not a chain',
    ]);
  });

  it('puts a must-see first and says whose it is', () => {
    const factors = [
      { kind: 'wellKnown', points: 2 },
      { kind: 'mustSee', points: 2 },
      { kind: 'interest', points: 3, interest: 'museums', weight: 3 },
    ] as const;
    expect(travelerReasons(factors)).toEqual([
      'one of the city’s must-sees',
      'you like museums',
      'well known',
    ]);
    expect(travelerReasons(factors, { picked: true })[0]).toBe('one of your must-sees');
  });

  it('leaves out bookkeeping, and falls back to what the place is', () => {
    expect(
      travelerReasons([
        { kind: 'category', points: 1.5, category: 'viewpoint' },
        { kind: 'website', points: 0.25 },
        { kind: 'hoursListed', points: 0.25 },
      ]),
    ).toEqual(['a viewpoint']);
  });
});

describe('openingTimes', () => {
  const hours = [
    [5, h(10), h(18)],
    [2, h(10), h(21)],
    [6, h(9), h(12)],
    [6, h(14), h(17)],
  ] as const;

  it('gives one day’s opening times', () => {
    expect(openingTimes(hours, 5)).toBe('10am – 6pm');
    expect(openingTimes(hours, 6)).toBe('9am – noon, 2pm – 5pm');
  });

  it('says closed or unknown', () => {
    expect(openingTimes(hours, 0)).toBe('closed');
    expect(openingTimes(null, 0)).toBeNull();
    expect(openingTimes([[3, 0, 24 * 60]], 3)).toBe('open all day');
  });
});
