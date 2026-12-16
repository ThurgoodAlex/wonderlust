import { daypart, EVENING_START, type CityPack, type DayPlan } from '@wonderlust/engine';

/** No food stop (meal, café or restaurant) closer than this to the previous one. */
export const MIN_FOOD_GAP_MINUTES = 120;
/**
 * Longest stretch of a day without food, counted from its first stop. Lunch ends by 1pm at the
 * earliest and dinner may start at 8pm, so 6.5 hours allows a late dinner but not a skipped meal.
 */
export const MAX_HOURS_WITHOUT_FOOD = 6.5;
/** A day that starts this early should have eaten before lunch. */
const EARLY_START = 10 * 60 + 30;
const FOOD_PLACES = new Set(['cafe', 'restaurant']);

/**
 * Checks any traveler would make of a day, for every pack and profile alike: meals spread
 * through the day, none back to back, and night-only stops after dark. Written against plan
 * output only, apart from the engine's daypart table, so a new city gets them for free.
 * Returns one line per problem.
 */
export function daySanity(pack: CityPack, day: DayPlan): string[] {
  const problems: string[] = [];
  const label = (s: string) => `day ${day.dayIndex + 1}: ${s}`;
  const food = day.stops.filter(
    (s, i) => s.role !== 'visit' || FOOD_PLACES.has(s.category) || day.askedForFood === i,
  );

  food.forEach((stop, i) => {
    const previous = food[i - 1];
    const asked = day.askedForFood !== undefined && day.stops[day.askedForFood] === stop;
    if (previous && !asked && stop.start - previous.end < MIN_FOOD_GAP_MINUTES) {
      problems.push(label(`backToBackFood: ${previous.name} then ${stop.name}`));
    }
  });

  const first = day.stops[0];
  const last = day.stops.at(-1);
  if (first && last) {
    // Food stops split the day into stretches; each must be short enough to go without.
    const edges = [first.start, ...food.flatMap((s) => [s.start, s.end]), last.end];
    for (let i = 0; i + 1 < edges.length; i += 2) {
      const from = edges[i] ?? 0;
      const to = edges[i + 1] ?? 0;
      if (to - from > MAX_HOURS_WITHOUT_FOOD * 60) {
        problems.push(label(`noFood: ${((to - from) / 60).toFixed(1)} h without food`));
      }
    }
    const firstFood = food[0];
    if (first.start < EARLY_START && firstFood && firstFood.role === 'lunch') {
      problems.push(label(`noBreakfast: starts ${first.start} min, first food is lunch`));
    }
  }

  for (const stop of day.stops) {
    const place = pack.places[stop.place];
    if (place && daypart(place) === 'evening' && stop.start < EVENING_START) {
      problems.push(label(`nightAtDay: ${stop.name} at ${stop.start} min`));
    }
  }
  return problems;
}
