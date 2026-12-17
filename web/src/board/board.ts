import { formatTime, haversineMeters } from '@wonderlust/engine';
import { dayColor } from '../components/dayColors';
import { cityName, routeName } from '../plan/labels';
import { knownCity } from '../plan/onDemand';
import {
  calendarDays,
  dateOfDay,
  legStart,
  tripTitle,
  type Trip,
  type VisitedStop,
} from '../plan/trip';
import type { PackSource } from '../solver/protocol';

/**
 * The travel board (PRD US-024 to US-027): everywhere the user has been, their stats and
 * upcoming trips, all from trips saved on this device. Pure, so it is unit-tested.
 */

/** Where each pack's city is. The demo pack is fictional, so it never counts. */
const CURATED_PLACES: Readonly<Record<string, { city: string; country: string }>> = {
  prague: { city: 'Prague', country: 'Czechia' },
  vienna: { city: 'Vienna', country: 'Austria' },
  salzburg: { city: 'Salzburg', country: 'Austria' },
  munich: { city: 'Munich', country: 'Germany' },
  'new-york': { city: 'New York', country: 'United States' },
};

const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

/** Where a pack's city is; null for the fictional demo and for cities we don't know yet. */
export function packPlace(source: PackSource): { city: string; country: string } | null {
  const curated = CURATED_PLACES[source];
  if (curated) return curated;
  const city = knownCity(source);
  if (!city?.country) return null;
  return { city: city.name, country: COUNTRY_NAMES.of(city.country) ?? city.country };
}

/**
 * Straight-line distance between visits, times the pack's detour factor, as walked
 * distance. Visited stops don't keep their real walking legs, so this is an estimate.
 */
export const DETOUR_FACTOR = 1.3;

export interface RouteStop {
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
  /** e.g. `10am`, shown on replay cards. */
  readonly time: string;
}

export interface RouteDay {
  /** e.g. `Day 2 · Tue, Sep 15`. */
  readonly label: string;
  /**
   * Where the replay camera looks: the day's city (`Vienna`), or both on a travel day
   * (`Vienna → Salzburg`), so a replay moves city by city and pulls back for each ride.
   */
  readonly scene: string;
  readonly color: string;
  readonly stops: readonly RouteStop[];
}

export interface BoardTrip {
  readonly id: string;
  readonly title: string;
  /** The cities, e.g. `Prague → Vienna`. */
  readonly city: string;
  readonly sources: readonly PackSource[];
  readonly startDate: string;
  /** Visited stops by day if there are any, else the planned days. */
  readonly route: readonly RouteDay[];
  readonly visitedCount: number;
  /** Planned, starts today or later, and nothing visited yet: drawn dotted. */
  readonly upcoming: boolean;
}

export interface BoardStats {
  readonly countries: number;
  readonly cities: number;
  /** Trips with at least one visited stop. */
  readonly trips: number;
  readonly places: number;
  readonly walkedKm: number;
}

export interface Board {
  readonly trips: readonly BoardTrip[];
  readonly stats: BoardStats;
  /** Saved demo-city trips, left off the board because their places aren't real. */
  readonly demoTrips: number;
}

const SHORT_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** `today` is the local date, `YYYY-MM-DD`. */
export function buildBoard(trips: readonly Trip[], today: string): Board {
  const real = trips.filter((t) => t.legs.some((leg) => packPlace(leg.source) !== null));
  const boardTrips = real
    .map((trip) => boardTrip(trip, today))
    .filter((t) => t.visitedCount > 0 || t.upcoming)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const visitedTrips = real.filter((t) => Object.keys(t.visited).length > 0);
  const places = new Set(visitedTrips.flatMap((t) => Object.keys(t.visited)));
  const where = visitedTrips.flatMap(visitedPlaces);
  return {
    trips: boardTrips,
    stats: {
      countries: new Set(where.map((p) => p.country)).size,
      cities: new Set(where.map((p) => p.city)).size,
      trips: visitedTrips.length,
      places: places.size,
      walkedKm: Math.round(sum(visitedTrips.map(walkedMeters)) / 100) / 10,
    },
    demoTrips: trips.length - real.length,
  };
}

