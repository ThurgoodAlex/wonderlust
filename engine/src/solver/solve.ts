import type { Category, CityPack, Weekday } from '../pack/types';
import { haversineMeters, type LatLng } from '../geo/haversine';
import { boatLegsOf, createWalkMinutes, type WalkMinutes } from '../pack/walking';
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
import {
  homeLeg,
  LODGING_FOOD_RADIUS_METERS,
  LODGING_PULL_RADIUS_METERS,
  LODGING_PULL_WEIGHT,
  type HomeLeg,
} from './lodging';

/** Most promising places per area that a day considers; keeps solving well under a second. */
export const CANDIDATES_PER_DAY = 80;
/**
 * A day's places stay within this distance of its area centre: a walkable district, so a
 * far-off place can't anchor a day the rest of the area can't reach on foot.
 */
export const AREA_RADIUS_METERS = 3000;
/** A day tied to a station plans stops within this distance of it: a short walk with bags. */
export const STATION_RADIUS_METERS = 1500;
/** Same name and category closer than this is one place mapped twice. */
export const NAMESAKE_RADIUS_METERS = 1000;
/** Food places per area considered for each meal. */
export const MEAL_CANDIDATES_PER_DAY = 20;
/**
 * Pins can lie outside their day's area (far-apart pins on one day), so a day also considers
 * the best food places this close to each of its pins, per meal: breakfast by an early pin.
 */
export const PIN_FOOD_RADIUS_METERS = 600;
export const FOOD_NEAR_PIN_PER_MEAL = 5;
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
  /** A narrower day for some days, by 0-based day: the halves of a travel day (ADR-017). */
  readonly windows?: Readonly<Partial<Record<number, DayWindow>>>;
  /**
   * Where the traveler sleeps in this city (a hotel, an apartment). Days leave from it and come
   * back to it, and lean toward places near it.
   */
  readonly lodging?: LatLng;
}

/**
 * Part of a day, for a day that starts or ends with a train. Each field narrows the day's pace;
 * fields left out keep the pace's own value.
 */
export interface DayWindow {
  /** Earliest start of the first visit, minutes from midnight. */
  readonly dayStart?: number;
  /** Latest time to be done, minutes from midnight: at `endAt`, when it is set. */
  readonly dayEnd?: number;
  readonly budgetMinutes?: number;
  readonly maxStops?: number;
  /** Where the day sets off from, such as the arrival station. Stops are planned near it. */
  readonly startAt?: LatLng;
  /** Where the day must end by `dayEnd`, such as the departure station. Stops stay near it. */
  readonly endAt?: LatLng;
}

/** The pace rules for one day of a request, narrowed by its window. */
export function dayPace(request: PlanRequest, dayIndex: number): PaceRules {
  const pace = PACES[request.dayPaces?.[dayIndex] ?? request.preferences.pace];
  const window = request.windows?.[dayIndex];
  if (!window) return pace;
  return {
    ...pace,
    dayStart: Math.max(pace.dayStart, window.dayStart ?? 0),
    dayEnd: Math.min(pace.dayEnd, window.dayEnd ?? Infinity),
    budgetMinutes: Math.min(pace.budgetMinutes, window.budgetMinutes ?? Infinity),
    maxStops: Math.min(pace.maxStops, window.maxStops ?? Infinity),
    // A window's budget is the time there is around a train, so meals have to fit in it too.
    mealsInBudget: true,
  };
}

/**
 * The point a part-day's stops have to stay close to: its station, or the lodging on an arrival
 * afternoon that starts there. Full days have none.
 */
export function dayAnchor(request: PlanRequest, dayIndex: number): LatLng | undefined {
  const window = request.windows?.[dayIndex];
  if (!window) return undefined;
  return window.startAt ?? window.endAt ?? request.lodging;
}

