import { explainStop } from '../explain/why';
import { haversineMeters, type LatLng } from '../geo/haversine';
import type { Category, CityPack } from '../pack/types';
import { createWalkMinutes } from '../pack/walking';
import { scorePlace, type PlaceScore } from '../scoring/score';
import { at } from '../util/at';
import { buildDay, TIME_EXPONENT } from './buildDay';
import { REPLAN_RADIUS_METERS } from './replan';
import {
  FOOD_CATEGORIES,
  INDOOR,
  MEAL_ORDER,
  MEALS,
  openWindows,
  TIRED_MAX_WALK_MINUTES,
  type Meal,
} from './rules';
import { scheduleDay, type DayContext, type RouteStop, type Schedule } from './schedule';
import {
  dayPace,
  homeTrips,
  shortlist,
  STATION_RADIUS_METERS,
  toDayPlan,
  type DayPlan,
  type Plan,
  type PlannedStop,
  type PlanRequest,
} from './solve';

/**
 * How the rest of the day should change. tired: less, closer. rain: indoors. late: the same
 * stops, dropping what no longer fits. more: the same stops and more (give the day a faster pace
 * in the request). hungry / coffee: food or a café next. here: re-plan from where the traveler
 * is (pass `from`).
 */
export type RestOfDayAdjust = 'tired' | 'rain' | 'late' | 'more' | 'hungry' | 'coffee' | 'here';

export interface RestOfDayOptions {
  /** The time now, minutes from midnight. Stops that started before it are kept as they are. */
  readonly now: number;
  readonly adjust: RestOfDayAdjust;
  /** Where the traveler is, when known (from the phone's location). */
  readonly from?: LatLng;
}

/** How far "running late" pushes the rest of the day back. */
export const LATE_MINUTES = 30;
/** Longest wait at a food stop picked for "hungry now" or a coffee break. */
const SNACK_MAX_WAIT_MINUTES = 15;
const SNACK_CATEGORIES: ReadonlySet<Category> = new Set(['cafe', 'market']);
const COFFEE_CATEGORIES: ReadonlySet<Category> = new Set(['cafe']);
/** A meal that's due beats any snack when picking what to eat next. */
const MEAL_DUE_BONUS = 100;
/** Stands in for the previous stop in a `why`, for the walk from where the traveler was. */
const HERE = { name: 'where you were' };

