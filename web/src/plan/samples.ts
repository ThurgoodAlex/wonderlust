import {
  haversineMeters,
  INTERESTS,
  type Interest,
  type LatLng,
  type PlanRequest,
  type Preferences,
} from '@wonderlust/engine';
import { weekdayOf } from './trip';

/**
 * Taste by example: instead of a form, New trip shows a few sample days, each planned by the
 * real solver from the city's pack for one kind of traveller. The ones the user likes tell
 * the planner what they're into. Profiles name interests, not places, so they work in any city.
 */
export interface SampleProfile {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  readonly interests: Readonly<Partial<Record<Interest, number>>>;
  readonly noChains: boolean;
  readonly offBeatenPath: boolean;
  /** Built around the city's must-sees, so it shows the sights the city is known for. */
  readonly aroundMustSees: boolean;
}

export const SAMPLE_PROFILES: readonly SampleProfile[] = [
  {
    id: 'sights',
    title: 'The big sights',
    blurb: 'Castles, old squares and the museums everyone talks about.',
    interests: { history: 3, museums: 3, viewpoints: 1 },
    noChains: false,
    offBeatenPath: false,
    aroundMustSees: true,
  },
  {
    id: 'slow',
    title: 'Coffee & bookshops',
    blurb: 'Slow mornings, small shops and nothing from a chain.',
    interests: { cafes: 3, bookshops: 3, vintage: 2, markets: 1 },
    noChains: true,
    offBeatenPath: true,
    aroundMustSees: false,
  },
  {
    id: 'outdoors',
    title: 'Green & high up',
    blurb: 'Parks, gardens and views over the rooftops.',
    interests: { parks: 3, viewpoints: 3 },
    noChains: false,
    offBeatenPath: false,
    aroundMustSees: false,
  },
  {
    id: 'evening',
    title: 'Art & a night out',
    blurb: 'Galleries by day, a good dinner and a bar after dark.',
    interests: { art: 3, food: 2, nightlife: 3 },
    noChains: true,
    offBeatenPath: false,
    aroundMustSees: false,
  },
];

/**
 * A sample is one normal-paced day: long enough to reach the evening, so a night-out profile
 * gets its bars in every city, and its places are what the full trip would plan.
 */
export function sampleRequest(
  profile: SampleProfile,
  startDate: string,
  exclude: readonly number[],
  mustSees: readonly MustSeeSpot[] = [],
): PlanRequest {
  const picks = profile.aroundMustSees
    ? centralMustSees(mustSees.filter((m) => !exclude.includes(m.place)))
    : [];
  return {
    days: 1,
    firstWeekday: weekdayOf(startDate),
    preferences: {
      interests: profile.interests,
      noChains: profile.noChains,
      offBeatenPath: profile.offBeatenPath,
      pace: 'normal',
    },
    ...(picks.length > 0 && { mustInclude: picks }),
    exclude,
  };
}

/** A must-see and where it is. */
export interface MustSeeSpot extends LatLng {
  readonly place: number;
}

/** How many must-sees a sample day is built around: room is left for lunch and a museum. */
export const SAMPLE_MUST_SEES = 4;
const WALKABLE_METERS = 1500;
/** Distances are capped so one far-off sight doesn't pull the middle towards it. */
const FAR_METERS = 3000;

/**
 * The must-sees in the middle of the city's sights, those closest to all the others (in Prague,
 * Charles Bridge between the Old Town and the castle), and within a walk of the most central.
 */
export function centralMustSees(
  mustSees: readonly MustSeeSpot[],
  count = SAMPLE_MUST_SEES,
): number[] {
  const spread = (m: MustSeeSpot) =>
    mustSees.reduce((sum, o) => sum + Math.min(haversineMeters(m, o), FAR_METERS), 0);
  const ranked = mustSees
    .map((m) => ({ m, spread: spread(m) }))
    .sort((a, b) => a.spread - b.spread || a.m.place - b.m.place)
    .map(({ m }) => m);
  const centre = ranked[0];
  if (!centre) return [];
  return ranked
    .filter((m) => haversineMeters(centre, m) <= WALKABLE_METERS)
    .slice(0, count)
    .map((m) => m.place);
}

/** With nothing liked, plan a bit of everything rather than nothing in particular. */
const BALANCED: Preferences['interests'] = Object.fromEntries(INTERESTS.map((i) => [i, 1]));

/**
 * What the liked samples say about the user. Each interest gets the highest weight any liked
 * profile gives it. Off the beaten path only if they liked a profile that wants it and didn't
 * also like the big-sights one; no chains if any liked profile avoids them.
 */
export function inferPreferences(liked: readonly SampleProfile[]): Preferences {
  if (liked.length === 0) {
    return { interests: BALANCED, noChains: false, offBeatenPath: false, pace: 'normal' };
  }
  const interests: Partial<Record<Interest, number>> = {};
  for (const profile of liked) {
    for (const interest of INTERESTS) {
      const weight = profile.interests[interest] ?? 0;
      if (weight > (interests[interest] ?? 0)) interests[interest] = weight;
    }
  }
  const likesFamous = liked.some((p) => !p.offBeatenPath && (p.interests.history ?? 0) >= 3);
  return {
    interests,
    noChains: liked.some((p) => p.noChains),
    offBeatenPath: !likesFamous && liked.some((p) => p.offBeatenPath),
    pace: 'normal',
  };
}
