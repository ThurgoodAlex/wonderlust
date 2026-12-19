import type { CityPack } from '../pack/types';
import { boatLegsOf, createWalkMinutes, walkMinutesFromPoint } from '../pack/walking';
import {
  FOOD_CATEGORIES,
  MEAL_ONLY,
  MEALS,
  MIN_MINUTES_BETWEEN_FOOD,
  openWindows,
  VISIT_MINUTES,
} from './rules';
import { dayPace, type Plan, type PlanRequest } from './solve';

export interface Violation {
  readonly dayIndex: number;
  /** Index of the stop in its day, when the problem is about one stop. */
  readonly stop?: number;
  readonly rule:
    | 'unknownPlace'
    | 'duplicate'
    | 'excluded'
    | 'pinMissing'
    | 'closed'
    | 'mealWindow'
    | 'mealOnly'
    | 'foodGap'
    | 'timing'
    | 'dayWindow'
    | 'budget'
    | 'tooManyStops'
    | 'longWalk'
    | 'scoreMismatch';
  readonly detail: string;
}

const TOLERANCE = 1e-6;

/**
 * Independently re-check a plan against the pack and the hard rules: real places, opening
 * hours, meal windows, walking times, pace budget and pins. An empty list means feasible.
 */
export function checkPlan(pack: CityPack, request: PlanRequest, plan: Plan): Violation[] {
  const violations: Violation[] = [];
  const add = (v: Violation) => violations.push(v);
  const walkMinutes = createWalkMinutes(pack);
  const excluded = new Set(request.exclude ?? []);
  const seen = new Set<number>();

  for (const day of plan.days) {
    const { dayIndex } = day;
    const pace = dayPace(request, dayIndex);
    let previousEnd: number | undefined;
    let previousPlace: number | undefined;
    let busy = 0;
    let visits = 0;
    const window = request.windows?.[dayIndex];
    let lastFoodEnd: number | undefined;

    day.stops.forEach((stop, i) => {
      const at = (rule: Violation['rule'], detail: string) =>
        add({ dayIndex, stop: i, rule, detail: `${stop.name}: ${detail}` });
      const place = pack.places[stop.place];
      if (!place || place.osmId !== stop.osmId) {
        at('unknownPlace', `${stop.osmId} is not place ${stop.place} in ${pack.id}`);
        return;
      }
      if (seen.has(stop.place)) at('duplicate', 'planned more than once');
      seen.add(stop.place);
      if (excluded.has(stop.place)) at('excluded', 'the user removed this place');

      const duration =
        stop.role === 'visit' ? VISIT_MINUTES[place.category] : MEALS[stop.role].minutes;
      const restart = day.restart?.stop === i ? day.restart : undefined;
      const walk = restart
        ? walkMinutesFromPoint(pack, restart, stop.place)
        : previousPlace !== undefined
          ? walkMinutes(previousPlace, stop.place)
          : window?.startAt
            ? walkMinutesFromPoint(pack, window.startAt, stop.place)
            : 0;
      // The first stop may start later than the day does; every later one is walked to, after
      // a break if the rest of the day was re-planned later on, or from where the traveler was.
      const arriveOk = restart
        ? stop.arrive >= restart.at + walk - TOLERANCE
        : previousEnd === undefined
          ? stop.arrive >= pace.dayStart - TOLERANCE
          : stop.arrive >= previousEnd + walk - TOLERANCE;
      // A day that sets off from a station walks there first, so it can't arrive before the walk.
      const fromStationOk =
        previousEnd !== undefined ||
        restart !== undefined ||
        !window?.startAt ||
        stop.arrive >= pace.dayStart + walk - TOLERANCE;
      if (
        !arriveOk ||
        !fromStationOk ||
        Math.abs(stop.walkMinutesFromPrevious - walk) > TOLERANCE ||
        stop.start < stop.arrive - TOLERANCE ||
        Math.abs(stop.end - stop.start - duration) > TOLERANCE
      ) {
        at(
          'timing',
          `times don't add up (arrive ${stop.arrive}, start ${stop.start}, end ${stop.end})`,
        );
      }
      // A day that leaves from the lodging gets to its first stop after the way there.
      const home = day.fromHome;
      const fromHomeOk =
        i > 0 ||
        restart !== undefined ||
        window?.startAt !== undefined ||
        !request.lodging ||
        (home !== undefined &&
          home.leave >= pace.dayStart - TOLERANCE &&
          stop.arrive >= home.leave + home.minutes - TOLERANCE);
      if (!fromHomeOk) at('timing', 'no time to get there from the lodging');
      const byBoat = previousPlace !== undefined && boatLegsOf(pack)(previousPlace, stop.place);
      if (walk > pace.maxLegMinutes + TOLERANCE && !byBoat) {
        at('longWalk', `${Math.round(walk)} min walk > ${pace.maxLegMinutes}`);
      }
      if (stop.start < pace.dayStart - TOLERANCE || stop.end > pace.dayEnd + TOLERANCE) {
        at('dayWindow', 'outside the day');
      }
      const { windows } = openWindows(place, day.weekday);
      if (!windows.some(([opens, closes]) => stop.start >= opens && stop.end <= closes)) {
        at('closed', 'not open for the whole visit');
      }
      if (stop.role === 'visit') {
        visits++;
        if (MEAL_ONLY.has(place.category)) at('mealOnly', 'restaurants are planned as meals only');
      } else {
        const meal = MEALS[stop.role];
        if (!meal.categories.has(place.category)) at('mealWindow', `not a ${stop.role} place`);
        if (stop.start < meal.earliestStart || stop.start > meal.latestStart) {
          at('mealWindow', `${stop.role} starts outside its window`);
        }
      }
      // The traveler asked for this snack or meal now, so it may follow a meal closely.
      if (day.askedForFood === i) lastFoodEnd = undefined;
      if (stop.role !== 'visit' || FOOD_CATEGORIES.has(place.category)) {
        if (
          lastFoodEnd !== undefined &&
          stop.start < lastFoodEnd + MIN_MINUTES_BETWEEN_FOOD - TOLERANCE
        ) {
          at('foodGap', `under ${MIN_MINUTES_BETWEEN_FOOD} min after the last food stop`);
        }
        lastFoodEnd = stop.end;
      }
      const sum = stop.factors.reduce((s, f) => s + f.points, 0);
      if (Math.abs(sum - stop.score) > TOLERANCE) at('scoreMismatch', 'score ≠ sum of factors');

      busy += walk + (stop.role === 'visit' || pace.mealsInBudget ? duration : 0);
      previousEnd = stop.end;
      previousPlace = stop.place;
    });

    const last = day.stops.at(-1);
    if (window?.endAt && last && pack.places[last.place]) {
      const walk = walkMinutesFromPoint(pack, window.endAt, last.place);
      if (last.end + walk > pace.dayEnd + TOLERANCE) {
        add({
          dayIndex,
          stop: day.stops.length - 1,
          rule: 'dayWindow',
          detail: `${last.name}: no time to walk to the station by ${pace.dayEnd}`,
        });
      }
    }
    if (busy > pace.budgetMinutes + TOLERANCE) {
      add({ dayIndex, rule: 'budget', detail: `${Math.round(busy)} min > ${pace.budgetMinutes}` });
    }
    if (visits > pace.maxStops) {
      add({ dayIndex, rule: 'tooManyStops', detail: `${visits} > ${pace.maxStops}` });
    }
  }

  for (const pin of request.pins ?? []) {
    const day = plan.days[pin.dayIndex];
    const planned = day?.stops.some((s) => s.place === pin.place && s.pinned) ?? false;
    const reported = plan.warnings.some(
      (w) => w.place === pin.place && w.dayIndex === pin.dayIndex,
    );
    if (!planned && !reported) {
      add({
        dayIndex: pin.dayIndex,
        rule: 'pinMissing',
        detail: `place ${pin.place} not planned or reported`,
      });
    }
  }
  return violations;
}
