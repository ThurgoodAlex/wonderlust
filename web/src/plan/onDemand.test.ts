import { afterEach, describe, expect, it } from 'vitest';
import { packPlace } from '../board/board';
import { isOnDemand } from '../solver/protocol';
import { cityName } from './labels';
import { knownCity, rememberCity, resetKnownCities } from './onDemand';

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  } as Storage;
}

afterEach(() => {
  resetKnownCities();
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('on-demand cities', () => {
  it('recognises relation sources and nothing else', () => {
    expect(isOnDemand('r5400890')).toBe(true);
    for (const bad of ['prague', 'demo', 'r0', 'r', 'r12x', 'R12', 'r1234567890123']) {
      expect(isOnDemand(bad)).toBe(false);
    }
  });

  it('names a city once its pack has loaded, and falls back to the id before', () => {
    expect(cityName('r5400890')).toBe('r5400890');
    rememberCity('r5400890', { name: 'Lisbon', country: 'PT' });
    expect(cityName('r5400890')).toBe('Lisbon');
    expect(knownCity('r5400890')).toEqual({ name: 'Lisbon', country: 'PT' });
  });

  it('puts the city and country on the travel board', () => {
    expect(packPlace('r5400890')).toBeNull();
    rememberCity('r5400890', { name: 'Lisbon', country: 'PT' });
    expect(packPlace('r5400890')).toEqual({ city: 'Lisbon', country: 'Portugal' });
    expect(packPlace('prague')).toEqual({ city: 'Prague', country: 'Czechia' });
    expect(packPlace('demo')).toBeNull();
  });

  it('keeps names on this device across page loads', () => {
    const storage = fakeStorage();
    (globalThis as { localStorage?: Storage }).localStorage = storage;
    rememberCity('r5400890', { name: 'Lisbon', country: 'PT' });
    resetKnownCities();
    expect(cityName('r5400890')).toBe('Lisbon');
  });

  it('ignores curated sources and damaged storage', () => {
    const storage = fakeStorage();
    storage.setItem('wonderlust.cities', '{nope');
    (globalThis as { localStorage?: Storage }).localStorage = storage;
    rememberCity('prague', { name: 'Praha', country: 'CZ' });
    expect(cityName('prague')).toBe('Prague');
  });
});
