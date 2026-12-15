import type { Category, Place } from '../pack/types';
import {
  INTEREST_CATEGORIES,
  INTERESTS,
  type Budget,
  type Interest,
  type Preferences,
} from './preferences';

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
  | { readonly kind: 'mustSee'; readonly points: number }
  | { readonly kind: 'touristy'; readonly points: number }
  | { readonly kind: 'heritage'; readonly points: number }
  | { readonly kind: 'website'; readonly points: number }
  | { readonly kind: 'hoursListed'; readonly points: number }
  | { readonly kind: 'independent'; readonly points: number }
  | { readonly kind: 'freeEntry'; readonly points: number; readonly source: CostSource }
  | { readonly kind: 'paidEntry'; readonly points: number; readonly source: CostSource }
  | { readonly kind: 'chain'; readonly points: number };

/** `osm`: the place's own fee tag. `category`: a guess from what kind of place it is. */
export type CostSource = 'osm' | 'category';

export interface PlaceScore {
  readonly total: number;
  /** Largest contributions first. */
  readonly factors: readonly ScoreFactor[];
}

/** How much a category is worth before any interest: a rough "is this worth a visit" prior. */
export const CATEGORY_BASE: Readonly<Record<Category, number>> = {
  museum: 1.5,
  viewpoint: 1.5,
  gallery: 1,
  zoo: 1,
  historic: 1,
  // OSM files most palaces as castles (112 in Prague), so the category alone says little.
  castle: 1,
  park: 1,
  market: 1,
  monument: 0.5,
  // 215 in Prague, most with an article: the landmark signal picks out the notable ones.
  church: 0.5,
  attraction: 0.5,
  // Mostly plaques and busts (543 in Prague): only worth a stop when well known or wanted.
  memorial: 0,
  // A theatre is for a performance, which the planner can't book; only for nightlife fans.
  theatre: 0,
  cafe: 0.5,
  restaurant: 0.5,
  bar: 0.5,
  bookshop: 0.5,
  vintage: 0.5,
  records: 0.5,
  nightclub: 0,
};

/** Tag count from which a place with a Wikipedia article counts as a landmark. */
export const LANDMARK_TAG_COUNT = 20;

export const POINTS = {
  /** Per unit of interest weight (weights run 0–3). */
  interest: 1,
  /** Per prominence signal: a Wikipedia article, a tourist-attraction tag, landmark tagging. */
  wellKnown: 1,
  touristAttraction: -1.5,
  encyclopedic: -1,
  /** Curated must-see list: enough to beat a pretty church nearby, not a strong interest. */
  mustSee: 2,
  heritage: 0.5,
  website: 0.25,
  hoursListed: 0.25,
  independent: 0.5,
  /** Large enough that a chain never beats a real alternative. */
  chain: -10,
  /** Free-leaning budget. A tagged fee counts more than a category guess. */
  freeTagged: 1,
  freeGuessed: 0.5,
  paidTagged: -1.5,
  paidGuessed: -1,
  /** Splurge budget: a small nudge towards ticketed sights, never a reason on its own. */
  splurgePaid: 0.5,
} as const;

/**
 * Entry cost by category when OSM has no fee tag. Only categories that are nearly always one
 * or the other: castles, churches and historic sites vary too much to guess, viewpoints include
 * ticketed towers (Prague's bridge and Petřín towers), and food, shops and bars cost whatever
 * you order.
 */
const USUALLY_FREE: ReadonlySet<Category> = new Set(['park', 'monument', 'memorial', 'market']);
const USUALLY_PAID: ReadonlySet<Category> = new Set(['museum', 'gallery', 'zoo']);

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
  // Wikidata alone isn't prominence: nearly every memorial and palace in OSM has a link.
  if (prefs.offBeatenPath) {
    const points =
      (signals.touristAttraction ? POINTS.touristAttraction : 0) +
      (signals.wikipedia ? POINTS.encyclopedic : 0);
    if (points < 0) factors.push({ kind: 'touristy', points });
  } else {
    // Every `attraction` has the tag by definition (zoo enclosures, old trees), so it only
    // counts for places filed under another category.
    const flagged = signals.touristAttraction && place.category !== 'attraction';
    // Heavily mapped places with an article are the landmarks (castle, bridges, big museums).
    const landmark = signals.wikipedia && signals.tagCount >= LANDMARK_TAG_COUNT;
    const signalsFound = Number(signals.wikipedia) + Number(flagged) + Number(landmark);
    if (signalsFound > 0) {
      factors.push({ kind: 'wellKnown', points: signalsFound * POINTS.wellKnown });
    }
    if (place.mustSee) factors.push({ kind: 'mustSee', points: POINTS.mustSee });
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

  const budgetFactor = budgetFactorFor(place, prefs.budget ?? 'mid');
  if (budgetFactor) factors.push(budgetFactor);

  factors.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { total: factors.reduce((sum, f) => sum + f.points, 0), factors };
}

/** Whether entry is paid, from the fee tag or else the category; null when neither says. */
export function entryCost(place: Place): { paid: boolean; source: CostSource } | null {
  if (place.fee !== null) return { paid: place.fee, source: 'osm' };
  if (USUALLY_FREE.has(place.category)) return { paid: false, source: 'category' };
  if (USUALLY_PAID.has(place.category)) return { paid: true, source: 'category' };
  return null;
}

function budgetFactorFor(place: Place, budget: Budget): ScoreFactor | null {
  if (budget === 'mid') return null;
  const cost = entryCost(place);
  if (!cost) return null;
  const { paid, source } = cost;
  if (budget === 'splurge') {
    return paid ? { kind: 'paidEntry', points: POINTS.splurgePaid, source } : null;
  }
  const tagged = source === 'osm';
  return paid
    ? { kind: 'paidEntry', points: tagged ? POINTS.paidTagged : POINTS.paidGuessed, source }
    : { kind: 'freeEntry', points: tagged ? POINTS.freeTagged : POINTS.freeGuessed, source };
}
