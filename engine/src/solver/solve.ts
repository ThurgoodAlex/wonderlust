import type { Category, CityPack, Weekday } from '../pack/types';
import { haversineMeters } from '../geo/haversine';
import { createWalkMinutes } from '../pack/walking';
import type { Pace, Preferences } from '../scoring/preferences';
import { scorePlace, type PlaceScore, type ScoreFactor } from '../scoring/score';
import { anchorPins } from './anchors';
import { buildDay, repeatPenalties, type BuiltDay } from './buildDay';
import { clusterPlaces } from './cluster';
import {
  MEAL_ONLY,
  MEAL_ORDER,
  MEALS,
  openWindows,
  PACES,
  type Meal,
  type PaceRules,
} from './rules';
import { delayMorning, type DayContext, type Role } from './schedule';
import { at } from '../util/at';
import { explainStop } from '../explain/why';

/** Most promising places per area that a day considers; keeps solving well under a second. */
export const CANDIDATES_PER_DAY = 80;
/**
 * A day's places stay within this distance of its area centre: a walkable district, so a
 * far-off place can't anchor a day the rest of the area can't reach on foot.
 */
export const AREA_RADIUS_METERS = 3000;
/** Same name and category closer than this is one place mapped twice. */
export const NAMESAKE_RADIUS_METERS = 1000;
/** Food places per area considered for each meal. */
export const MEAL_CANDIDATES_PER_DAY = 20;
/** Areas are fitted to this many of the best places per day, so outskirts don't get a day. */
export const CORE_PLACES_PER_DAY = 40;

export interface Pin {
  readonly place: number;
  /** 0-based day of the trip. */
  readonly dayIndex: number;
}

export interface PlanRequest {
  readonly days: number;
  /** Weekday of the first day; later days follow on. */
  readonly firstWeekday: Weekday;
  readonly preferences: Preferences;
  readonly pins?: readonly Pin[];
  /** Places the traveler wants somewhere in the trip (picked must-sees); the planner picks the day. */
  readonly mustInclude?: readonly number[];
  /** Places the user removed; never planned. */
  readonly exclude?: readonly number[];
  /** A different pace for some days, by 0-based day: "more time" on the trip. */
  readonly dayPaces?: Readonly<Partial<Record<number, Pace>>>;
}

/** The pace rules for one day of a request. */
export function dayPace(request: PlanRequest, dayIndex: number): PaceRules {
  return PACES[request.dayPaces?.[dayIndex] ?? request.preferences.pace];
}

/** A place's score factors plus the ones that depend on the rest of the day. */
export type StopFactor =
  | ScoreFactor
  | { readonly kind: 'repeatCategory'; readonly points: number; readonly category: Category };

export interface PlannedStop {
  /** Index into `pack.places`. */
  readonly place: number;
  readonly osmId: string;
  readonly name: string;
  readonly category: Category;
  readonly role: Role;
  readonly pinned: boolean;
  /** Minutes from midnight. */
  readonly arrive: number;
  readonly start: number;
  readonly end: number;
  readonly walkMinutesFromPrevious: number;
  /** Closing time of the opening window the visit fits in. */
  readonly closes: number;
  /** The pack has no hours for this place; the plan used an assumed window. */
  readonly hoursAssumed: boolean;
  /** Exactly the sum of `factors`. */
  readonly score: number;
  readonly factors: readonly StopFactor[];
  /** Plain-language reason, rendered from `factors` and the schedule. */
  readonly why: string;
}

export interface DayPlan {
  readonly dayIndex: number;
  readonly weekday: Weekday;
  readonly stops: readonly PlannedStop[];
  readonly walkMinutes: number;
  readonly visitMinutes: number;
  readonly score: number;
  /**
   * Set when the rest of the day was re-planned from where the traveler was, not from a stop:
   * stop `stop` is walked to from (lat, lng), setting off at `at` (minutes from midnight).
   */
  readonly restart?: {
    readonly stop: number;
    readonly lat: number;
    readonly lng: number;
    readonly at: number;
  };
  /** Stop the traveler asked for as food ("hungry", "coffee"), so it may come soon after a meal. */
  readonly askedForFood?: number;
}

export type PlanWarning =
  | { readonly kind: 'pinUnplaced'; readonly place: number; readonly dayIndex: number }
  | { readonly kind: 'pinInvalid'; readonly place: number; readonly dayIndex: number }
  /** A picked must-see didn't fit the day it was given (closed, or too much that day). */
  | { readonly kind: 'pickUnplaced'; readonly place: number; readonly dayIndex: number };

export interface Plan {
  readonly packId: string;
  readonly days: readonly DayPlan[];
  readonly warnings: readonly PlanWarning[];
}