/**
 * Re-plan what's left of a day on the trip (PRD US-022, §4.6). Stops already done or under way
 * stay; the rest is planned again from `now`, setting off from the last of them, or from `from`.
 * Other days are left as they are. See `RestOfDayAdjust` for what each change does.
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
  const { adjust, now } = options;
  const past = current.stops.filter((s) => s.start < now);
  const planned = current.stops.filter((s) => s.start >= now).map((s) => s.place);
  const last = past.at(-1);
  const pace = dayPace(request, dayIndex);
  const pastVisits = past.filter((s) => s.role === 'visit').length;
  const pastBusy = past.reduce(
    (sum, s) =>
      sum +
      s.walkMinutesFromPrevious +
      (s.role === 'visit' || pace.mealsInBudget ? s.end - s.start : 0),
    0,
  );
  const tired = adjust === 'tired';
  const short = tired || adjust === 'rain' || adjust === 'hungry' || adjust === 'coffee';
  const leftStops = pace.maxStops - pastVisits;
  const leftMinutes = pace.budgetMinutes - pastBusy;
  const mealsDone = new Set<Meal>(past.flatMap((s) => (s.role === 'visit' ? [] : [s.role])));
  // Tired halves the sightseeing that's left, not the meals: a tired traveler still eats.
  const mealMinutes = pace.mealsInBudget
    ? MEAL_ORDER.filter((m) => !mealsDone.has(m)).reduce((sum, m) => sum + MEALS[m].minutes, 0)
    : 0;
  const tiredMinutes = Math.min(
    leftMinutes,
    Math.floor(Math.max(leftMinutes - mealMinutes, 0) / 2) + mealMinutes,
  );
  const window = request.windows?.[dayIndex];
  const origin = options.from ?? (last ? { place: last.place } : window?.startAt);
  // A traveler who asks for food gets it now; otherwise the usual gap after their last meal.
  const lastFood = past.findLast(
    (s) => s.role !== 'visit' || FOOD_CATEGORIES.has(at(pack.places, s.place).category),
  );
  const askedForFood = adjust === 'hungry' || adjust === 'coffee';

  const ctx: DayContext = {
    pack,
    weekday: current.weekday,
    pace: {
      ...pace,
      // From a known spot the traveler can leave now, even mid-visit; else after the last stop.
      dayStart:
        Math.max(now, options.from ? 0 : (last?.end ?? 0), pace.dayStart) +
        (adjust === 'late' ? LATE_MINUTES : 0),
      budgetMinutes: tired ? tiredMinutes : leftMinutes,
      maxStops: tired ? Math.floor(leftStops / 2) : leftStops,
      maxLegMinutes: short
        ? Math.min(pace.maxLegMinutes, TIRED_MAX_WALK_MINUTES)
        : pace.maxLegMinutes,
    },
    walkMinutes: createWalkMinutes(pack),
    ...(origin && { origin }),
    // Before a train the morning still ends at the station, whatever changed.
    ...(window?.endAt && { destination: window.endAt }),
    ...(lastFood && !askedForFood && { lastFoodEnd: lastFood.end }),
    ...(request.lodging && { home: request.lodging }),
  };
  if (ctx.pace.budgetMinutes <= 0 || ctx.pace.dayStart >= pace.dayEnd) {
    return withDay(plan, withHome(withoutRestart(current), current, homeTrips(ctx, past)), past);
  }

  const excluded = new Set(request.exclude ?? []);
  const taken = new Set([
    ...plan.days.filter((d) => d.dayIndex !== dayIndex).flatMap((d) => d.stops.map((s) => s.place)),
    ...past.map((s) => s.place),
  ]);
  // Places the user pinned to this day still come, rain or not, unless already visited.
  const userPinList = (request.pins ?? [])
    .filter((p) => p.dayIndex === dayIndex && pack.places[p.place] && !excluded.has(p.place))
    .map((p) => p.place)
    .filter((p) => !taken.has(p));
  const userPins = new Set(userPinList);
  // More time and a new starting point keep the rest of the plan and build around it.
  const keepPlanned = adjust === 'more' || adjust === 'here';
  const pins = [
    ...new Set([
      ...userPinList,
      ...(keepPlanned ? planned.filter((p) => !excluded.has(p) && !taken.has(p)) : []),
    ]),
  ];
  const anchors: LatLng[] = [
    ...(options.from ? [options.from] : last ? [at(pack.places, last.place)] : []),
    ...planned.map((p) => at(pack.places, p)),
  ];

  const scores = pack.places.map((p) => scorePlace(p, request.preferences));
  const open = (i: number) =>
    !excluded.has(i) &&
    !taken.has(i) &&
    openWindows(at(pack.places, i), ctx.weekday).windows.length > 0;
  const usable = (i: number) => open(i) && (scores[i]?.total ?? 0) > 0;
  const station = window?.endAt;
  const close = (i: number) =>
    (anchors.length === 0 ||
      anchors.some((a) => haversineMeters(a, at(pack.places, i)) <= REPLAN_RADIUS_METERS)) &&
    (!station || haversineMeters(station, at(pack.places, i)) <= STATION_RADIUS_METERS);
  const nearby = pack.places
    .map((_, i) => i)
    .filter(
      (i) =>
        usable(i) && close(i) && (adjust !== 'rain' || INDOOR.has(at(pack.places, i).category)),
    );
  // Running late keeps to what was planned: only its own stops, minus what no longer fits.
  const candidates = adjust === 'late' ? planned.filter(usable) : shortlist(pack, nearby, scores);

  // Hungry or a coffee break: that stop comes first, then the rest of the day from there.
  const snack =
    adjust === 'hungry' || adjust === 'coffee'
      ? pickSnack(
          ctx,
          scores,
          // When hungry, any food place will do, even one the traveler's interests don't favor.
          pack.places.map((_, i) => i).filter((i) => open(i) && close(i)),
          adjust,
          mealsDone,
        )
      : null;
  const lead = snack?.stops[0];
  const restCtx: DayContext = lead
    ? {
        ...ctx,
        origin: { place: lead.place },
        pace: {
          ...ctx.pace,
          dayStart: lead.end,
          budgetMinutes:
            ctx.pace.budgetMinutes -
            lead.walkMinutes -
            (lead.role === 'visit' || ctx.pace.mealsInBudget ? lead.end - lead.start : 0),
          maxStops: ctx.pace.maxStops - (lead.role === 'visit' ? 1 : 0),
        },
        // The snack is food: the next meal keeps its distance from it.
        lastFoodEnd: lead.end,
      }
    : ctx;
  const restMeals = lead && lead.role !== 'visit' ? new Set([...mealsDone, lead.role]) : mealsDone;
  const built = buildDay({
    ctx: restCtx,
    scores,
    candidates: candidates.filter((p) => p !== lead?.place),
    pins: pins.filter((p) => p !== lead?.place),
    mealsDone: restMeals,
  });
  const route: RouteStop[] = [
    ...(lead ? [{ place: lead.place, role: lead.role, pinned: false }] : []),
    ...(adjust === 'late' ? stillFitting(current.stops, now, ctx) : built.route),
  ];
  const schedule = scheduleDay(route, ctx);
  if (!schedule) throw new Error('the re-planned rest of the day breaks its own rules');
  const rest = toDayPlan(ctx, dayIndex, { ...built, route, schedule }, scores, userPins).stops;

  const day = withoutRestart(current);
  const restart =
    options.from && rest.length > 0
      ? { stop: past.length, lat: options.from.lat, lng: options.from.lng, at: ctx.pace.dayStart }
      : undefined;
  const asked = askedForFood && lead ? { askedForFood: past.length } : {};
  // Out of the door as before once the day is under way; home from wherever it now ends.
  const trips = homeTrips(ctx, [...past, ...rest]);
  const out = past.length > 0 ? current : homeTrips(ctx, rest);
  const next = withDay(
    plan,
    { ...withHome(day, out, trips), ...(restart && { restart }), ...asked },
    [...past, ...rest],
    past.length,
  );
  const warnings = plan.warnings.filter((w) => w.dayIndex !== dayIndex || !userPins.has(w.place));
  for (const place of built.unplacedPins) {
    if (userPins.has(place)) warnings.push({ kind: 'pinUnplaced', place, dayIndex });
  }
  return { ...next, warnings };
}

/**
 * The food stop to go to next: the meal that's due if it can start soon, else a snack (a café,
 * for coffee). The best by score per minute of walking, within a short walk, without a long wait.
 */
