import type { CityPack, Weekday } from '../pack/types';
import type { LatLng } from '../geo/haversine';
import { boatLegsOf, walkMinutesFromPoint, type WalkMinutes } from '../pack/walking';
import { homeLeg } from './lodging';
import {
  FOOD_CATEGORIES,
  MEALS,
  MIN_MINUTES_BETWEEN_FOOD,
  openWindows,
  VISIT_MINUTES,
  type Meal,
  type PaceRules,
} from './rules';

export type Role = 'visit' | Meal;

export interface RouteStop {
  /** Index into `pack.places`. */
  readonly place: number;
  readonly role: Role;
  readonly pinned: boolean;
}

/** A place in the pack, or a point such as where the traveler is standing. */
export type Origin = { readonly place: number } | LatLng;

export interface DayContext {
  readonly pack: CityPack;
  readonly weekday: Weekday;
  readonly pace: PaceRules;
  readonly walkMinutes: WalkMinutes;
  /** Where the day sets off from, when it doesn't start at its first stop (the rest of a day). */
  readonly origin?: Origin;
  /** Where the day must end by `pace.dayEnd`, walking from its last stop (a departure station). */
  readonly destination?: LatLng;
  /** When the traveler last ate, for the gap before the next food stop (the rest of a day). */
  readonly lastFoodEnd?: number;
  /**
   * Where the traveler sleeps. With no `origin` the day leaves from here, and with no
   * `destination` it comes back here. Those trips may be a ride, so the longest-walk rule and the
   * sightseeing budget don't apply to them; they only move the clock.
   */
  readonly home?: LatLng;
}

export interface ScheduledStop extends RouteStop {
  /** Minutes from midnight. */
  readonly arrive: number;
  readonly start: number;
  readonly end: number;
  /** Walk from the previous stop; 0 for the first. */
  readonly walkMinutes: number;
  /** Closing time of the opening window the visit fits in. */
  readonly closes: number;
  /** The pack has no hours for this place; `closes` comes from an assumed window. */
  readonly hoursAssumed: boolean;
  /** The way here from the previous stop is a boat ride, not a walk. */
  readonly byBoat?: true;
}

export interface Schedule {
  readonly stops: readonly ScheduledStop[];
  readonly walkMinutes: number;
  readonly visitMinutes: number;
  /** Getting from the lodging to the first stop and back from the last; 0 without one. */
  readonly homeMinutes: number;
}

export function visitMinutes(ctx: DayContext, stop: RouteStop): number {
  const place = ctx.pack.places[stop.place];
  if (!place) throw new RangeError(`no place at index ${stop.place}`);
  return stop.role === 'visit' ? VISIT_MINUTES[place.category] : MEALS[stop.role].minutes;
}

/**
 * Time a route: each stop starts as early as it can (waiting for opening or a meal window if
 * needed). Returns null if any stop can't fit its hours, the day's window or the pace budget.
 */
export function scheduleDay(route: readonly RouteStop[], ctx: DayContext): Schedule | null {
  const stops: ScheduledStop[] = [];
  let clock = ctx.pace.dayStart;
  let walked = 0;
  let visited = 0;
  let homeMinutes = 0;
  let sightseeing = 0;
  const origin = ctx.origin;
  let previous: number | undefined = origin && 'place' in origin ? origin.place : undefined;
  let lastFoodEnd = ctx.lastFoodEnd ?? -Infinity;

  for (const stop of route) {
    const place = ctx.pack.places[stop.place];
    if (!place) throw new RangeError(`no place at index ${stop.place}`);
    const fromHome =
      previous === undefined && !origin && ctx.home
        ? homeLeg(ctx.pack, ctx.home, stop.place, ctx.pace.maxLegMinutes)
        : null;
    const walk = fromHome
      ? 0
      : previous !== undefined
        ? ctx.walkMinutes(previous, stop.place)
        : origin && 'lat' in origin
          ? walkMinutesFromPoint(ctx.pack, origin, stop.place)
          : 0;
    // A boat ride is not a walk, so the longest-walk rule leaves it alone.
    const byBoat = previous !== undefined && boatLegsOf(ctx.pack)(previous, stop.place);
    if (walk > ctx.pace.maxLegMinutes && !byBoat) return null;
    const arrive = clock + walk + (fromHome?.minutes ?? 0);
    homeMinutes += fromHome?.minutes ?? 0;
    const duration = visitMinutes(ctx, stop);
    const meal = stop.role === 'visit' ? undefined : MEALS[stop.role];
    const { windows, assumed } = openWindows(place, ctx.weekday);
    const food = meal !== undefined || FOOD_CATEGORIES.has(place.category);
    const foodEarliest = food ? lastFoodEnd + MIN_MINUTES_BETWEEN_FOOD : 0;

    let slot: { start: number; closes: number } | undefined;
    for (const [opens, closes] of windows) {
      const start = Math.max(arrive, opens, meal?.earliestStart ?? 0, foodEarliest);
      const end = start + duration;
      if (meal && start > meal.latestStart) continue;
      if (end <= closes && end <= ctx.pace.dayEnd) {
        slot = { start, closes };
        break;
      }
    }
    if (!slot) return null;

    walked += walk;
    visited += duration;
    if (!meal || ctx.pace.mealsInBudget) sightseeing += duration;
    if (walked + sightseeing > ctx.pace.budgetMinutes) return null;

    stops.push({
      ...stop,
      arrive,
      start: slot.start,
      end: slot.start + duration,
      walkMinutes: walk,
      closes: slot.closes,
      hoursAssumed: assumed,
      ...(byBoat ? { byBoat: true as const } : {}),
    });
    clock = slot.start + duration;
    if (food) lastFoodEnd = clock;
    previous = stop.place;
  }
  if (ctx.destination && previous !== undefined && stops.length > 0) {
    const walk = walkMinutesFromPoint(ctx.pack, ctx.destination, previous);
    if (walk > ctx.pace.maxLegMinutes || clock + walk > ctx.pace.dayEnd) return null;
  } else if (ctx.home && previous !== undefined && stops.length > 0) {
    homeMinutes += homeLeg(ctx.pack, ctx.home, previous, ctx.pace.maxLegMinutes).minutes;
  }
  return { stops, walkMinutes: walked, visitMinutes: visited, homeMinutes };
}

/**
 * Start the day later instead of waiting for lunch: stops before lunch move as late as their
 * hours and the next stop allow. Never changes order, walking or budget, only clock times. Stops
 * up to the last food stop before lunch (breakfast, a café) stay put, to keep its meal window and
 * the gap before lunch.
 */
export function delayMorning(schedule: Schedule, ctx?: DayContext): Schedule {
  const lunch = schedule.stops.findIndex((s) => s.role === 'lunch');
  if (lunch <= 0) return schedule;
  const stops = [...schedule.stops];
  for (let i = lunch - 1; i >= 0; i--) {
    const stop = stops[i];
    const next = stops[i + 1];
    if (!stop || !next) continue;
    const category = ctx?.pack.places[stop.place]?.category;
    if (stop.role !== 'visit' || (category !== undefined && FOOD_CATEGORIES.has(category))) break;
    const duration = stop.end - stop.start;
    const latestEnd = Math.min(next.start - next.walkMinutes, stop.closes);
    const start = Math.max(stop.start, latestEnd - duration);
    stops[i] = { ...stop, start, end: start + duration };
    stops[i + 1] = { ...next, arrive: start + duration + next.walkMinutes };
  }
  const first = stops[0];
  if (first) stops[0] = { ...first, arrive: first.start };
  return { ...schedule, stops };
}
