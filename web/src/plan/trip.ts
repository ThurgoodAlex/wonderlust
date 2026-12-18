import type {
  DayPlan,
  Pace,
  Pin,
  Plan,
  PlannedStop,
  PlanRequest,
  Preferences,
  TransferMode,
  Weekday,
} from '@wonderlust/engine';
import { DEFAULT_PREFERENCES, PLANNER_VERSION } from '@wonderlust/engine';
import { canonicalSource, type PackSource, type PlaceInfo } from '../solver/protocol';

/** Most calendar days in one city: a week. */
export const MAX_DAYS = 7;
/** Most cities in one trip. */
export const MAX_LEGS = 6;
/** The trip shape this app writes (ADR-017). Older trips are upgraded on load. */
export const SCHEMA_VERSION = 2;

/**
 * A trip as saved on the device (PRD §7, ADR-017): an ordered list of cities ("legs") with a
 * transfer between each two. Taste, notes and visits are trip-wide; each leg has its own pack,
 * pins, removals and plan, because place indexes only mean something inside one pack.
 */
export interface Trip {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly id: string;
  readonly title: string;
  /** First day, `YYYY-MM-DD`. */
  readonly startDate: string;
  readonly preferences: Preferences;
  /** At least one. */
  readonly legs: readonly Leg[];
  /** `transfers[i]` takes the traveler from `legs[i]` to `legs[i + 1]`. */
  readonly transfers: readonly Transfer[];
  /** The user's notes, by OSM id so they survive re-planning. */
  readonly notes: Readonly<Record<string, string>>;
  /** Stops the user marked as visited (PRD US-023), by OSM id, kept even if the plan changes. */
  readonly visited: Readonly<Record<string, VisitedStop>>;
  /** The share link this trip was copied from with "Make it mine" (ADR-015), else null. */
  readonly forkedFrom: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** One city of a trip. */
export interface Leg {
  readonly source: PackSource;
  /** Pack id and version the plan was made with; place indexes are only valid for it. */
  readonly packId: string | null;
  /**
   * Calendar days in this city, counting the travel days it starts and ends on: a leg's last
   * day is the next leg's first. Nights in the city = days − 1 when the trip has more cities.
   */
  readonly days: number;
  readonly pins: readonly Pin[];
  /** Places the user removed. */
  readonly exclude: readonly number[];
  /** Must-sees the traveler picked in this city; the planner builds its days around them. */
  readonly mustSees: readonly number[];
  /** A faster pace for some days, by 0-based day of the leg, from "More time". */
  readonly dayPaces: Readonly<Partial<Record<number, Pace>>>;
  readonly plan: Plan | null;
  /** The engine's PLANNER_VERSION when the plan was made; null for plans from before M6.5. */
  readonly plannerVersion: number | null;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  /** Where the traveler sleeps in this city; days start and end there. null: not set yet. */
  readonly lodging: Lodging | null;
}

/**
 * A hotel, apartment or hostel, as the traveler placed it. Not a pack place: packs have no
 * lodgings, so it is a point and a name the traveler typed. Personal: left out of share links.
 */
export interface Lodging {
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
}

/** Getting from one city to the next. Times are minutes from midnight, local time. */
export interface Transfer {
  readonly mode: TransferMode;
  /** null: not typed, so estimated. */
  readonly depart: number | null;
  readonly arrive: number | null;
  /** OSM id of a station in the old city's pack; null: its main station. */
  readonly fromStation: string | null;
  readonly toStation: string | null;
  /** Free text, e.g. "RJ 73, seat 45". Personal: left out of share links. */
  readonly note: string;
  /** The traveler's choice for the morning in the old city; null: by ride length. */
  readonly morning: boolean | null;
  /** Same for the arrival half in the new city. */
  readonly evening: boolean | null;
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

export const DEFAULT_TRANSFER: Transfer = {
  mode: 'train',
  depart: null,
  arrive: null,
  fromStation: null,
  toStation: null,
  note: '',
  morning: null,
  evening: null,
};

export function newLeg(source: PackSource, days: number): Leg {
  return {
    source,
    packId: null,
    days,
    pins: [],
    exclude: [],
    mustSees: [],
    dayPaces: {},
    plan: null,
    plannerVersion: null,
    places: {},
    lodging: null,
  };
}

export function newTrip(source: PackSource, id: string, now: Date): Trip {
  const stamp = now.toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    title: '',
    startDate: isoDate(now),
    preferences: DEFAULT_PREFERENCES,
    legs: [newLeg(source, 3)],
    transfers: [],
    notes: {},
    visited: {},
    forkedFrom: null,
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
export function weekdayOf(startDate: string, dayIndex = 0): Weekday {
  return ((dateOfDay(startDate, dayIndex).getUTCDay() + 6) % 7) as Weekday;
}

// --- Days of the trip ----------------------------------------------------------------------

/** Calendar days of the whole trip: travel days count once. */
export function tripDays(trip: Pick<Trip, 'legs'>): number {
  return trip.legs.reduce((sum, leg) => sum + leg.days, 0) - (trip.legs.length - 1);
}

/** The calendar day (0-based, from the trip's start) that a leg starts on. */
export function legStart(trip: Pick<Trip, 'legs'>, legIndex: number): number {
  let start = 0;
  for (let i = 0; i < legIndex; i++) start += (trip.legs[i]?.days ?? 1) - 1;
  return start;
}

/** A leg's day: which leg, and which of its days. */
export interface LegDay {
  readonly leg: number;
  readonly dayIndex: number;
}

/** One calendar day: in one city, or a travel day split between two. */
export interface CalendarDay {
  readonly index: number;
  /** One part, or two on a travel day: the morning in the old city, then the new city. */
  readonly parts: readonly LegDay[];
  /** On a travel day, the transfer between its two parts. */
  readonly transfer: number | null;
}

export function calendarDays(trip: Pick<Trip, 'legs'>): CalendarDay[] {
  const days: { parts: LegDay[]; transfer: number | null }[] = [];
  trip.legs.forEach((leg, legIndex) => {
    const start = legStart(trip, legIndex);
    for (let d = 0; d < leg.days; d++) {
      const day = (days[start + d] ??= { parts: [], transfer: null });
      day.parts.push({ leg: legIndex, dayIndex: d });
      if (d === 0 && legIndex > 0) day.transfer = legIndex - 1;
    }
  });
  return days.map((d, index) => ({ index, ...d }));
}

/** The calendar day a leg's day falls on. */
export function calendarIndex(trip: Pick<Trip, 'legs'>, part: LegDay): number {
  return legStart(trip, part.leg) + part.dayIndex;
}

/** What the solver needs for one leg; travel-day windows are added by `route.ts`. */
export function planRequest(trip: Trip, legIndex: number): PlanRequest {
  const leg = trip.legs[legIndex];
  if (!leg) throw new RangeError(`no leg ${legIndex}`);
  return {
    days: leg.days,
    firstWeekday: weekdayOf(trip.startDate, legStart(trip, legIndex)),
    preferences: trip.preferences,
    pins: leg.pins,
    mustInclude: leg.mustSees,
    exclude: leg.exclude,
    dayPaces: leg.dayPaces,
    ...(leg.lodging && { lodging: { lat: leg.lodging.lat, lng: leg.lodging.lng } }),
  };
}

// --- Changing a leg -----------------------------------------------------------------------

export function withLeg(trip: Trip, legIndex: number, change: (leg: Leg) => Leg): Trip {
  return { ...trip, legs: trip.legs.map((leg, i) => (i === legIndex ? change(leg) : leg)) };
}

const FASTER: Readonly<Record<Pace, Pace>> = {
  relaxed: 'normal',
  normal: 'packed',
  packed: 'packed',
};

/** "More time": the day one pace faster than it is, so the rest of it can hold more. */
export function fasterDay(trip: Trip, part: LegDay): Trip {
  return withLeg(trip, part.leg, (leg) => {
    const pace = leg.dayPaces[part.dayIndex] ?? trip.preferences.pace;
    return { ...leg, dayPaces: { ...leg.dayPaces, [part.dayIndex]: FASTER[pace] } };
  });
}

/** Set where the traveler stays in a city, or clear it. */
export function withLodging(trip: Trip, legIndex: number, lodging: Lodging | null): Trip {
  return withLeg(trip, legIndex, (leg) => ({ ...leg, lodging }));
}

/** Remove a place from a leg for good: it is excluded, unpinned and no longer a must-see. */
export function removePlace(trip: Trip, legIndex: number, place: number): Trip {
  return withLeg(trip, legIndex, (leg) => ({
    ...leg,
    exclude: leg.exclude.includes(place) ? leg.exclude : [...leg.exclude, place],
    pins: leg.pins.filter((p) => p.place !== place),
    mustSees: leg.mustSees.filter((p) => p !== place),
  }));
}

/** Pick a must-see in a city to plan its days around, or let it go. A removed place comes back. */
export function toggleMustSee(trip: Trip, legIndex: number, place: number): Trip {
  return withLeg(trip, legIndex, (leg) => {
    const picked = leg.mustSees.includes(place);
    return {
      ...leg,
      mustSees: picked ? leg.mustSees.filter((p) => p !== place) : [...leg.mustSees, place],
      exclude: picked ? leg.exclude : leg.exclude.filter((p) => p !== place),
    };
  });
}

export function isPinned(leg: Leg, place: number): boolean {
  return leg.pins.some((p) => p.place === place);
}

/** Pin a place to a day, or unpin it if it is already pinned. */
export function togglePin(trip: Trip, part: LegDay, place: number): Trip {
  return withLeg(trip, part.leg, (leg) => ({
    ...leg,
    pins: isPinned(leg, place)
      ? leg.pins.filter((p) => p.place !== place)
      : [...leg.pins, { place, dayIndex: part.dayIndex }],
  }));
}

/**
 * Move a planned stop to another day of its city: it is pinned there, so later re-plans keep it
 * on that day. Only the stop's own pin changes; pins of other places stay.
 */
export function moveToDay(trip: Trip, legIndex: number, place: number, toDay: number): Trip {
  return withLeg(trip, legIndex, (leg) => ({
    ...leg,
    pins: [...leg.pins.filter((p) => p.place !== place), { place, dayIndex: toDay }],
  }));
}

/** The other days of a stop's city it can move to, as 0-based days of that city. */
export function moveTargets(trip: Pick<Trip, 'legs'>, part: LegDay): number[] {
  const days = trip.legs[part.leg]?.days ?? 0;
  return Array.from({ length: days }, (_, i) => i).filter((i) => i !== part.dayIndex);
}

/** Fewest calendar days a leg can have: one night, when the trip has more than one city. */
export function minLegDays(trip: Pick<Trip, 'legs'>): number {
  return trip.legs.length > 1 ? 2 : 1;
}

/** Set a leg's calendar days, clamped, dropping pins on days it no longer has. */
export function withLegDays(trip: Trip, legIndex: number, days: number): Trip {
  const clamped = Math.min(Math.max(Math.round(days), minLegDays(trip)), MAX_DAYS);
  return withLeg(trip, legIndex, (leg) => ({
    ...leg,
    days: clamped,
    pins: leg.pins.filter((p) => p.dayIndex < clamped),
  }));
}

// --- Changing the route -------------------------------------------------------------------

/**
 * The trip with a new list of cities. Transfers between two cities that were already next to
 * each other are kept; others start fresh. Every leg of a multi-city trip gets at least a night.
 */
export function withLegs(trip: Trip, legs: readonly Leg[]): Trip {
  const kept = new Map(
    trip.transfers.map((t, i) => [`${trip.legs[i]?.source}>${trip.legs[i + 1]?.source}`, t]),
  );
  const min = legs.length > 1 ? 2 : 1;
  return {
    ...trip,
    legs: legs.map((leg) => (leg.days < min ? { ...leg, days: min } : leg)),
    transfers: legs
      .slice(1)
      .map((leg, i) => kept.get(`${legs[i]?.source}>${leg.source}`) ?? DEFAULT_TRANSFER),
  };
}

/** Add a city at the end, three nights by default. */
export function addLeg(trip: Trip, source: PackSource): Trip {
  if (trip.legs.length >= MAX_LEGS) return trip;
  return withLegs(trip, [...trip.legs, newLeg(source, 4)]);
}

export function removeLeg(trip: Trip, legIndex: number): Trip {
  if (trip.legs.length <= 1) return trip;
  return withLegs(
    trip,
    trip.legs.filter((_, i) => i !== legIndex),
  );
}

/** Move a city one place earlier (-1) or later (+1) in the route. */
export function moveLeg(trip: Trip, legIndex: number, step: -1 | 1): Trip {
  return reorderLeg(trip, legIndex, legIndex + step);
}

/** Move a city to another place in the route (dragged there), with its nights and plan. */
export function reorderLeg(trip: Trip, from: number, to: number): Trip {
  const leg = trip.legs[from];
  if (!leg || from === to || to < 0 || to >= trip.legs.length) return trip;
  const legs = trip.legs.filter((_, i) => i !== from);
  legs.splice(to, 0, leg);
  return withLegs(trip, legs);
}

/** A tap on a city: add it at the end of the route, or drop it if it's in. One always stays. */
export function toggleCity(trip: Trip, source: PackSource): Trip {
  const at = trip.legs.findIndex((leg) => leg.source === source);
  return at === -1 ? addLeg(trip, source) : removeLeg(trip, at);
}

/** Swap a leg's city; its plan, pins and removals belong to the old pack, so they go. */
export function withLegSource(trip: Trip, legIndex: number, source: PackSource): Trip {
  // The lodging was in the old city, so it goes too.
  const legs = trip.legs.map((leg, i) => (i === legIndex ? newLeg(source, leg.days) : leg));
  return withLegs(trip, legs);
}

export function withTransfer(trip: Trip, index: number, change: Partial<Transfer>): Trip {
  return {
    ...trip,
    transfers: trip.transfers.map((t, i) => (i === index ? { ...t, ...change } : t)),
  };
}

// --- Notes, visits, status ----------------------------------------------------------------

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

/**
 * The trip's name, or one made from its route: `routeName` is the cities joined with ` → `,
 * e.g. from `labels.ts`. Past two cities only the first and last are named, to stay short.
 */
export function tripTitle(trip: Trip, routeName: string): string {
  const days = tripDays(trip);
  const cities = routeName.split(' → ');
  const route = cities.length > 2 ? `${cities[0]} to ${cities.at(-1)}` : routeName;
  return trip.title.trim() || `${route}, ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Mark a planned stop visited, or unmark it. Needs the stop's coordinates. */
export function toggleVisited(
  trip: Trip,
  stop: PlannedStop,
  part: LegDay,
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
    date: isoDate(dateOfDay(trip.startDate, calendarIndex(trip, part)), true),
    time: stop.start,
  };
  return { ...trip, visited: { ...trip.visited, [stop.osmId]: visit } };
}

/** A trip as saved before M7.6: one city, its plan at the top level. */
interface TripV1 {
  readonly source: PackSource;
  readonly packId: string | null;
  readonly days: number;
  readonly pins: readonly Pin[];
  readonly exclude: readonly number[];
  readonly mustSees?: readonly number[];
  readonly dayPaces?: Leg['dayPaces'];
  readonly plan: Plan | null;
  readonly plannerVersion?: number | null;
  readonly places: Leg['places'];
}

/**
 * A trip saved before a field existed, brought up to the current shape. A one-city trip from
 * before ADR-017 becomes one leg with no transfers, with nothing for the user to do.
 */
/**
 * A leg saved against a quick-built copy of a city that has a pack of its own (it was found by
 * searching): move it to that pack, and plan it again, since the two number their places apart.
 */
function moveToCuratedPack(leg: Leg): Leg {
  const source = canonicalSource(leg.source);
  if (source === leg.source) return leg;
  return { ...leg, source, packId: null, plan: null, plannerVersion: null, places: {} };
}

export function upgradeTrip(saved: Trip): Trip {
  const raw = saved as Trip & Partial<TripV1>;
  const legs: readonly Leg[] =
    raw.legs ??
    (raw.source
      ? [
          {
            source: raw.source,
            packId: raw.packId ?? null,
            days: raw.days ?? 1,
            pins: raw.pins ?? [],
            exclude: raw.exclude ?? [],
            mustSees: raw.mustSees ?? [],
            dayPaces: raw.dayPaces ?? {},
            plan: raw.plan ?? null,
            plannerVersion: raw.plannerVersion ?? null,
            places: raw.places ?? {},
            lodging: null,
          },
        ]
      : []);
  return {
    schemaVersion: SCHEMA_VERSION,
    id: raw.id,
    title: raw.title ?? '',
    startDate: raw.startDate,
    preferences: raw.preferences,
    legs: legs.map(moveToCuratedPack).map((leg) => ({
      ...leg,
      mustSees: leg.mustSees ?? [],
      dayPaces: leg.dayPaces ?? {},
      plannerVersion: leg.plannerVersion ?? null,
      lodging: leg.lodging ?? null,
    })),
    transfers: raw.transfers ?? [],
    notes: raw.notes ?? {},
    visited: raw.visited ?? {},
    forkedFrom: raw.forkedFrom ?? null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

/** True for a trip written by a newer app than this one: it must not be overwritten here. */
export function isFromNewerApp(trip: unknown): boolean {
  const version = (trip as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof version === 'number' && version > SCHEMA_VERSION;
}

/** Some city's plan was made by an older planner, so a refresh could give a better one. */
export function isOutdated(trip: Trip): boolean {
  return trip.legs.some((leg) => leg.plan !== null && leg.plannerVersion !== PLANNER_VERSION);
}

/** Every city has a plan. */
export function isPlanned(trip: Trip): boolean {
  return trip.legs.every((leg) => leg.plan !== null);
}

/** Which calendar day of the trip `today` (`YYYY-MM-DD`) is, or null when the trip isn't on. */
export function tripDayIndex(trip: Pick<Trip, 'startDate' | 'legs'>, today: string): number | null {
  const days = Math.round(
    (dateOfDay(today, 0).getTime() - dateOfDay(trip.startDate, 0).getTime()) / 86_400_000,
  );
  return days >= 0 && days < tripDays(trip) ? days : null;
}

/** The first stop not yet visited that hasn't ended by `minutes` past midnight. */
export function nextStop(
  day: DayPlan,
  minutes: number,
  visited: Trip['visited'],
): PlannedStop | null {
  return day.stops.find((s) => s.end > minutes && !(s.osmId in visited)) ?? null;
}

/** Where a trip sits in time, for the trips list. */
export function tripTiming(trip: Pick<Trip, 'startDate' | 'legs'>, today: string) {
  if (tripDayIndex(trip, today) !== null) return 'now' as const;
  return trip.startDate > today ? ('upcoming' as const) : ('past' as const);
}