function pickSnack(
  ctx: DayContext,
  scores: readonly PlaceScore[],
  nearby: readonly number[],
  adjust: 'hungry' | 'coffee',
  mealsDone: ReadonlySet<Meal>,
): Schedule | null {
  const meals = (['lunch', 'dinner'] as const).filter(
    (m) => adjust === 'hungry' && !mealsDone.has(m),
  );
  const visitCategories = adjust === 'coffee' ? COFFEE_CATEGORIES : SNACK_CATEGORIES;
  let best: { key: number; schedule: Schedule } | null = null;
  for (const place of nearby) {
    const category = at(ctx.pack.places, place).category;
    const roles: RouteStop['role'][] = [
      ...meals.filter((m) => MEALS[m].categories.has(category)),
      ...(visitCategories.has(category) && ctx.pace.maxStops > 0 ? (['visit'] as const) : []),
    ];
    for (const role of roles) {
      const schedule = scheduleDay([{ place, role, pinned: false }], ctx);
      const stop = schedule?.stops[0];
      if (!schedule || !stop || stop.start - stop.arrive > SNACK_MAX_WAIT_MINUTES) continue;
      const value = (scores[place]?.total ?? 0) + (role === 'visit' ? 0 : MEAL_DUE_BONUS);
      const key = value / Math.max(stop.walkMinutes, 1) ** TIME_EXPONENT;
      if (!best || key > best.key) best = { key, schedule };
    }
  }
  return best?.schedule ?? null;
}

/** The day with its way out from `out` and its way home from `back`. */
function withHome(
  day: DayPlan,
  out: Pick<DayPlan, 'fromHome'>,
  back: Pick<DayPlan, 'toHome'>,
): DayPlan {
  const copy: { -readonly [K in keyof DayPlan]?: DayPlan[K] } = { ...day };
  delete copy.fromHome;
  delete copy.toHome;
  return {
    ...(copy as DayPlan),
    ...(out.fromHome && { fromHome: out.fromHome }),
    ...(back.toHome && { toHome: back.toHome }),
  };
}

function withoutRestart(day: DayPlan): DayPlan {
  const copy: { -readonly [K in keyof DayPlan]?: DayPlan[K] } = { ...day };
  delete copy.restart;
  delete copy.askedForFood;
  return copy as DayPlan;
}

/**
 * The day with `stops`, its totals recounted and the new stops' reasons rewritten, so the first
 * of them says where it's walked to from.
 */
function withDay(
  plan: Plan,
  day: DayPlan,
  stops: readonly PlannedStop[],
  firstNew = stops.length,
): Plan {
  const explained = stops.map((stop, i) => {
    if (i < firstNew) return stop;
    const previous = day.restart?.stop === i ? HERE : stops[i - 1];
    return { ...stop, why: explainStop(stop, previous, day.weekday) };
  });
  const next: DayPlan = {
    ...day,
    stops: explained,
    walkMinutes: explained.reduce((sum, s) => sum + s.walkMinutesFromPrevious, 0),
    visitMinutes: explained.reduce((sum, s) => sum + (s.end - s.start), 0),
    score: explained.reduce((sum, s) => sum + s.score, 0),
  };
  return { ...plan, days: plan.days.map((d) => (d.dayIndex === day.dayIndex ? next : d)) };
}

/**
 * Running late keeps the plan as it was: its remaining stops in their order, minus any that no
 * longer fit (closed by the time the traveler gets there, or past the end of the day).
 */
function stillFitting(stops: readonly PlannedStop[], now: number, ctx: DayContext): RouteStop[] {
  const route: RouteStop[] = [];
  for (const stop of stops) {
    if (stop.start < now) continue;
    const next = [...route, { place: stop.place, role: stop.role, pinned: stop.pinned }];
    if (scheduleDay(next, ctx)) route.splice(0, route.length, ...next);
  }
  return route;
}
