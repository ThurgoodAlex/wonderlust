/** Planning assumptions: how long visits take, what a day looks like per pace, meal windows. */
import type { Category, Place, Weekday } from '../pack/types';
import type { Pace } from '../scoring/preferences';

/** Typical time spent at each kind of place, in minutes. */
export const VISIT_MINUTES: Readonly<Record<Category, number>> = {
  zoo: 150,
  museum: 90,
  gallery: 60,
  // Mostly palaces: a courtyard, a garden or a short tour.
  castle: 60,
  park: 45,
  market: 45,
  cafe: 40,
  restaurant: 60,
  bar: 60,
  nightclub: 90,
  historic: 30,
  church: 25,
  bookshop: 30,
  vintage: 30,
  records: 30,
  attraction: 30,
  theatre: 20,
  viewpoint: 20,
  monument: 15,
  memorial: 15,
};

export interface PaceRules {
  /** Earliest start of the first visit, minutes from midnight. */
  readonly dayStart: number;
  /** Latest end of the last visit. */
  readonly dayEnd: number;
  /** Walking plus visiting, per day. Waiting for a place to open doesn't count. */
  readonly budgetMinutes: number;
  /**
   * Whether meals count toward the budget. On a relaxed day they do, so the day keeps free time;
   * on busier days they don't, so meals don't crowd sights out of the afternoon.
   */
  readonly mealsInBudget: boolean;
  /** Sightseeing stops per day, not counting meals. */
  readonly maxStops: number;
  /** Longest single walk between stops. Without transit, longer legs make a day a slog. */
  readonly maxLegMinutes: number;
}

export const PACES: Readonly<Record<Pace, PaceRules>> = {
  relaxed: {
    dayStart: 10 * 60,
    dayEnd: 20 * 60 + 30,
    budgetMinutes: 330,
    mealsInBudget: true,
    maxStops: 5,
    maxLegMinutes: 20,
  },
  normal: {
    dayStart: 9 * 60 + 30,
    dayEnd: 21 * 60 + 30,
    budgetMinutes: 450,
    mealsInBudget: false,
    maxStops: 8,
    maxLegMinutes: 30,
  },
  packed: {
    dayStart: 9 * 60,
    dayEnd: 22 * 60,
    budgetMinutes: 570,
    mealsInBudget: false,
    maxStops: 10,
    maxLegMinutes: 35,
  },
};

export type Meal = 'breakfast' | 'lunch' | 'dinner';

export interface MealRules {
  /** The meal must start within [earliestStart, latestStart]. */
  readonly earliestStart: number;
  readonly latestStart: number;
  readonly categories: ReadonlySet<Category>;
  readonly minutes: number;
}

/** In the order a day eats them. */
export const MEAL_ORDER: readonly Meal[] = ['breakfast', 'lunch', 'dinner'];

export const MEALS: Readonly<Record<Meal, MealRules>> = {
  // A coffee and pastry to start the day, so nobody walks until noon on an empty stomach.
  breakfast: {
    earliestStart: 8 * 60,
    latestStart: 10 * 60 + 30,
    categories: new Set(['cafe']),
    minutes: 30,
  },
  lunch: {
    earliestStart: 12 * 60,
    latestStart: 14 * 60,
    categories: new Set(['restaurant', 'cafe', 'market']),
    minutes: 60,
  },
  dinner: {
    earliestStart: 18 * 60,
    latestStart: 20 * 60,
    categories: new Set(['restaurant']),
    minutes: 75,
  },
};

/**
 * Food stops: every meal, plus a café or restaurant planned as a visit. Two of them need this
 * long between them (end to start), so a plan never has back-to-back meals.
 */
export const FOOD_CATEGORIES: ReadonlySet<Category> = new Set(['cafe', 'restaurant']);
export const MIN_MINUTES_BETWEEN_FOOD = 120;

/**
 * Places that are inside, for a rainy afternoon. Markets, castles and attractions are left out:
 * too many of them are open-air courtyards and stalls.
 */
export const INDOOR: ReadonlySet<Category> = new Set([
  'museum',
  'gallery',
  'theatre',
  'cafe',
  'restaurant',
  'bar',
  'nightclub',
  'bookshop',
  'vintage',
  'records',
  'church',
]);

