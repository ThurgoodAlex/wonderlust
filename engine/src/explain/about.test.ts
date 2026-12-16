import { describe, expect, it } from 'vitest';
import { fixturePlace } from '../testing/fixtures';
import type { Place } from '../pack/types';
import { describePlace, wikipediaUrl } from './about';

function place(overrides: Partial<Place>): Place {
  return { ...fixturePlace({ name: 'X', category: 'bar', x: 0, y: 0 }, 0), ...overrides };
}

describe('describePlace', () => {
  it("uses the pack's kind and Wikipedia text", () => {
    const p = place({
      category: 'castle',
      kind: 'Palace',
      about: { text: 'A palace.', source: 'wikipedia', title: 'Some Palace' },
    });
    expect(describePlace(p)).toEqual({
      kind: 'Palace',
      text: 'A palace.',
      source: 'wikipedia',
      wikipediaTitle: 'Some Palace',
    });
  });

  it('falls back to the category and a line built from tags', () => {
    const p = place({ category: 'restaurant', cuisine: ['czech', 'coffee_shop'] });
    expect(describePlace(p)).toEqual({
      kind: 'Restaurant',
      text: 'Serves Czech and Coffee shop',
      source: 'tags',
      wikipediaTitle: null,
    });
  });

  it('mentions entry and heritage for sights, not for food and drink', () => {
    const sight = place({
      category: 'church',
      fee: false,
      signals: { ...place({}).signals, heritage: true },
    });
    expect(describePlace(sight).text).toBe('Free entry · Listed heritage site');
    expect(describePlace(place({ category: 'museum', fee: true })).text).toBe('Paid entry');
    expect(describePlace(place({ category: 'bar', fee: false })).text).toBeNull();
  });

  it('lists three or more cuisines with commas', () => {
    const p = place({ category: 'restaurant', cuisine: ['pizza', 'italian', 'regional'] });
    expect(describePlace(p).text).toBe('Serves Pizza, Italian and Regional');
  });
});

describe('wikipediaUrl', () => {
  it('links the English article', () => {
    expect(wikipediaUrl('St. Vitus Cathedral')).toBe(
      'https://en.wikipedia.org/wiki/St._Vitus_Cathedral',
    );
    expect(wikipediaUrl('Café Louvre (Prague)')).toBe(
      'https://en.wikipedia.org/wiki/Caf%C3%A9_Louvre_(Prague)',
    );
  });
});
