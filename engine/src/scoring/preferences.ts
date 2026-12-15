import type { Category } from '../pack/types';

/** The interest chips a user can turn up (PRD US-002). */
export const INTERESTS = [
  'museums',
  'art',
  'history',
  'viewpoints',
  'parks',
  'bookshops',
  'vintage',
  'markets',
  'cafes',
  'food',
  'nightlife',
] as const;

export type Interest = (typeof INTERESTS)[number];

/** Which pack categories each interest covers. */
export const INTEREST_CATEGORIES: Readonly<Record<Interest, readonly Category[]>> = {
  museums: ['museum'],
  art: ['gallery'],
  history: ['castle', 'historic', 'monument', 'memorial', 'church'],
  viewpoints: ['viewpoint'],
  parks: ['park', 'zoo'],
  bookshops: ['bookshop'],
  vintage: ['vintage', 'records'],
  markets: ['market'],
  cafes: ['cafe'],
  food: ['restaurant', 'market'],
  nightlife: ['bar', 'nightclub', 'theatre'],
};

export type Pace = 'relaxed' | 'normal' | 'packed';

/** How much entry fees matter. `mid` ignores them. */
export const BUDGETS = ['free', 'mid', 'splurge'] as const;

export type Budget = (typeof BUDGETS)[number];

export interface Preferences {
  /** Weight per interest, 0 (not interested) to 3 (love it). Missing means 0. */
  readonly interests: Readonly<Partial<Record<Interest, number>>>;
  readonly noChains: boolean;
  /** Prefer lesser-known places over famous sights. */
  readonly offBeatenPath: boolean;
  readonly pace: Pace;
  /** Missing means `mid`, so trips saved before budgets existed plan as before. */
  readonly budget?: Budget;
}

export const DEFAULT_PREFERENCES: Preferences = {
  interests: {},
  noChains: false,
  offBeatenPath: false,
  pace: 'normal',
};
