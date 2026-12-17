import type { Plan } from '@wonderlust/engine';
import { dayHeading } from './outline';
import { legStart, type Trip } from './trip';

/** A stop moved between two days of one city. Days are 0-based days of that city. */
export interface Move {
  readonly leg: number;
  readonly place: number;
  readonly name: string;
  readonly fromDay: number;
  readonly toDay: number;
}

/**
 * What moving a stop between days did, in a line for the note with Undo. `before` and `after`
 * are the city's plan either side of the move.
 */
export function moveNote(trip: Trip, move: Move, before: Plan, after: Plan): string {
  const start = legStart(trip, move.leg);
  const to = dayHeading(trip, start + move.toDay).short;
  const from = dayHeading(trip, start + move.fromDay).short;
  const landed = after.days[move.toDay]?.stops ?? [];
  if (!landed.some((s) => s.place === move.place)) {
    return `${move.name} doesn't fit ${to} (closed that day, or the day is full). Undo to put it back.`;
  }
  const now = new Set(landed.map((s) => s.place));
  const dropped = (before.days[move.toDay]?.stops ?? []).filter((s) => !now.has(s.place)).length;
  const room =
    dropped > 0 ? `; ${dropped} ${dropped === 1 ? 'stop' : 'stops'} there made room` : '';
  return `Moved ${move.name} to ${to}${room}. ${from} was re-planned around the gap.`;
}
