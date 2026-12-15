import { describe, expect, it } from 'vitest';
import { fixturePlace, type FixturePlace } from '../testing/fixtures';
import { DEFAULT_PREFERENCES, type Preferences } from './preferences';
import { scorePlace } from './score';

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
});