/** Everything a day's schedule needs: its pace, window, and where it starts and ends. */
export function dayContext(
  pack: CityPack,
  request: PlanRequest,
  dayIndex: number,
  weekday: Weekday,
  walkMinutes: WalkMinutes,
): DayContext {
  const window = request.windows?.[dayIndex];
  return {
    pack,
    weekday,
    pace: dayPace(request, dayIndex),
    walkMinutes,
    ...(window?.startAt && { origin: window.startAt }),
    ...(window?.endAt && { destination: window.endAt }),
    ...(request.lodging && { home: request.lodging }),
  };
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
  /** The way here from the previous stop is a boat ride (an island sight), not a walk. */
  readonly byBoat?: true;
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
  /** Setting off from the lodging (`PlanRequest.lodging`): when, and the way to the first stop. */
  readonly fromHome?: HomeLeg & { readonly leave: number };
  /** Back to the lodging from the last stop; none when the day ends at a train. */
  readonly toHome?: HomeLeg & { readonly arrive: number };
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
  const contexts: DayContext[] = weekdays.map((weekday, d) =>
    dayContext(pack, request, d, weekday, walkMinutes),
  );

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
  // Only full days hold picks: the halves of a travel day are too short to build around.
  // A city with no full day (one night between two trains) uses the halves that have room.
  const full = weekdays.map((_, d) => d).filter((d) => !request.windows?.[d]);
  const roomy = weekdays.map((_, d) => d).filter((d) => dayPace(request, d).maxStops > 0);
  const pickDays = full.length > 0 ? full : roomy;
  const pickWeekdays = pickDays.map((d) => at(weekdays, d));
  for (const pin of anchorPins(pack, picks, pickWeekdays, perDay)) {
    const dayIndex = at(pickDays, pin.dayIndex);
    pinsByDay[dayIndex]?.push(pin.place);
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
  const buildFor = (candidates: readonly number[], day: number, quick: boolean) =>
    buildDay({
      ctx: at(contexts, day),
      scores,
      candidates,
      pins: pinsByDay[day] ?? [],
      quick,
    });

  // Days tied to a station come first: they can only use what's near it. The other days then
  // share out the rest of the city by area.
  const built: BuiltDay[] = [];
  const used = new Set<number>();
  weekdays.forEach((_, day) => {
    const anchor = dayAnchor(request, day);
    if (!anchor) return;
    const near = distinct.filter(
      (i) => !used.has(i) && haversineMeters(anchor, at(pack.places, i)) <= STATION_RADIUS_METERS,
    );
    const result = buildFor(shortlist(pack, near, scores), day, false);
    for (const stop of result.route) used.add(stop.place);
    built[day] = result;
  });

  const areaDays = weekdays.map((_, d) => d).filter((d) => !built[d]);
  const rest = distinct.filter((i) => !used.has(i));
  const areas =
    areaDays.length === 0
      ? []
      : clusterPlaces(
          pack,
          rest,
          rest.map((i) => areaWeight(pack, request, i, scores)),
          areaDays.length,
          areaDays.length * CORE_PLACES_PER_DAY,
          AREA_RADIUS_METERS,
        ).map((area) => shortlist(pack, area, scores));
  // Compare areas with quick builds, then build the chosen days properly.
  const areaOfDay = assignAreas(areas.length, areaDays.length, (area, k) =>
    buildFor(areas[area] ?? [], at(areaDays, k), true),
  );
  areaDays.forEach((day, k) => {
    const nearPins = foodNear(pack, rest, nearPoints(pack, request, pinsByDay[day] ?? []), scores);
    // A day with an island sight (the Statue of Liberty) takes its company from around the
    // island, not from some far-off area it would have to cross the city from.
    const islandPins = (pinsByDay[day] ?? []).filter((p) => boatLegsOf(pack).island(p));
    const area =
      islandPins.length > 0
        ? shortlist(
            pack,
            rest.filter(
              (i) =>
                !islandPins.some((p) => at(pack.places, p).name === at(pack.places, i).name) &&
                islandPins.some(
                  (p) =>
                    haversineMeters(at(pack.places, p), at(pack.places, i)) <= AREA_RADIUS_METERS,
                ),
            ),
            scores,
          )
        : (areas[at(areaOfDay, k)] ?? []);
    const places = [...new Set([...area, ...nearPins])];
    // Food near a pin may be in another day's area too; whichever day is built first keeps it.
    const result = buildFor(
      places.filter((i) => !used.has(i)),
      day,
      false,
    );
    for (const stop of result.route) used.add(stop.place);
    built[day] = result;
  });

  const days = weekdays.map((_, d) => {
    const day = at(built, d);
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
 * entrance). Keep the best-scoring of each name and category within `NAMESAKE_RADIUS_METERS`,
 * and of each English Wikipedia article and category anywhere.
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
    // One Wikipedia article is one real place, however OSM maps or names its pieces.
    const article = place.about?.source === 'wikipedia' ? place.about.title : null;
    const articleKey = article ? `${place.category}|wikipedia:${article}` : null;
    if (articleKey && byKey.has(articleKey)) continue;
    const key = `${place.category}|${place.name.toLowerCase()}`;
    const same = byKey.get(key) ?? [];
    if (same.some((j) => haversineMeters(place, at(pack.places, j)) <= NAMESAKE_RADIUS_METERS)) {
      continue;
    }
    same.push(i);
    byKey.set(key, same);
    if (articleKey) byKey.set(articleKey, [i]);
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

/** A place's weight when the city is split into day areas: more near the lodging. */
function areaWeight(
  pack: CityPack,
  request: PlanRequest,
  place: number,
  scores: readonly PlaceScore[],
): number {
  const score = scores[place]?.total ?? 0;
  const near =
    request.lodging &&
    haversineMeters(request.lodging, at(pack.places, place)) <= LODGING_PULL_RADIUS_METERS;
  return near ? score * LODGING_PULL_WEIGHT : score;
}

/** Where a day looks for food beyond its area: by its pins, and by the lodging. */
function nearPoints(
  pack: CityPack,
  request: PlanRequest,
  pins: readonly number[],
): { point: LatLng; radius: number }[] {
  return [
    ...pins.map((pin) => ({ point: at(pack.places, pin), radius: PIN_FOOD_RADIUS_METERS })),
    ...(request.lodging ? [{ point: request.lodging, radius: LODGING_FOOD_RADIUS_METERS }] : []),
  ];
}

/** The best food places for each meal within a short walk of any of `points`. */
function foodNear(
  pack: CityPack,
  places: readonly number[],
  points: readonly { point: LatLng; radius: number }[],
  scores: readonly PlaceScore[],
): number[] {
  if (points.length === 0) return [];
  const near = places.filter((i) =>
    points.some(({ point, radius }) => haversineMeters(point, at(pack.places, i)) <= radius),
  );
  return MEAL_ORDER.flatMap((meal) =>
    topByScore(
      near.filter((i) => MEALS[meal].categories.has(at(pack.places, i).category)),
      scores,
      FOOD_NEAR_PIN_PER_MEAL,
    ),
  );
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
        ...(s.byBoat ? { byBoat: true as const } : {}),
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
    ...homeTrips(ctx, stops),
  };
}

/**
 * The way from the lodging to a day's first stop and back from its last, for a context with a
 * `home`: out unless the day sets off from somewhere else, back unless it ends at a train.
 */
export function homeTrips(
  ctx: Pick<DayContext, 'pack' | 'pace' | 'home' | 'origin' | 'destination'>,
  stops: readonly Pick<PlannedStop, 'place' | 'arrive' | 'end'>[],
): Pick<DayPlan, 'fromHome' | 'toHome'> {
  const first = stops[0];
  const last = stops.at(-1);
  const home = ctx.home;
  if (!home || !first || !last) return {};
  const leg = (place: number) => homeLeg(ctx.pack, home, place, ctx.pace.maxLegMinutes);
  const out = ctx.origin ? null : leg(first.place);
  const back = ctx.destination ? null : leg(last.place);
  return {
    ...(out && { fromHome: { ...out, leave: first.arrive - out.minutes } }),
    ...(back && { toHome: { ...back, arrive: last.end + back.minutes } }),
  };
}
