import { describe, expect, it } from 'vitest';
import { newTrip, tripDays, type Trip, type VisitedStop } from '../plan/trip';
import { mergeConflict } from './merge';

const base: Trip = {
  ...newTrip('demo', 't1', new Date('2027-09-01T10:00:00Z')),
  title: 'Base',
  notes: { a: 'base note', b: 'kept note' },
  updatedAt: '2027-09-01T10:00:00.000Z',
};

function visit(name: string): VisitedStop {
  return { name, category: 'cafe', lat: 0, lng: 0, date: '2027-09-02', time: 600 };
}

function edit(trip: Trip, change: Partial<Trip>, at: string): Trip {
  return { ...trip, ...change, updatedAt: at };
}

const LATER = '2027-09-01T12:00:00.000Z';
const EARLIER = '2027-09-01T11:00:00.000Z';

describe('mergeConflict', () => {
  it('unions notes and visits edited on both devices', () => {
    const local = edit(
      base,
      { notes: { ...base.notes, c: 'phone' }, visited: { x: visit('X') } },
      LATER,
    );
    const server = edit(
      base,
      { notes: { ...base.notes, d: 'laptop' }, visited: { y: visit('Y') } },
      EARLIER,
    );
    const { keep, copy } = mergeConflict(local, server, base);
    expect(keep.notes).toEqual({ a: 'base note', b: 'kept note', c: 'phone', d: 'laptop' });
    expect(Object.keys(keep.visited).sort()).toEqual(['x', 'y']);
    expect(copy).toBeNull();
  });

  it('keeps a deletion made on one side', () => {
    const local = edit(base, { notes: { a: 'base note' } }, LATER);
    const server = edit(base, { notes: { ...base.notes, d: 'laptop' } }, EARLIER);
    expect(mergeConflict(local, server, base).keep.notes).toEqual({ a: 'base note', d: 'laptop' });
  });

  it('lets the newer edit win when both changed the same note', () => {
    const local = edit(base, { notes: { ...base.notes, a: 'phone' } }, EARLIER);
    const server = edit(base, { notes: { ...base.notes, a: 'laptop' } }, LATER);
    expect(mergeConflict(local, server, base).keep.notes.a).toBe('laptop');
  });

  it('takes the plan from whichever side changed it, with no copy', () => {
    const local = edit(base, { notes: { ...base.notes, c: 'phone' } }, LATER);
    const server = edit(base, { title: 'Laptop title', legs: legDays(4) }, EARLIER);
    const { keep, copy } = mergeConflict(local, server, base);
    expect(keep).toMatchObject({ title: 'Laptop title', legs: legDays(4) });
    expect(keep.notes.c).toBe('phone');
    expect(keep.updatedAt).toBe(LATER);
    expect(copy).toBeNull();
  });

  it('keeps the newer trip and saves the other as a copy when both changed the plan', () => {
    const local = edit(base, { title: 'Phone', legs: legDays(2) }, EARLIER);
    const server = edit(base, { title: 'Laptop', legs: legDays(5) }, LATER);
    const { keep, copy } = mergeConflict(local, server, base, () => 'new-id');
    expect(keep).toMatchObject({ id: 't1', title: 'Laptop', legs: legDays(5) });
    expect(copy).toMatchObject({ id: 'new-id', title: 'Phone (copy)', legs: legDays(2) });
  });

  it('names the copy after the city when the trip has no title', () => {
    const local = edit(base, { title: '', legs: legDays(2) }, LATER);
    const server = edit(base, { title: '', legs: legDays(5) }, EARLIER);
    const { keep, copy } = mergeConflict(local, server, base, () => 'new-id');
    expect(tripDays(keep)).toBe(2);
    expect(copy?.title).toBe('Demo city, 5 days (copy)');
  });

  it('treats everything as changed on both sides when there is no base', () => {
    const local = edit(base, { title: 'Phone' }, LATER);
    const server = edit(base, { title: 'Laptop' }, EARLIER);
    const { keep, copy } = mergeConflict(local, server, null, () => 'new-id');
    expect(keep.title).toBe('Phone');
    expect(copy?.title).toBe('Laptop (copy)');
  });
});

/** A one-city trip's city with `days` days: a change to the plan's inputs. */
function legDays(days: number): Trip['legs'] {
  return newTrip('demo', 'x', new Date(2027, 0, 1)).legs.map((leg) => ({ ...leg, days }));
}
