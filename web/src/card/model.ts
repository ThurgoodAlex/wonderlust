import { CATEGORY_LABELS, formatTime, MEAL_LABELS } from '@wonderlust/engine';
import { dateOfDay, tripTitle, type Trip } from '../plan/trip';
import { dayColor } from '../components/dayColors';

/** What a trip card shows (PRD US-017): the plan's own stops, what they are and why, nothing added. */
export interface CardModel {
  readonly title: string;
  readonly city: string;
  /** e.g. `Sep 14 – 16, 2027`. */
  readonly dates: string;
  readonly days: readonly CardDay[];
  readonly totalStops: number;
  readonly totalWalkMinutes: number;
  /** Shown on every card: places come from OpenStreetMap (ODbL). */
  readonly attribution: string;
  /** The trip uses the fictional demo pack; cards say so. */
  readonly demo: boolean;
}

export interface CardDay {
  readonly dayIndex: number;
  /** e.g. `Tuesday, Sep 14`. */
  readonly date: string;
  readonly color: string;
  /** The neighbourhood most of the day's stops are in, if any. */
  readonly area: string;
  readonly walkMinutes: number;
  readonly busyMinutes: number;
  readonly stops: readonly CardStop[];
}

export interface CardStop {
  readonly number: number;
  /** e.g. `10am–11:30am`. */
  readonly time: string;
  readonly name: string;
  readonly kind: string;
  /** What the place is, from the pack's real data; empty when it has nothing. */
  readonly about: string;
  readonly meal: string | null;
  readonly why: string;
  readonly note: string;
  readonly lat: number | null;
  readonly lng: number | null;
}

export interface CardContext {
  readonly city: string;
  readonly attribution: string;
  readonly demo: boolean;
}

const DAY_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const MONTH_DAY = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** The card content for a planned trip, or null if it has no plan yet. */
export function buildCardModel(trip: Trip, context: CardContext): CardModel | null {
  const plan = trip.plan;
  if (!plan) return null;
  const days = plan.days.map((day): CardDay => {
    const stops = day.stops.map((stop, i): CardStop => {
      const info = trip.places[stop.place];
      return {
        number: i + 1,
        time: `${formatTime(stop.start)}–${formatTime(stop.end)}`,
        name: stop.name,
        kind: [info?.description?.kind ?? CATEGORY_LABELS[stop.category], info?.neighborhood]
          .filter(Boolean)
          .join(' · '),
        about: info?.description?.text ?? '',
        meal: stop.role === 'visit' ? null : MEAL_LABELS[stop.role],
        why: stop.why,
        note: trip.notes[stop.osmId]?.trim() ?? '',
        lat: info?.lat ?? null,
        lng: info?.lng ?? null,
      };
    });
    return {
      dayIndex: day.dayIndex,
      date: DAY_DATE.format(dateOfDay(trip.startDate, day.dayIndex)),
      color: dayColor(day.dayIndex),
      area: mostCommon(day.stops.map((s) => trip.places[s.place]?.neighborhood ?? '')),
      walkMinutes: Math.round(day.walkMinutes),
      busyMinutes: Math.round(day.walkMinutes + day.visitMinutes),
      stops,
    };
  });
  return {
    title: tripTitle(trip, context.city),
    city: context.city,
    dates: dateRange(trip.startDate, plan.days.length),
    days,
    totalStops: days.reduce((n, d) => n + d.stops.length, 0),
    totalWalkMinutes: days.reduce((n, d) => n + d.walkMinutes, 0),
    attribution: usesWikipedia(trip)
      ? `${context.attribution}; text from Wikipedia, CC BY-SA 4.0`
      : context.attribution,
    demo: context.demo,
  };
}

function usesWikipedia(trip: Trip): boolean {
  return Object.values(trip.places).some((p) => p.description?.wikipediaTitle);
}

/** `Sep 14 – 16, 2027`, `Sep 30 – Oct 2, 2027` or `Sep 14, 2027`. */
export function dateRange(startDate: string, days: number): string {
  const first = dateOfDay(startDate, 0);
  const last = dateOfDay(startDate, Math.max(days, 1) - 1);
  const year = last.getUTCFullYear();
  if (days <= 1) return `${MONTH_DAY.format(first)}, ${year}`;
  const end =
    first.getUTCMonth() === last.getUTCMonth() ? String(last.getUTCDate()) : MONTH_DAY.format(last);
  const startYear = first.getUTCFullYear() === year ? '' : `, ${first.getUTCFullYear()}`;
  return `${MONTH_DAY.format(first)}${startYear} – ${end}, ${year}`;
}

/** The most frequent non-empty value; ties go to the one seen first. */
function mostCommon(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = '';
  let bestCount = 0;
  for (const [v, n] of counts) {
    if (n > bestCount) {
      best = v;
      bestCount = n;
    }
  }
  return best;
}
