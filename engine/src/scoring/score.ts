import type { Category, Place } from '../pack/types';
import { INTEREST_CATEGORIES, INTERESTS, type Interest, type Preferences } from './preferences';

/**
 * One named contribution to a score. The breakdown is the score: `total` is exactly the sum of
 * `points`, and explanations are rendered from these factors.
 */
export type ScoreFactor =
  | { readonly kind: 'category'; readonly points: number; readonly category: Category }
  | {
      readonly kind: 'interest';
      readonly points: number;
      readonly interest: Interest;
      readonly weight: number;
    }
  | { readonly kind: 'wellKnown'; readonly points: number }
  | { readonly kind: 'touristy'; readonly points: number }
  | { readonly kind: 'heritage'; readonly points: number }
  | { readonly kind: 'website'; readonly points: number }
  | { readonly kind: 'hoursListed'; readonly points: number }
  | { readonly kind: 'independent'; readonly points: number }
  | { readonly kind: 'chain'; readonly points: number };

export interface PlaceScore {
  readonly total: number;
  /** Largest contributions first. */
  readonly factors: readonly ScoreFactor[];
}

/** How much a category is worth before any interest: a rough "is this worth a visit" prior. */
export const CATEGORY_BASE: Readonly<Record<Category, number>> = {
  castle: 2,
  museum: 1.5,
  viewpoint: 1.5,
  gallery: 1,
  zoo: 1,
  historic: 1,
  church: 1,
  park: 1,
  market: 1,
  attraction: 1,
  monument: 0.5,
  memorial: 0.5,
  theatre: 0.5,
  cafe: 0.5,
  restaurant: 0.5,
  bar: 0.5,
  bookshop: 0.5,
  vintage: 0.5,
  records: 0.5,
  nightclub: 0,
};

export const POINTS = {
  /** Per unit of interest weight (weights run 0–3). */
  interest: 1,
  wellKnown: 1,
  touristAttraction: -1.5,
  encyclopedic: -1,
  heritage: 0.5,
  website: 0.25,
  hoursListed: 0.25,
  independent: 0.5,
  /** Large enough that a chain never beats a real alternative. */
  chain: -10,
} as const;

/** Categories where "independent vs chain" means something. */
const CHAIN_PRONE: ReadonlySet<Category> = new Set([
  'cafe',
  'restaurant',
  'bar',
  'bookshop',
  'vintage',
  'records',
  'nightclub',
]);

export function scorePlace(place: Place, prefs: Preferences): PlaceScore {
  const factors: ScoreFactor[] = [
    { kind: 'category', points: CATEGORY_BASE[place.category], category: place.category },
  ];

  for (const interest of INTERESTS) {
    const weight = prefs.interests[interest] ?? 0;
    if (weight > 0 && INTEREST_CATEGORIES[interest].includes(place.category)) {
      factors.push({ kind: 'interest', points: weight * POINTS.interest, interest, weight });
    }
  }

  const { signals } = place;
  const encyclopedic = signals.wikipedia || signals.wikidata;
  if (prefs.offBeatenPath) {
    const points =
      (signals.touristAttraction ? POINTS.touristAttraction : 0) +
      (signals.wikipedia ? POINTS.encyclopedic : 0);
    if (points < 0) factors.push({ kind: 'touristy', points });
  } else if (encyclopedic) {
    factors.push({ kind: 'wellKnown', points: POINTS.wellKnown });
  }

  if (signals.heritage) factors.push({ kind: 'heritage', points: POINTS.heritage });
  if (signals.website) factors.push({ kind: 'website', points: POINTS.website });
  if (place.hours !== null) factors.push({ kind: 'hoursListed', points: POINTS.hoursListed });

  if (prefs.noChains && CHAIN_PRONE.has(place.category)) {
    factors.push(
      place.chain
        ? { kind: 'chain', points: POINTS.chain }
        : { kind: 'independent', points: POINTS.independent },
    );
  }

  factors.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { total: factors.reduce((sum, f) => sum + f.points, 0), factors };
}
