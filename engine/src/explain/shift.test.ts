import { describe, expect, it } from 'vitest';
import type { DayPlan, PlannedStop } from '../solver/solve';
import { describeShift } from './shift';

const stop = (name: string, start: number, role: PlannedStop['role'] = 'visit') =>
  ({
    name,
    start,
    role,
    place: [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7),
  }) as unknown as PlannedStop;
const day = (stops: PlannedStop[]) => ({ stops }) as unknown as DayPlan;

describe('describeShift', () => {
  const before = day([stop('Museum', 600), stop('Castle', 900), stop('Lookout', 960)]);

  it('says why, what was dropped and what was added', () => {
    const after = day([stop('Museum', 600), stop('Bean Café', 870)]);
    expect(describeShift(before, after, { now: 870, adjust: 'tired' })).toBe(
      "Re-planned at 2:30pm because you're tired. Dropped Castle and Lookout. Added Bean Café.",
    );
  });

  it('names the stop that comes next for food or coffee', () => {
    const after = day([stop('Museum', 600), stop('Bean Café', 875), stop('Castle', 930)]);
    expect(describeShift(before, after, { now: 870, adjust: 'coffee' })).toBe(
      'Re-planned at 2:30pm for a coffee break: Bean Café is next. Dropped Lookout. Added Bean Café.',
    );
  });

  it('does not double a full stop that ends a place name', () => {
    const after = day([stop('Museum', 600), stop('Karel IV.', 870)]);
    expect(describeShift(before, after, { now: 870, adjust: 'rain' })).toBe(
      "Re-planned at 2:30pm because it's raining. Dropped Castle and Lookout. Added Karel IV.",
    );
  });

  it('says so when nothing could change', () => {
    expect(describeShift(before, before, { now: 870, adjust: 'more' })).toBe(
      'Re-planned at 2:30pm with more time. Nothing else fits today, so the plan stays as it was.',
    );
  });
});
