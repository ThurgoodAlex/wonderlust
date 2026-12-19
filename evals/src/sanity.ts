import {
  daypart,
  EVENING_START,
  type CityPack,
  type DayPlan,
  type Pace,
  type Plan,
} from '@wonderlust/engine';

/** No food stop (meal, café or restaurant) closer than this to the previous one. */
export const MIN_FOOD_GAP_MINUTES = 120;
/**
 * Longest stretch of a day without food, counted from its first stop. Lunch may end at 1pm and
 * dinner start as late as 8pm, so 7 hours allows a late dinner but not a skipped meal.
 */
export const MAX_HOURS_WITHOUT_FOOD = 7;
/**
 * Longest wait before a stop on a normal or packed day. Relaxed days keep downtime on purpose,
 * and the app shows it as free time.
 */
export const MAX_IDLE_MINUTES = 120;
/** A day that starts this early should have eaten before lunch. */
const EARLY_START = 10 * 60 + 30;
/**
 * Breakfast, the food gap, then lunch: the shortest span that holds both meals. A shorter day
 * (a morning before a train) has room for one meal, so lunch alone is right there.
 */
const BREAKFAST_AND_LUNCH_MINUTES = 30 + MIN_FOOD_GAP_MINUTES + 60;
const FOOD_PLACES = new Set(['cafe', 'restaurant']);

/**
 * Checks any traveler would make of a day, for every pack and profile alike: meals spread
 * through the day, none back to back, no long idle wait on a busy day, and night-only stops
 * after dark. Written against plan
 * output only, apart from the engine's daypart table, so a new city gets them for free.
 * Returns one line per problem.
 */
export function daySanity(pack: CityPack, day: DayPlan, pace: Pace): string[] {
  const problems: string[] = [];
  const label = (s: string) => `day ${day.dayIndex + 1}: ${s}`;
  const food = day.stops.filter(
    (s, i) => s.role !== 'visit' || FOOD_PLACES.has(s.category) || day.askedForFood === i,
  );

  food.forEach((stop, i) => {
    const previous = food[i - 1];
    const asked = day.askedForFood !== undefined && day.stops[day.askedForFood] === stop;
    if (previous && !asked && stop.start - previous.end < MIN_FOOD_GAP_MINUTES - 1e-6) {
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
    const roomForBoth = last.end - first.start >= BREAKFAST_AND_LUNCH_MINUTES;
    if (first.start < EARLY_START && roomForBoth && firstFood && firstFood.role === 'lunch') {
      problems.push(label(`noBreakfast: starts ${first.start} min, first food is lunch`));
    }
  }

  if (pace !== 'relaxed') {
    for (const stop of day.stops) {
      if (stop.start - stop.arrive > MAX_IDLE_MINUTES) {
        problems.push(
          label(`idle: ${Math.round(stop.start - stop.arrive)} min before ${stop.name}`),
        );
      }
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

/**
 * A city's icons (the pack's must-sees) should turn up in a normal plan: at least one a day on
 * average, counting only days that are not shortened by a train. Skipped on relaxed days and in off-the-beaten-path
 * mode, which leaves them out on purpose. One line per problem.
 */
export function headlinerSanity(pack: CityPack, plan: Plan, fullDays: number): string[] {
  const iconStops = plan.days
    .flatMap((d) => d.stops)
    .filter((s) => pack.places[s.place]?.mustSee).length;
  return iconStops < fullDays ? [`noHeadliners: ${iconStops} must-sees in ${fullDays} days`] : [];
}
