import type { Category, OpeningInterval, Weekday } from '../pack/types';
import type { Interest } from '../scoring/preferences';
import type { Meal } from '../solver/rules';
import type { PlannedStop, StopFactor } from '../solver/solve';

/** Factors at least this big make the why; smaller ones only when nothing else does. */
const NOTABLE_POINTS = 0.5;
const MAX_REASONS = 3;

export const MEAL_LABELS: Readonly<Record<Meal, string>> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const CATEGORY_NOUNS: Readonly<Record<Category, string>> = {
  museum: 'a museum',
  gallery: 'a gallery',
  zoo: 'a zoo',
  viewpoint: 'a viewpoint',
  castle: 'a castle',
  historic: 'a historic site',
  monument: 'a monument',
  theatre: 'a theatre',
  park: 'a park or garden',
  market: 'a market',
  cafe: 'a café',
  restaurant: 'a restaurant',
  bar: 'a bar',
  nightclub: 'a club',
  bookshop: 'a bookshop',
  vintage: 'a vintage or antique shop',
  records: 'a record shop',
  attraction: 'an attraction',
  memorial: 'a memorial',
  church: 'a church',
};

/**
 * A stop's `why`, rendered from its score breakdown and schedule (PRD §4.4). Only real
 * factors appear, each with its points, so the text is the score.
 */
export function explainStop(
  stop: Omit<PlannedStop, 'why'>,
  previous: Pick<PlannedStop, 'name'> | undefined,
  weekday: Weekday,
): string {
  const parts: string[] = [];
  const reasons = topReasons(stop.factors);
  if (reasons.length) parts.push(`Picked because: ${reasons.join(', ')}`);

  if (stop.hoursAssumed) parts.push('opening hours not listed, check before going');
  else if (stop.closes < 24 * 60) {
    parts.push(`open until ${formatTime(stop.closes)} on ${WEEKDAYS[weekday]} (fits)`);
  }

  parts.push(
    previous
      ? `${Math.max(1, Math.round(stop.walkMinutesFromPrevious))} min ${stop.byBoat ? 'by boat' : 'walk'} from ${previous.name}`
      : 'first stop of the day',
  );

  const prefix =
    (stop.pinned ? 'Pinned by you. ' : '') +
    (stop.role === 'visit' ? '' : `${MEAL_LABELS[stop.role]}. `);
  return `${prefix}${parts.join('; ')}.`;
}

function topReasons(factors: readonly StopFactor[]): string[] {
  const positive = factors.filter((f) => f.points > 0).sort((a, b) => b.points - a.points);
  const notable = positive.filter((f) => f.points >= NOTABLE_POINTS);
  const top = (notable.length ? notable : positive).slice(0, MAX_REASONS);
  // The budget chip is the user's own setting, so its effect always shows, even when small.
  const budget = positive.find((f) => f.kind === 'freeEntry' || f.kind === 'paidEntry');
  if (budget && !top.includes(budget)) top.push(budget);
  return top.map((f) => `${describe(f)} (+${Number(f.points.toFixed(2))})`);
}

function describe(factor: StopFactor): string {
  switch (factor.kind) {
    case 'category':
      return CATEGORY_NOUNS[factor.category];
    case 'interest':
      return `matches your interest in ${factor.interest}`;
    case 'wellKnown':
      return 'well known';
    case 'mustSee':
      return 'a must-see sight';
    case 'heritage':
      return 'heritage-listed';
    case 'website':
      return 'has a website';
    case 'hoursListed':
      return 'opening hours listed';
    case 'independent':
      return 'independent, not a chain';
    case 'freeEntry':
      return factor.source === 'osm' ? 'free entry' : 'usually free to visit';
    case 'paidEntry':
      // Only positive on a splurge budget.
      return factor.source === 'osm'
        ? 'paid entry, fine on a splurge'
        : 'usually ticketed, fine on a splurge';
    case 'touristy':
    case 'chain':
    case 'repeatCategory':
      // Penalties are never positive, so topReasons never asks for these.
      return factor.kind;
  }
}

/** Minutes from midnight as a 12-hour clock: 8am, 5:30pm, noon, midnight. Wraps past 24h. */
export function formatTime(minutes: number): string {
  const total = Math.round(minutes) % (24 * 60);
  if (total === 0) return 'midnight';
  if (total === 12 * 60) return 'noon';
  const hours24 = Math.floor(total / 60);
  const mins = total % 60;
  const suffix = hours24 < 12 ? 'am' : 'pm';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}${mins ? `:${String(mins).padStart(2, '0')}` : ''}${suffix}`;
}

/** Interests as a traveler says them: "you like …". */
const INTEREST_PHRASES: Readonly<Record<Interest, string>> = {
  museums: 'museums',
  history: 'history',
  art: 'art',
  viewpoints: 'views',
  parks: 'parks',
  food: 'food',
  cafes: 'cafés',
  nightlife: 'nights out',
  bookshops: 'bookshops',
  vintage: 'vintage shops',
  markets: 'markets',
};

/**
 * Why a stop is in the plan, in a traveler's words and with no points: its real factors,
 * strongest first, a must-see always first. Bookkeeping factors (a website, listed hours) are
 * left out; what the place is only shows when nothing else does.
 */
export function travelerReasons(
  factors: readonly StopFactor[],
  options: { readonly picked?: boolean } = {},
): string[] {
  const positive = factors.filter((f) => f.points > 0).sort((a, b) => b.points - a.points);
  const mustSee = positive.filter((f) => f.kind === 'mustSee');
  const rest = positive.filter(
    (f) =>
      f.kind !== 'mustSee' &&
      f.kind !== 'category' &&
      f.kind !== 'website' &&
      f.kind !== 'hoursListed',
  );
  const reasons = [...mustSee, ...rest].slice(0, MAX_REASONS);
  const chosen = reasons.length
    ? reasons
    : positive.filter((f) => f.kind === 'category').slice(0, 1);
  return chosen.map((f) => travelerPhrase(f, options.picked ?? false));
}

function travelerPhrase(factor: StopFactor, picked: boolean): string {
  switch (factor.kind) {
    case 'mustSee':
      return picked ? 'one of your must-sees' : 'one of the city’s must-sees';
    case 'interest':
      return `you like ${INTEREST_PHRASES[factor.interest]}`;
    default:
      return describe(factor);
  }
}

/**
 * One weekday's opening times from parsed hours, e.g. `10am – 6pm` or `9am – noon, 2pm –
 * 5pm`; `closed`; `open all day`. null when the hours aren't known.
 */
export function openingTimes(
  hours: readonly OpeningInterval[] | null,
  weekday: Weekday,
): string | null {
  if (hours === null) return null;
  const today = hours.filter(([day]) => day === weekday).sort((a, b) => a[1] - b[1]);
  if (today.length === 0) return 'closed';
  if (today.some(([, opens, closes]) => opens <= 0 && closes >= 24 * 60)) return 'open all day';
  return today
    .map(([, opens, closes]) => `${formatTime(opens)} – ${formatTime(closes)}`)
    .join(', ');
}
