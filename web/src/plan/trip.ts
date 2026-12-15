import type { Pin, Plan, PlannedStop, PlanRequest, Preferences, Weekday } from '@wonderlust/engine';
import { DEFAULT_PREFERENCES } from '@wonderlust/engine';
import type { PackSource, PlaceInfo } from '../solver/protocol';

export const MAX_DAYS = 7;

/** A trip as saved on the device (PRD §7, Trip with its days and stops). */
export interface Trip {
  readonly id: string;
  readonly title: string;
  readonly source: PackSource;
  /** Pack id and version the plan was made with; place indexes are only valid for it. */
  readonly packId: string | null;
  /** First day, `YYYY-MM-DD`. */
  readonly startDate: string;
  readonly days: number;
  readonly preferences: Preferences;
  readonly pins: readonly Pin[];
  /** Places the user removed. */
  readonly exclude: readonly number[];
  /** The user's notes, by OSM id so they survive re-planning. */
  readonly notes: Readonly<Record<string, string>>;
  /** Stops the user marked as visited (PRD US-023), by OSM id, kept even if the plan changes. */
  readonly visited: Readonly<Record<string, VisitedStop>>;
  readonly plan: Plan | null;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** What the travel board needs about a visited place, copied so it outlives the plan. */
export interface VisitedStop {
  readonly name: string;
  readonly category: string;
  readonly lat: number;
  readonly lng: number;
  /** The trip day it was visited on, `YYYY-MM-DD`. */
  readonly date: string;
  /** Minutes from midnight it was planned for, to order visits within a day. */
  readonly time: number;
}

export function newTrip(source: PackSource, id: string, now: Date): Trip {
  const stamp = now.toISOString();
  return {
    id,
    title: '',
    source,
    packId: null,
    startDate: isoDate(now),
    days: 3,
    preferences: DEFAULT_PREFERENCES,
    pins: [],
    exclude: [],
    notes: {},
    visited: {},
    plan: null,
    places: {},
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/** Calendar date as `YYYY-MM-DD`: local by default, or of a UTC-midnight date from `dateOfDay`. */
export function isoDate(date: Date, utc = false): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const [y, m, d] = utc
    ? [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()]
    : [date.getFullYear(), date.getMonth(), date.getDate()];
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

/** The date `dayIndex` days after `startDate`, as a UTC-midnight Date for formatting. */
export function dateOfDay(startDate: string, dayIndex: number): Date {
  const [y = 1970, m = 1, d = 1] = startDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dayIndex));
}

/** Monday = 0 … Sunday = 6, as the engine counts. */
export function weekdayOf(startDate: string): Weekday {
  return ((dateOfDay(startDate, 0).getUTCDay() + 6) % 7) as Weekday;
}

export function planRequest(trip: Trip): PlanRequest {
  return {
    days: trip.days,
    firstWeekday: weekdayOf(trip.startDate),
    preferences: trip.preferences,
    pins: trip.pins,
    exclude: trip.exclude,
  };
}

/** Remove a place from the trip for good: it is excluded and unpinned. */
export function removePlace(trip: Trip, place: number): Trip {
  return {
    ...trip,
    exclude: trip.exclude.includes(place) ? trip.exclude : [...trip.exclude, place],
    pins: trip.pins.filter((p) => p.place !== place),
  };
}

export function isPinned(trip: Trip, place: number): boolean {
  return trip.pins.some((p) => p.place === place);
}

/** Pin a place to a day, or unpin it if it is already pinned. */
export function togglePin(trip: Trip, place: number, dayIndex: number): Trip {
  return {
    ...trip,
    pins: isPinned(trip, place)
      ? trip.pins.filter((p) => p.place !== place)
      : [...trip.pins, { place, dayIndex }],
  };
}

/** Drop pins on days the trip no longer has. */
export function withDays(trip: Trip, days: number): Trip {
  const clamped = Math.min(Math.max(Math.round(days), 1), MAX_DAYS);
  return { ...trip, days: clamped, pins: trip.pins.filter((p) => p.dayIndex < clamped) };
}

export function setNote(trip: Trip, osmId: string, note: string): Trip {
  const others = Object.entries(trip.notes).filter(([id]) => id !== osmId);
  const notes = Object.fromEntries(note.trim() ? [...others, [osmId, note]] : others);
  return { ...trip, notes };
}

/** Places in `next` that weren't anywhere in `previous`: what a re-solve changed. */
export function newPlaces(previous: Plan | null, next: Plan): ReadonlySet<number> {
  if (!previous) return new Set();
  const before = new Set(previous.days.flatMap((d) => d.stops.map((s) => s.place)));
  return new Set(
    next.days.flatMap((d) => d.stops.map((s) => s.place)).filter((p) => !before.has(p)),
  );
}

export function tripTitle(trip: Trip, city: string): string {
  return trip.title.trim() || `${city}, ${trip.days} ${trip.days === 1 ? 'day' : 'days'}`;
}

/** Mark a planned stop visited, or unmark it. Needs the stop's coordinates. */
export function toggleVisited(
  trip: Trip,
  stop: PlannedStop,
  dayIndex: number,
  info: Pick<PlaceInfo, 'lat' | 'lng'> | undefined,
): Trip {
  const { [stop.osmId]: existing, ...rest } = trip.visited;
  if (existing) return { ...trip, visited: rest };
  if (!info) return trip;
  const visit: VisitedStop = {
    name: stop.name,
    category: stop.category,
    lat: info.lat,
    lng: info.lng,
    date: isoDate(dateOfDay(trip.startDate, dayIndex), true),
    time: stop.start,
  };
  return { ...trip, visited: { ...trip.visited, [stop.osmId]: visit } };
}

/** A trip saved before a field existed, brought up to the current shape. */
export function upgradeTrip(saved: Trip): Trip {
  return { ...saved, visited: saved.visited ?? {} };
}