/** Longest walk between stops for the rest of a day when the traveler is tired or it's raining. */
export const TIRED_MAX_WALK_MINUTES = 15;

/** A night has one show or club in it: a second would overlap the first in real life. */
export const ONE_PER_DAY: ReadonlySet<Category> = new Set(['theatre', 'nightclub']);

/** Restaurants are only planned as meals, so a day never has three of them in a row. */
export const MEAL_ONLY: ReadonlySet<Category> = new Set(['restaurant']);

const ALWAYS_OPEN: readonly (readonly [number, number])[] = [[0, 24 * 60]];

/**
 * Hours assumed when OSM has none. Outdoor places are taken as always open; indoor ones get a
 * conservative window so a plan doesn't depend on a guess about late opening. null: never plan
 * the place without real hours.
 */
const ASSUMED_HOURS: Readonly<Record<Category, readonly [number, number] | 'always' | null>> = {
  park: 'always',
  viewpoint: 'always',
  monument: 'always',
  memorial: 'always',
  historic: 'always',
  attraction: 'always',
  castle: 'always',
  museum: [10 * 60, 17 * 60],
  gallery: [10 * 60, 17 * 60],
  zoo: [10 * 60, 17 * 60],
  church: [10 * 60, 17 * 60],
  theatre: [18 * 60, 22 * 60],
  market: [9 * 60, 17 * 60],
  cafe: [9 * 60, 18 * 60],
  restaurant: [12 * 60, 21 * 60 + 30],
  bookshop: [10 * 60, 18 * 60],
  vintage: [10 * 60, 18 * 60],
  records: [10 * 60, 18 * 60],
  bar: [18 * 60, 23 * 60],
  nightclub: null,
};

export interface OpenWindows {
  /** [opens, closes] in minutes from midnight on that weekday, in order. */
  readonly windows: readonly (readonly [number, number])[];
  /** True when the pack has no hours and these are the assumed ones. */
  readonly assumed: boolean;
}

export type Daypart = 'any' | 'evening';

/**
 * When in the day each kind of place belongs, for every city. Nightlife is for the evening:
 * many OSM bars are pubs that open at 11, and theatres list box office hours, which would
 * otherwise let a night out land between a museum and lunch.
 */
export const DAYPARTS: Readonly<Record<Category, Daypart>> = {
  bar: 'evening',
  nightclub: 'evening',
  theatre: 'evening',
  zoo: 'any',
  museum: 'any',
  gallery: 'any',
  castle: 'any',
  park: 'any',
  market: 'any',
  cafe: 'any',
  restaurant: 'any',
  historic: 'any',
  church: 'any',
  bookshop: 'any',
  vintage: 'any',
  records: 'any',
  attraction: 'any',
  viewpoint: 'any',
  monument: 'any',
  memorial: 'any',
};

/**
 * Events that only happen after dark, whatever OSM files them under. A pack keeps names but not
 * every tag, so these are matched by name.
 */
export const NIGHT_ONLY_NAME = /stargaz|star party|night (tour|walk|market)|ghost tour/i;
export const EVENING_START = 17 * 60;

export function daypart(place: Place): Daypart {
  return NIGHT_ONLY_NAME.test(place.name) ? 'evening' : DAYPARTS[place.category];
}

export function openWindows(place: Place, weekday: Weekday): OpenWindows {
  const { windows, assumed } = listedOrAssumed(place, weekday);
  if (daypart(place) === 'any') return { windows, assumed };
  return {
    windows: windows
      .map(([opens, closes]) => [Math.max(opens, EVENING_START), closes] as const)
      .filter(([opens, closes]) => opens < closes),
    assumed,
  };
}

function listedOrAssumed(place: Place, weekday: Weekday): OpenWindows {
  if (place.hours !== null) {
    return {
      windows: place.hours
        .filter(([day]) => day === weekday)
        .map(([, opens, closes]) => [opens, closes] as const),
      assumed: false,
    };
  }
  const assumed = ASSUMED_HOURS[place.category];
  if (assumed === 'always') return { windows: ALWAYS_OPEN, assumed: true };
  return { windows: assumed === null ? [] : [assumed], assumed: true };
}