/** The real cities of a trip that have a visit on one of their days. */
function visitedPlaces(trip: Trip): { city: string; country: string }[] {
  const dates = new Set(Object.values(trip.visited).map((v) => v.date));
  return trip.legs.flatMap((leg, i) => {
    const place = packPlace(leg.source);
    const start = legStart(trip, i);
    const days = Array.from({ length: leg.days }, (_, d) =>
      dateOfDay(trip.startDate, start + d)
        .toISOString()
        .slice(0, 10),
    );
    return place && days.some((d) => dates.has(d)) ? [place] : [];
  });
}

function boardTrip(trip: Trip, today: string): BoardTrip {
  const visitedCount = Object.keys(trip.visited).length;
  const city = routeName(trip);
  return {
    id: trip.id,
    title: tripTitle(trip, city),
    city,
    sources: trip.legs.map((leg) => leg.source).filter((s) => packPlace(s) !== null),
    startDate: trip.startDate,
    route: tripRoute(trip),
    visitedCount,
    upcoming:
      visitedCount === 0 && trip.legs.every((leg) => leg.plan !== null) && trip.startDate >= today,
  };
}

/** A trip's route for the map and the replay: what was visited, else what is planned. */
export function tripRoute(trip: Trip): RouteDay[] {
  const visits = Object.values(trip.visited);
  if (visits.length) {
    return [...byDate(visits)].map(([date, stops]) => {
      const dayIndex = daysBetween(trip.startDate, date);
      return {
        label: `Day ${dayIndex + 1} · ${SHORT_DATE.format(dateOfDay(date, 0))}`,
        scene: sceneOf(trip, dayIndex),
        color: dayColor(dayIndex),
        stops: stops.map((v) => ({
          name: v.name,
          lat: v.lat,
          lng: v.lng,
          time: formatTime(v.time),
        })),
      };
    });
  }
  return calendarDays(trip).map((day) => ({
    label: `Day ${day.index + 1} · ${SHORT_DATE.format(dateOfDay(trip.startDate, day.index))}`,
    scene: sceneOf(trip, day.index),
    color: dayColor(day.index),
    // A travel day's stops in both cities, in time order: the morning comes first.
    stops: day.parts.flatMap(({ leg, dayIndex }) => {
      const city = trip.legs[leg];
      return (city?.plan?.days[dayIndex]?.stops ?? []).flatMap((stop) => {
        const info = city?.places[stop.place];
        return info
          ? [{ name: stop.name, lat: info.lat, lng: info.lng, time: formatTime(stop.start) }]
          : [];
      });
    }),
  }));
}

/** The cities of a calendar day, joined: one, or two on a travel day. */
function sceneOf(trip: Trip, dayIndex: number): string {
  const day = calendarDays(trip)[dayIndex];
  return (day?.parts ?? []).map((p) => cityName(trip.legs[p.leg]?.source ?? 'demo')).join(' → ');
}

function walkedMeters(trip: Trip): number {
  let meters = 0;
  for (const stops of byDate(Object.values(trip.visited)).values()) {
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1];
      const b = stops[i];
      if (a && b) meters += haversineMeters(a, b) * DETOUR_FACTOR;
    }
  }
  return meters;
}

/** Visits grouped by date in date order, each day's in time order. */
function byDate(visits: readonly VisitedStop[]): Map<string, VisitedStop[]> {
  const sorted = [...visits].sort((a, b) => a.date.localeCompare(b.date) || a.time - b.time);
  const days = new Map<string, VisitedStop[]>();
  for (const visit of sorted) days.set(visit.date, [...(days.get(visit.date) ?? []), visit]);
  return days;
}

function daysBetween(from: string, to: string): number {
  return Math.round((dateOfDay(to, 0).getTime() - dateOfDay(from, 0).getTime()) / 86_400_000);
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