/**
 * Plan a multi-day trip (PRD §4.3): score every place, split the city into one area per day,
 * match areas to days, and build each day by greedy insertion and local search.
 */
export function solvePlan(pack: CityPack, request: PlanRequest): Plan {
  if (!Number.isInteger(request.days) || request.days < 1) {
    throw new RangeError('days must be a positive integer');
  }
  const walkMinutes = createWalkMinutes(pack);
  const scores = pack.places.map((p) => scorePlace(p, request.preferences));
  const weekdays = Array.from(
    { length: request.days },
    (_, d) => ((request.firstWeekday + d) % 7) as Weekday,
  );
  const contexts: DayContext[] = weekdays.map((weekday, d) => ({
    pack,
    weekday,
    pace: dayPace(request, d),
    walkMinutes,
  }));

  const warnings: PlanWarning[] = [];
  const pinsByDay: number[][] = weekdays.map(() => []);
  const excluded = new Set(request.exclude ?? []);
  for (const pin of request.pins ?? []) {
    const day = pinsByDay[pin.dayIndex];
    if (!day || !pack.places[pin.place] || excluded.has(pin.place)) {
      warnings.push({ kind: 'pinInvalid', place: pin.place, dayIndex: pin.dayIndex });
    } else if (!pinsByDay.some((d) => d.includes(pin.place))) {
      day.push(pin.place);
    }
  }
  const userPinned = new Set(pinsByDay.flat());
  // Picked must-sees anchor the days; the areas and other stops then form around them.
  const picks = (request.mustInclude ?? []).filter((p) => !userPinned.has(p) && !excluded.has(p));
  const perDay = Math.ceil(PACES[request.preferences.pace].maxStops / 2);
  const anchored = new Set<number>();
  for (const pin of anchorPins(pack, picks, weekdays, perDay)) {
    pinsByDay[pin.dayIndex]?.push(pin.place);
    anchored.add(pin.place);
  }
  const pinned = new Set(pinsByDay.flat());

  const tripWeekdays = new Set(weekdays);
  const candidates = pack.places
    .map((_, i) => i)
    .filter(
      (i) =>
        !excluded.has(i) &&
        !pinned.has(i) &&
        (scores[i]?.total ?? 0) > 0 &&
        [...tripWeekdays].some((w) => openWindows(at(pack.places, i), w).windows.length > 0),
    );
  const distinct = dropNearbyNamesakes(pack, candidates, scores);
  const areas = clusterPlaces(
    pack,
    distinct,
    distinct.map((i) => scores[i]?.total ?? 0),
    request.days,
    request.days * CORE_PLACES_PER_DAY,
    AREA_RADIUS_METERS,
  ).map((area) => {
    return shortlist(pack, area, scores);
  });

  const buildFor = (area: number, day: number, quick: boolean) =>
    buildDay({
      ctx: at(contexts, day),
      scores,
      candidates: areas[area] ?? [],
      pins: pinsByDay[day] ?? [],
      quick,
    });
  // Compare areas with quick builds, then build the chosen days properly.
  const areaOfDay = assignAreas(areas.length, request.days, (area, day) =>
    buildFor(area, day, true),
  );
  const built = areaOfDay.map((area, day) => buildFor(area, day, false));

  const days = built.map((day, d) => {
    for (const place of day.unplacedPins) {
      const kind = anchored.has(place) ? 'pickUnplaced' : 'pinUnplaced';
      warnings.push({ kind, place, dayIndex: d });
    }
    return toDayPlan(at(contexts, d), d, day, scores, userPinned);
  });
  return { packId: pack.id, days, warnings };
}

/**
 * Match areas to days so the trip's total value is high: greedy on the best (area, day) pair,
 * then swap pairs of days while that helps. Weekdays matter (closures), and pins tie a day to
 * wherever its pinned places are.
 */
