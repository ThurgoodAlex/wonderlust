import { describe, expect, it } from 'vitest';
import { bundledCities, matchCities } from './cities';

describe('matchCities', () => {
  const cities = bundledCities();
  const names = (q: string) => matchCities(cities, q).map((c) => c.name);

  it('returns everything for an empty query', () => {
    expect(names('  ')).toHaveLength(cities.length);
  });

  it('matches the start of a name first, ignoring case and accents', () => {
    expect(names('MÜ')).toEqual(['Munich']);
    expect(names('vie')[0]).toBe('Vienna');
  });

  it('also finds a city by where it is', () => {
    expect(names('brooklyn')).toEqual(['New York']);
  });

  it('returns nothing when nothing matches', () => {
    expect(names('zzzz')).toEqual([]);
  });
});
