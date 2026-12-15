import { explainStop } from '../explain/why';
import { haversineMeters } from '../geo/haversine';
import type { CityPack } from '../pack/types';
import { createWalkMinutes } from '../pack/walking';
import { scorePlace } from '../scoring/score';
import { at } from '../util/at';
import { buildDay } from './buildDay';
import { REPLAN_RADIUS_METERS } from './replan';
import { INDOOR, MEALS, openWindows, PACES, TIRED_MAX_WALK_MINUTES, type Meal } from './rules';
import type { DayContext } from './schedule';
import {
  shortlist,
  toDayPlan,
  type DayPlan,
  type Plan,
  type PlannedStop,
  type PlanRequest,
} from './solve';

/** How the rest of the day should change: a tired traveler, or rain. */
export type RestOfDayAdjust = 'tired' | 'rain';

export interface RestOfDayOptions {
  /** The time now, minutes from midnight. Stops that started before it are kept as they are. */
  readonly now: number;
  readonly adjust: RestOfDayAdjust;
}

/**
 * Re-plan what's left of a day on the trip (PRD US-022, §4.6). Stops already done or under way
 * stay; the rest is planned again from `now`, setting off from the last of them. Tired: half the
 * time and stops that were left, and short walks. Raining: indoor places only, and short walks.
 * Other days are left as they are.
 */
export function replanRestOfDay(
  pack: CityPack,
  request: PlanRequest,
  plan: Plan,
  dayIndex: number,
  options: RestOfDayOptions,
): Plan {
  const current = plan.days[dayIndex];
  if (!current) throw new RangeError(`no day ${dayIndex} in the plan`);
  const past = current.stops.filter((s) => s.start < options.now);
  const last = past.at(-1);
  const pace = PACES[request.preferences.pace];
  const pastVisits = past.filter((s) => s.role === 'visit').length;
  const pastBusy = past.reduce((sum, s) => sum + s.walkMinutesFromPrevious + (s.end - s.start), 0);
  const tired = options.adjust === 'tired';
  const leftStops = pace.maxStops - pastVisits;
  const leftMinutes = pace.budgetMinutes - pastBusy;
  const mealsDone = new Set<Meal>(past.flatMap((s) => (s.role === 'visit' ? [] : [s.role])));
  // Tired halves the sightseeing that's left, not the meals: a tired traveler still eats.
  const mealMinutes = (['lunch', 'dinner'] as const)
    .filter((m) => !mealsDone.has(m))
    .reduce((sum, m) => sum + MEALS[m].minutes, 0);
  const tiredMinutes = Math.min(
    leftMinutes,
    Math.floor(Math.max(leftMinutes - mealMinutes, 0) / 2) + mealMinutes,
  );

  const ctx: DayContext = {
    pack,
    weekday: current.weekday,
    pace: {
      ...pace,
      dayStart: Math.max(options.now, last?.end ?? 0, pace.dayStart),
      budgetMinutes: tired ? tiredMinutes : leftMinutes,
      maxStops: tired ? Math.floor(leftStops / 2) : leftStops,
      maxLegMinutes: Math.min(pace.maxLegMinutes, TIRED_MAX_WALK_MINUTES),
    },
    walkMinutes: createWalkMinutes(pack),
    ...(last && { origin: last.place }),
  };
  if (ctx.pace.budgetMinutes <= 0 || ctx.pace.dayStart >= pace.dayEnd) {
    return withDay(plan, { ...current, stops: past }, past);
  }

  const excluded = new Set(request.exclude ?? []);
  const taken = new Set([
    ...plan.days.filter((d) => d.dayIndex !== dayIndex).flatMap((d) => d.stops.map((s) => s.place)),
    ...past.map((s) => s.place),
  ]);
  // Places the user pinned to this day still come, rain or not, unless already visited.
  const pins = (request.pins ?? [])
    .filter((p) => p.dayIndex === dayIndex && pack.places[p.place] && !excluded.has(p.place))
    .map((p) => p.place)
    .filter((p) => !taken.has(p));
  const userPins = new Set(pins);
  const anchors = [
    ...(last ? [last.place] : []),
    ...current.stops.filter((s) => s.start >= options.now).map((s) => s.place),
  ].map((p) => at(pack.places, p));

  const scores = pack.places.map((p) => scorePlace(p, request.preferences));
  const nearby = pack.places
    .map((_, i) => i)
    .filter((i) => {
      const place = at(pack.places, i);
      return (
        !excluded.has(i) &&
        !taken.has(i) &&
        (scores[i]?.total ?? 0) > 0 &&
        (tired || INDOOR.has(place.category)) &&
        openWindows(place, ctx.weekday).windows.length > 0 &&
        (anchors.length === 0 ||
          anchors.some((a) => haversineMeters(a, place) <= REPLAN_RADIUS_METERS))
      );
    });
  const candidates = shortlist(pack, nearby, scores);

  const built = buildDay({ ctx, scores, candidates, pins, mealsDone });
  const rest = toDayPlan(ctx, dayIndex, built, scores, userPins).stops;
  const next = withDay(plan, current, [...past, ...rest], past.length);
  const warnings = plan.warnings.filter((w) => w.dayIndex !== dayIndex || !userPins.has(w.place));
  for (const place of built.unplacedPins) warnings.push({ kind: 'pinUnplaced', place, dayIndex });
  return { ...next, warnings };
}

/**
 * The day with `stops`, its totals recounted and the new stops' reasons rewritten, so the first
 * of them says it's walked to from the last kept stop.
 */
function withDay(
  plan: Plan,
  day: DayPlan,
  stops: readonly PlannedStop[],
  firstNew = stops.length,
): Plan {
  const explained = stops.map((stop, i) =>
    i < firstNew ? stop : { ...stop, why: explainStop(stop, stops[i - 1], day.weekday) },
  );
  const next: DayPlan = {
    ...day,
    stops: explained,
    walkMinutes: explained.reduce((sum, s) => sum + s.walkMinutesFromPrevious, 0),
    visitMinutes: explained.reduce((sum, s) => sum + (s.end - s.start), 0),
    score: explained.reduce((sum, s) => sum + s.score, 0),
  };
  return { ...plan, days: plan.days.map((d) => (d.dayIndex === day.dayIndex ? next : d)) };
}
