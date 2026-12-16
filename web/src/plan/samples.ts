import { INTERESTS, type Interest, type PlanRequest, type Preferences } from '@wonderlust/engine';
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
}

export const SAMPLE_PROFILES: readonly SampleProfile[] = [
  {
    id: 'sights',
    title: 'The big sights',
    blurb: 'Castles, old squares and the museums everyone talks about.',
    interests: { history: 3, museums: 3, viewpoints: 1 },
    noChains: false,
    offBeatenPath: false,
  },
  {
    id: 'slow',
    title: 'Coffee & bookshops',
    blurb: 'Slow mornings, small shops and nothing from a chain.',
    interests: { cafes: 3, bookshops: 3, vintage: 2, markets: 1 },
    noChains: true,
    offBeatenPath: true,
  },
  {
    id: 'outdoors',
    title: 'Green & high up',
    blurb: 'Parks, gardens and views over the rooftops.',
    interests: { parks: 3, viewpoints: 3 },
    noChains: false,
    offBeatenPath: false,
  },
  {
    id: 'evening',
    title: 'Art & a night out',
    blurb: 'Galleries by day, a good dinner and a bar after dark.',
    interests: { art: 3, food: 2, nightlife: 3 },
    noChains: true,
    offBeatenPath: false,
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
): PlanRequest {
  return {
    days: 1,
    firstWeekday: weekdayOf(startDate),
    preferences: {
      interests: profile.interests,
      noChains: profile.noChains,
      offBeatenPath: profile.offBeatenPath,
      pace: 'normal',
    },
    exclude,
  };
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
