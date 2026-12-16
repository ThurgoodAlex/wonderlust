import { formatTime } from '@wonderlust/engine';
import { cityName } from './labels';
import { calendarDays, dateOfDay, type Trip } from './trip';

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

/** A day as the trip outline lists it. */
export interface OutlineDay {
  /** The calendar day, from the trip's start. */
  readonly index: number;
  /** On a travel day: the ride and the two cities. */
  readonly travel: { readonly transfer: number; readonly from: number; readonly to: number } | null;
  /** Stops across the whole day (both halves of a travel day). */
  readonly stops: number;
  /** The day's sights, not its meals, in order: enough to recognise the day by. */
  readonly highlights: readonly string[];
}

export interface OutlineCity {
  readonly leg: number;
  readonly days: readonly OutlineDay[];
}

/**
 * The whole trip at a glance: each city with its days. A travel day is listed once, under the
 * city being left, since that's where the day starts.
 */
export function tripOutline(trip: Trip): OutlineCity[] {
  const cities = trip.legs.map((_, leg): { leg: number; days: OutlineDay[] } => ({
    leg,
    days: [],
  }));
  for (const day of calendarDays(trip)) {
    const [first, second] = day.parts;
    if (!first) continue;
    const stops = day.parts.flatMap((p) => trip.legs[p.leg]?.plan?.days[p.dayIndex]?.stops ?? []);
    cities[first.leg]?.days.push({
      index: day.index,
      travel:
        second && day.transfer !== null
          ? { transfer: day.transfer, from: first.leg, to: second.leg }
          : null,
      stops: stops.length,
      highlights: stops.filter((s) => s.role === 'visit').map((s) => s.name),
    });
  }
  return cities;
}

/** e.g. `{ short: 'Sat 19', city: 'Vienna' }`, or `Prague → Vienna` on a travel day. */
export function dayHeading(trip: Trip, index: number): { short: string; city: string } {
  const day = calendarDays(trip)[index];
  const city = (day?.parts ?? [])
    .map((p) => cityName(trip.legs[p.leg]?.source ?? 'demo'))
    .join(' → ');
  const date = dateOfDay(trip.startDate, index);
  return { short: `${WEEKDAY.format(date)} ${date.getUTCDate()}`, city };
}

/** e.g. `11 stops · 10am – 8pm · 54 min on foot`. */
export function daySummary(trip: Trip, index: number): string {
  const day = calendarDays(trip)[index];
  const plans = (day?.parts ?? []).flatMap((p) => {
    const plan = trip.legs[p.leg]?.plan?.days[p.dayIndex];
    return plan ? [plan] : [];
  });
  const stops = plans.flatMap((p) => p.stops);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return 'Nothing planned';
  const walk = Math.round(plans.reduce((sum, p) => sum + p.walkMinutes, 0));
  const count = `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}`;
  return `${count} · ${formatTime(first.start)} – ${formatTime(last.end)} · ${walk} min on foot`;
}
