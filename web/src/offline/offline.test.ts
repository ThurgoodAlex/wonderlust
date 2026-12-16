import { describe, expect, it } from 'vitest';
import { megabytes, offlineLabel } from './offline';

describe('offlineLabel', () => {
  it('counts cities while saving a trip of several', () => {
    expect(offlineLabel({ kind: 'saving', done: 1, total: 4 })).toBe(
      'Saving city 2 of 4 for offline…',
    );
    expect(offlineLabel({ kind: 'saving', done: 0, total: 1 })).toBe('Saving for offline…');
  });

  it('says how much the saved cities take', () => {
    expect(offlineLabel({ kind: 'saved', map: true, cities: 4, bytes: 78_400_000 })).toBe(
      'All 4 cities work offline (78 MB)',
    );
    expect(offlineLabel({ kind: 'saved', map: true, cities: 1, bytes: null })).toBe(
      'Works offline',
    );
    expect(offlineLabel({ kind: 'saved', map: false, cities: 2, bytes: 600_000 })).toBe(
      'Plans offline, map needs signal (0.6 MB)',
    );
  });

  it('rounds to whole megabytes from one up', () => {
    expect(megabytes(1_499_999)).toBe('1 MB');
    expect(megabytes(250_000)).toBe('0.3 MB');
  });
});