function assignAreas(
  areaCount: number,
  dayCount: number,
  build: (area: number, day: number) => BuiltDay,
): number[] {
  const cache = new Map<string, BuiltDay>();
  const get = (area: number, day: number): BuiltDay => {
    const key = `${area}:${day}`;
    let result = cache.get(key);
    if (!result) {
      result = build(area, day);
      cache.set(key, result);
    }
    return result;
  };
  const value = (area: number, day: number) => {
    const b = get(area, day);
    // A day that drops a pin is much worse than any score difference.
    return b.value - 1000 * b.unplacedPins.length;
  };

  const areaOfDay: number[] = Array.from({ length: dayCount }, () => -1);
  const freeAreas = new Set(Array.from({ length: areaCount }, (_, a) => a));
  while (areaOfDay.includes(-1)) {
    let best: { area: number; day: number; v: number } | undefined;
    for (let day = 0; day < dayCount; day++) {
      if (areaOfDay[day] !== -1) continue;
      for (const area of freeAreas) {
        const v = value(area, day);
        if (!best || v > best.v + 1e-9) best = { area, day, v };
      }
    }
    if (!best) break;
    areaOfDay[best.day] = best.area;
    freeAreas.delete(best.area);
  }

  for (let improved = true; improved;) {
    improved = false;
    for (let a = 0; a < dayCount; a++) {
      for (let b = a + 1; b < dayCount; b++) {
        const x = at(areaOfDay, a);
        const y = at(areaOfDay, b);
        if (value(y, a) + value(x, b) > value(x, a) + value(y, b) + 1e-9) {
          areaOfDay[a] = y;
          areaOfDay[b] = x;
          improved = true;
        }
      }
    }
  }
  return areaOfDay;
}

/**
 * OSM often maps one sight as several elements (a bridge in segments, a building and its
 * entrance). Keep the best-scoring of each name and category within `NAMESAKE_RADIUS_METERS`.
 */
function dropNearbyNamesakes(
  pack: CityPack,
  places: readonly number[],
  scores: readonly PlaceScore[],
): number[] {
  const kept: number[] = [];
  const byKey = new Map<string, number[]>();
  for (const i of topByScore(places, scores, places.length)) {
    const place = at(pack.places, i);
    const key = `${place.category}|${place.name.toLowerCase()}`;
    const same = byKey.get(key) ?? [];
    if (same.some((j) => haversineMeters(place, at(pack.places, j)) <= NAMESAKE_RADIUS_METERS)) {
      continue;
    }
    same.push(i);
    byKey.set(key, same);
    kept.push(i);
  }
  return kept.sort((a, b) => a - b);
}

/**
 * The places a day considers: the best sights, plus the best food places on their own list,
 * because food places rarely outscore sights and a day still needs lunch and dinner.
 */
export function shortlist(
  pack: CityPack,
  places: readonly number[],
  scores: readonly PlaceScore[],
): number[] {
  const sights = places.filter((i) => !MEAL_ONLY.has(at(pack.places, i).category));
  // Each meal gets its own list, so breakfast cafés aren't crowded out by dinner restaurants.
  const forMeal = (meal: Meal) =>
    places.filter((i) => MEALS[meal].categories.has(at(pack.places, i).category));
  return [
    ...new Set([
      ...topByScore(sights, scores, CANDIDATES_PER_DAY),
      ...MEAL_ORDER.flatMap((meal) => topByScore(forMeal(meal), scores, MEAL_CANDIDATES_PER_DAY)),
    ]),
  ];
}

function topByScore(places: readonly number[], scores: readonly PlaceScore[], n: number): number[] {
  return [...places]
    .sort((a, b) => (scores[b]?.total ?? 0) - (scores[a]?.total ?? 0) || a - b)
    .slice(0, n);
}

/** Turn a built day into the plan's form, with each stop's factors and `why`. */
export function toDayPlan(
  ctx: DayContext,
  dayIndex: number,
  day: BuiltDay,
  scores: readonly PlaceScore[],
  /** Places the user pinned; other fixed stops are not shown as pinned. */
  userPins: ReadonlySet<number>,
): DayPlan {
  const penalties = repeatPenalties(ctx, day.route);
  const unexplained = delayMorning(day.schedule, ctx).stops.map(
    (s, i): Omit<PlannedStop, 'why'> => {
      const place = at(ctx.pack.places, s.place);
      const factors: StopFactor[] = [...(scores[s.place]?.factors ?? [])];
      const penalty = penalties[i] ?? 0;
      if (penalty < 0) {
        factors.push({ kind: 'repeatCategory', points: penalty, category: place.category });
      }
      return {
        place: s.place,
        osmId: place.osmId,
        name: place.name,
        category: place.category,
        role: s.role,
        pinned: userPins.has(s.place),
        arrive: s.arrive,
        start: s.start,
        end: s.end,
        walkMinutesFromPrevious: s.walkMinutes,
        closes: s.closes,
        hoursAssumed: s.hoursAssumed,
        score: factors.reduce((sum, f) => sum + f.points, 0),
        factors,
      };
    },
  );
  const stops = unexplained.map((stop, i): PlannedStop => ({
    ...stop,
    why: explainStop(stop, unexplained[i - 1], ctx.weekday),
  }));
  return {
    dayIndex,
    weekday: ctx.weekday,
    stops,
    walkMinutes: day.schedule.walkMinutes,
    visitMinutes: day.schedule.visitMinutes,
    score: stops.reduce((sum, s) => sum + s.score, 0),
  };
}
