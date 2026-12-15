import { describe, expect, it } from 'vitest';
import { fixturePlace, type FixturePlace } from '../testing/fixtures';
import { DEFAULT_PREFERENCES, type Preferences } from './preferences';
import { LANDMARK_TAG_COUNT, scorePlace } from './score';

const place = (p: Partial<FixturePlace> = {}) =>
  fixturePlace({ name: 'P', category: 'bookshop', x: 0, y: 0, ...p }, 0);

const prefs = (p: Partial<Preferences> = {}): Preferences => ({ ...DEFAULT_PREFERENCES, ...p });

const kinds = (s: ReturnType<typeof scorePlace>) => s.factors.map((f) => f.kind);

describe('scorePlace', () => {
  it('total is exactly the sum of its factors', () => {
    const s = scorePlace(
      place({ signals: { wikipedia: true, website: true, heritage: true } }),
      prefs({ interests: { bookshops: 3 } }),
    );
    const sum = s.factors.reduce((acc, f) => acc + f.points, 0);
    expect(s.total).toBeCloseTo(sum, 9);
  });

  it('gives every place a category baseline', () => {
    const s = scorePlace(place({ category: 'museum' }), prefs());
    expect(s.factors.find((f) => f.kind === 'category')?.points).toBeGreaterThan(0);
  });

  it('adds weight × interest points for a matching interest', () => {
    const none = scorePlace(place(), prefs());
    const some = scorePlace(place(), prefs({ interests: { bookshops: 1 } }));
    const lots = scorePlace(place(), prefs({ interests: { bookshops: 3 } }));
    expect(some.total).toBeGreaterThan(none.total);
    expect(lots.total).toBeGreaterThan(some.total);
    expect(lots.factors.find((f) => f.kind === 'interest')).toMatchObject({
      interest: 'bookshops',
    });
  });

  it('ignores interests that do not match the category', () => {
    const s = scorePlace(place({ category: 'park' }), prefs({ interests: { bookshops: 3 } }));
    expect(kinds(s)).not.toContain('interest');
  });

  it('heavily penalises chains only when "no chains" is on', () => {
    const chain = place({ category: 'cafe', chain: true });
    expect(kinds(scorePlace(chain, prefs({ noChains: false })))).not.toContain('chain');
    const s = scorePlace(chain, prefs({ noChains: true }));
    expect(s.total).toBeLessThan(0);
    expect(kinds(s)).toContain('chain');
  });

  it('marks independent places when "no chains" is on', () => {
    const s = scorePlace(place({ category: 'cafe' }), prefs({ noChains: true }));
    expect(kinds(s)).toContain('independent');
  });

  it('rewards well-known places normally, and penalises them off the beaten path', () => {
    const famous = place({
      category: 'castle',
      signals: { wikipedia: true, wikidata: true, touristAttraction: true },
    });
    const normal = scorePlace(famous, prefs());
    const offbeat = scorePlace(famous, prefs({ offBeatenPath: true }));
    expect(kinds(normal)).toContain('wellKnown');
    expect(kinds(offbeat)).toContain('touristy');
    expect(offbeat.total).toBeLessThan(normal.total);
  });

  it('does not count a Wikidata link alone as well known (most OSM sights have one)', () => {
    const s = scorePlace(place({ category: 'memorial', signals: { wikidata: true } }), prefs());
    expect(kinds(s)).not.toContain('wellKnown');
  });

  it('counts a Wikipedia article and a tourist-attraction tag as well known', () => {
    const one = scorePlace(place({ category: 'castle', signals: { wikipedia: true } }), prefs());
    const both = scorePlace(
      place({ category: 'castle', signals: { wikipedia: true, touristAttraction: true } }),
      prefs(),
    );
    const points = (s: ReturnType<typeof scorePlace>) =>
      s.factors.find((f) => f.kind === 'wellKnown')?.points ?? 0;
    expect(points(both)).toBeGreaterThan(points(one));
  });

  it('counts a richly tagged place with an article as a landmark', () => {
    const plain = scorePlace(place({ category: 'castle', signals: { wikipedia: true } }), prefs());
    const landmark = scorePlace(
      place({ category: 'castle', signals: { wikipedia: true, tagCount: LANDMARK_TAG_COUNT } }),
      prefs(),
    );
    expect(landmark.total).toBeGreaterThan(plain.total);
  });

  it('ignores the tourist-attraction tag on places filed as attractions', () => {
    const s = scorePlace(
      place({ category: 'attraction', signals: { touristAttraction: true } }),
      prefs(),
    );
    expect(kinds(s)).not.toContain('wellKnown');
  });

  it('boosts curated must-see places, but not off the beaten path', () => {
    const sight = fixturePlace({ name: 'P', category: 'castle', x: 0, y: 0, mustSee: true }, 0);
    expect(kinds(scorePlace(sight, prefs()))).toContain('mustSee');
    expect(kinds(scorePlace(sight, prefs({ offBeatenPath: true })))).not.toContain('mustSee');
    expect(scorePlace(sight, prefs()).total).toBeGreaterThan(
      scorePlace(place({ category: 'castle' }), prefs()).total,
    );
  });

  it('gives plain memorials and theatres nothing on their own', () => {
    expect(scorePlace(place({ category: 'memorial' }), prefs()).total).toBe(0);
    expect(scorePlace(place({ category: 'theatre' }), prefs()).total).toBe(0);
  });

  it('gives small quality bonuses for heritage, a website and listed hours', () => {
    const bare = scorePlace(place(), prefs());
    const rich = scorePlace(
      place({ hours: [[0, 600, 1080]], signals: { website: true, heritage: true } }),
      prefs(),
    );
    expect(kinds(rich)).toEqual(expect.arrayContaining(['heritage', 'website', 'hoursListed']));
    expect(rich.total).toBeGreaterThan(bare.total);
  });

  it('lists factors largest first', () => {
    const s = scorePlace(
      place({ signals: { website: true } }),
      prefs({ interests: { bookshops: 3 } }),
    );
    const sizes = s.factors.map((f) => Math.abs(f.points));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  describe('budget', () => {
    const factor = (s: ReturnType<typeof scorePlace>) =>
      s.factors.find((f) => f.kind === 'freeEntry' || f.kind === 'paidEntry');

    it('has no effect on a mid budget, the default', () => {
      expect(factor(scorePlace(place({ category: 'museum', fee: true }), prefs()))).toBeUndefined();
      expect(
        factor(scorePlace(place({ category: 'park', fee: false }), prefs({ budget: 'mid' }))),
      ).toBeUndefined();
    });

    it('rewards free places and penalises paid ones when free-leaning', () => {
      const free = prefs({ budget: 'free' });
      expect(factor(scorePlace(place({ category: 'church', fee: false }), free))).toEqual({
        kind: 'freeEntry',
        points: 1,
        source: 'osm',
      });
      expect(factor(scorePlace(place({ category: 'park' }), free))).toEqual({
        kind: 'freeEntry',
        points: 0.5,
        source: 'category',
      });
      expect(factor(scorePlace(place({ category: 'castle', fee: true }), free))).toEqual({
        kind: 'paidEntry',
        points: -1.5,
        source: 'osm',
      });
      expect(factor(scorePlace(place({ category: 'museum' }), free))).toEqual({
        kind: 'paidEntry',
        points: -1,
        source: 'category',
      });
    });

    it('trusts the OSM tag over the category guess', () => {
      const free = prefs({ budget: 'free' });
      expect(factor(scorePlace(place({ category: 'museum', fee: false }), free))?.kind).toBe(
        'freeEntry',
      );
      expect(factor(scorePlace(place({ category: 'park', fee: true }), free))?.kind).toBe(
        'paidEntry',
      );
    });

    it('leaves places it knows nothing about alone', () => {
      const free = prefs({ budget: 'free' });
      // Food, shops and bars cost what you order; castles, churches and towers vary too much.
      for (const category of ['restaurant', 'bookshop', 'castle', 'church', 'viewpoint'] as const) {
        expect(factor(scorePlace(place({ category }), free))).toBeUndefined();
      }
    });

    it('nudges towards paid sights on a splurge, and never penalises free ones', () => {
      const splurge = prefs({ budget: 'splurge' });
      expect(factor(scorePlace(place({ category: 'museum' }), splurge))).toEqual({
        kind: 'paidEntry',
        points: 0.5,
        source: 'category',
      });
      expect(factor(scorePlace(place({ category: 'park', fee: false }), splurge))).toBeUndefined();
    });
  });
});
