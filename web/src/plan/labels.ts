import { INTERESTS, type Budget, type Interest, type Pace } from '@wonderlust/engine';
import { PACK_SOURCES } from '../solver/packs';
import { dateOfDay, type Trip } from './trip';

/** Words the app shows for trips and preferences. Pure, so it is unit-tested. */

export const INTEREST_LABELS: Readonly<Record<Interest, string>> = {
  museums: 'Museums',
  art: 'Art',
  history: 'History',
  viewpoints: 'Viewpoints',
  parks: 'Parks',
  bookshops: 'Bookshops',
  vintage: 'Vintage & records',
  markets: 'Markets',
  cafes: 'Cafés',
  food: 'Food',
  nightlife: 'Nightlife',
};

export const PACES: readonly { pace: Pace; label: string; hint: string }[] = [
  { pace: 'relaxed', label: 'Relaxed', hint: 'Late starts, long stops' },
  { pace: 'normal', label: 'Normal', hint: 'A full, easy day' },
  { pace: 'packed', label: 'Packed', hint: 'See as much as you can' },
];

export const BUDGET_OPTIONS: readonly { budget: Budget; label: string; hint: string }[] = [
  { budget: 'free', label: 'Free-leaning', hint: 'Free entry and parks first' },
  { budget: 'mid', label: 'Mid', hint: 'Fees don’t matter' },
  { budget: 'splurge', label: 'Splurge', hint: 'Happy to buy tickets' },
];

const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const YEAR = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'UTC' });

export function cityName(trip: Pick<Trip, 'source'>): string {
  return trip.source === 'demo'
    ? 'Demo city'
    : (PACK_SOURCES.find((p) => p.source === trip.source)?.label ?? trip.source);
}

/** e.g. `Sep 14 – 16, 2027`, or `Sep 30 – Oct 2, 2027`. */
export function dateRange(trip: Pick<Trip, 'startDate' | 'days'>): string {
  const first = dateOfDay(trip.startDate, 0);
  const last = dateOfDay(trip.startDate, trip.days - 1);
  const end = SHORT.format(last);
  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  const tail = trip.days === 1 ? '' : ` – ${sameMonth ? end.split(' ')[1] : end}`;
  return `${SHORT.format(first)}${tail}, ${YEAR.format(last)}`;
}

/** A one-line summary of what the plan is tuned for, for the plan header. */
export function tasteSummary(trip: Trip): string {
  const prefs = trip.preferences;
  const pace = PACES.find((p) => p.pace === prefs.pace)?.label ?? prefs.pace;
  const liked = INTERESTS.filter((i) => (prefs.interests[i] ?? 0) > 0)
    .sort((a, b) => (prefs.interests[b] ?? 0) - (prefs.interests[a] ?? 0))
    .map((i) => INTEREST_LABELS[i]);
  const budget = prefs.budget ?? 'mid';
  const extras = [
    budget !== 'mid' && BUDGET_OPTIONS.find((b) => b.budget === budget)?.label.toLowerCase(),
    prefs.noChains && 'no chains',
    prefs.offBeatenPath && 'off the beaten path',
  ];
  return [`${pace} pace`, ...liked.slice(0, 3), ...extras.filter(Boolean)].join(' · ');
}

/** Shorter waits read as a slow walk or a long look, not as time to fill. */
export const FREE_TIME_MIN_MINUTES = 45;

/**
 * The free time before a stop: the wait between arriving and the stop starting (it opens later,
 * or it's a meal with a set time), e.g. `1 h 30 min free`. Null when the wait is short.
 */
export function freeTimeBefore(stop: {
  readonly arrive: number;
  readonly start: number;
}): string | null {
  const minutes = Math.round(stop.start - stop.arrive);
  if (minutes < FREE_TIME_MIN_MINUTES) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts = [hours > 0 ? `${hours} h` : '', rest > 0 ? `${rest} min` : ''].filter(Boolean);
  return `${parts.join(' ')} free before this`;
}
