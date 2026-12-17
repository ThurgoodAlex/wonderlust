import { describe, expect, it } from 'vitest';
import type { Plan } from '@wonderlust/engine';
import { moveNote } from './move';
import { newTrip } from './trip';

function planWith(...days: number[][]): Plan {
  return {
    packId: 'demo@v1',
    warnings: [],
    days: days.map((places, dayIndex) => ({
      dayIndex,
      weekday: 0,
      walkMinutes: 0,
      visitMinutes: 0,
      score: 0,
      stops: places.map((place) => ({ place }) as Plan['days'][number]['stops'][number]),
    })),
  };
}

// Starts Tue 14 Sep 2027.
const trip = newTrip('demo', 't1', new Date(2027, 8, 14, 10));
const move = { leg: 0, place: 1, name: 'Old Town Hall', fromDay: 0, toDay: 1 };

describe('moveNote', () => {
  it('says where the stop went and that the day it left was filled', () => {
    const plan = planWith([1, 2], [3, 4], [5]);
    const after = planWith([2, 6], [3, 4, 1], [5]);
    expect(moveNote(trip, move, plan, after)).toBe(
      'Moved Old Town Hall to Wed 15. Tue 14 was re-planned around the gap.',
    );
  });

  it('names what the new day let go to make room', () => {
    const plan = planWith([1, 2], [3, 4], [5]);
    const after = planWith([2], [3, 1], [5]);
    expect(moveNote(trip, move, plan, after)).toBe(
      'Moved Old Town Hall to Wed 15; 1 stop there made room. Tue 14 was re-planned around the gap.',
    );
  });

  it("says so when the stop couldn't fit its new day", () => {
    const plan = planWith([1, 2], [3, 4], [5]);
    const after = {
      ...planWith([2], [3, 4], [5]),
      warnings: [{ kind: 'pinUnplaced' as const, place: 1, dayIndex: 1 }],
    };
    expect(moveNote(trip, move, plan, after)).toBe(
      "Old Town Hall doesn't fit Wed 15 (closed that day, or the day is full). Undo to put it back.",
    );
  });
});
