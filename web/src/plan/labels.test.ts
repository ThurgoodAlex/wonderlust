import { DEFAULT_PREFERENCES } from '@wonderlust/engine';
import { describe, expect, it } from 'vitest';
import { cityName, dateRange, freeTimeBefore, tasteSummary } from './labels';
import { newTrip } from './trip';

const trip = newTrip('prague', 't1', new Date(2027, 8, 14, 10));

describe('labels', () => {
  it('names the city, and never passes the demo off as a real one', () => {
    expect(cityName(trip)).toBe('Prague');
    expect(cityName({ source: 'demo' })).toBe('Demo city');
  });

  it('shows a date range within a month, across months, and for one day', () => {
    expect(dateRange({ startDate: '2027-09-14', days: 3 })).toBe('Sep 14 – 16, 2027');
    expect(dateRange({ startDate: '2027-09-30', days: 3 })).toBe('Sep 30 – Oct 2, 2027');
    expect(dateRange({ startDate: '2027-09-14', days: 1 })).toBe('Sep 14, 2027');
  });

  it('sums up the preferences, strongest interests first', () => {
    expect(tasteSummary(trip)).toBe('Normal pace');
    const tuned = {
      ...trip,
      preferences: {
        ...DEFAULT_PREFERENCES,
        pace: 'packed' as const,
        interests: { art: 1, history: 3 },
        noChains: true,
        budget: 'free' as const,
      },
    };
    expect(tasteSummary(tuned)).toBe('Packed pace · History · Art · free-leaning · no chains');
  });
});

describe('freeTimeBefore', () => {
  it('labels a long wait before a stop as free time', () => {
    expect(freeTimeBefore({ arrive: 900, start: 990 })).toBe('1 h 30 min free before this');
    expect(freeTimeBefore({ arrive: 900, start: 960 })).toBe('1 h free before this');
    expect(freeTimeBefore({ arrive: 900, start: 950 })).toBe('50 min free before this');
  });

  it('says nothing about a short wait', () => {
    expect(freeTimeBefore({ arrive: 900, start: 930 })).toBeNull();
  });
});
