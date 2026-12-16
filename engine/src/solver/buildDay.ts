import type { Category } from '../pack/types';
import type { PlaceScore } from '../scoring/score';
import { MEAL_ONLY, MEAL_ORDER, MEALS, ONE_PER_DAY, type Meal } from './rules';
import { scheduleDay, type DayContext, type Role, type RouteStop, type Schedule } from './schedule';

/** Score lost for each earlier sightseeing stop of the same category that day (PRD §4.2). */
export const REPEAT_CATEGORY_PENALTY = 1;
/** Value lost per walking minute. Small: it breaks ties toward shorter walks. */
export const WALK_COST_PER_MINUTE = 0.02;
/**
 * Value lost per minute the day runs past `LATE_AFTER`. Small: with a free morning and a free
 * evening, it puts sights in the morning instead of after dinner.
 */
export const LATE_COST_PER_MINUTE = 0.003;
export const LATE_AFTER = 19 * 60;
/**
 * Value lost per minute of waiting beyond `IDLE_FREE_MINUTES` on a busy day (meals outside the
 * budget). It makes local search trade an after-dinner stop for one that fills the afternoon,
 * rather than leave the traveler waiting hours for dinner.
 */
export const IDLE_COST_PER_MINUTE = 0.02;
export const IDLE_FREE_MINUTES = 60;
/**
 * Greedy picks by value ÷ added minutes^TIME_EXPONENT. Below 1 so a long visit to something
 * the user loves (a 90-minute museum) can beat a string of quick, middling stops.
 */
export const TIME_EXPONENT = 0.5;
const MAX_IMPROVE_ROUNDS = 20;
const EPSILON = 1e-9;

export interface BuildDayInput {
  readonly ctx: DayContext;
  /** Score of every place in the pack, by index. */
  readonly scores: readonly PlaceScore[];
  /** Places this day may use. */
  readonly candidates: readonly number[];
  /** Places that must be in this day. */
  readonly pins: readonly number[];
  /** Meals already eaten earlier in the day (when planning the rest of it). */
  readonly mealsDone?: ReadonlySet<Meal>;
  /** Skip local search: a quicker estimate, used to compare areas before the real build. */
  readonly quick?: boolean;
}

export interface BuiltDay {
  readonly route: readonly RouteStop[];
  readonly schedule: Schedule;
  /** Sum of stop scores after repeat penalties, minus a small walking cost. */
  readonly value: number;
  /** Pins that could not fit this day (closed, or over budget with the other pins). */
  readonly unplacedPins: readonly number[];
}

interface State {
  route: RouteStop[];
  schedule: Schedule;
  value: number;
}

/**
 * Build one day by greedy insertion (pins, then lunch, then dinner, then sightseeing by best
 * value per added minute), then improve it with reordering and swaps (PRD §4.3).
 */
export function buildDay(input: BuildDayInput): BuiltDay {
  const { ctx, scores } = input;
  const pinSet = new Set(input.pins);
  const pool = input.candidates.filter((p) => !pinSet.has(p) && (scores[p]?.total ?? 0) > 0);
  const empty = scheduleDay([], ctx);
  if (!empty) throw new Error('an empty day must be feasible');
  let state: State = { route: [], schedule: empty, value: 0 };

  const unplacedPins: number[] = [];
  for (const pin of input.pins) {
    const next = bestInsertion(input, state, [pin], true, 'cheapest');
    if (next) state = next;
    else unplacedPins.push(pin);
  }

  state = fill(input, state, pool);
  const rounds = input.quick ? 0 : MAX_IMPROVE_ROUNDS;
  for (let round = 0; round < rounds; round++) {
    const improved = reorder(input, state) ?? swap(input, state, pool);
    if (!improved) break;
    state = fill(input, improved, pool);
  }
  return { route: state.route, schedule: state.schedule, value: state.value, unplacedPins };
}

/** Lunch, dinner and breakfast, then sightseeing stops, until nothing more fits. */
function fill(input: BuildDayInput, start: State, pool: readonly number[]): State {
  let state = start;
  // Lunch and dinner first: breakfast is the one to drop when a morning is too short for it.
  for (const meal of ['lunch', 'dinner', 'breakfast'] as const) {
    if (state.route.some((s) => s.role === meal) || input.mealsDone?.has(meal)) continue;
    const eaters = pool.filter((p) => MEALS[meal].categories.has(categoryOf(input, p)));
    state = bestInsertion(input, state, eaters, false, 'ratio', meal) ?? state;
  }
  for (;;) {
    const next = bestInsertion(input, state, pool, false, 'ratio', 'visit');
    if (!next || next.value <= state.value + EPSILON) return state;
    state = next;
  }
}

/**
 * Try every unused place from `places` at every position. 'ratio' picks the best value gained
 * per minute added; 'cheapest' (for pins) the fewest minutes added.
 */
function bestInsertion(
  input: BuildDayInput,
  state: State,
  places: readonly number[],
  pinned: boolean,
  pick: 'ratio' | 'cheapest',
  onlyRole?: Role,
): State | null {
  const used = new Set(state.route.map((s) => s.place));
  const baseMinutes = state.schedule.walkMinutes + state.schedule.visitMinutes;
  let best: State | null = null;
  let bestKey = -Infinity;

  for (const place of places) {
    if (used.has(place)) continue;
    for (const role of rolesFor(input, state.route, place, onlyRole)) {
      for (let at = 0; at <= state.route.length; at++) {
        const route = [...state.route];
        route.splice(at, 0, { place, role, pinned });
        const next = evaluate(input, route);
        if (!next) continue;
        const added = next.schedule.walkMinutes + next.schedule.visitMinutes - baseMinutes;
        const key =
          pick === 'cheapest'
            ? -added
            : (next.value - state.value) / Math.max(added, 1) ** TIME_EXPONENT;
        if (key > bestKey + EPSILON) {
          best = next;
          bestKey = key;
        }
      }
    }
  }
  return best;
}

function rolesFor(
  input: BuildDayInput,
  route: readonly RouteStop[],
  place: number,
  onlyRole: Role | undefined,
): Role[] {
  const category = categoryOf(input, place);
  const roles: Role[] = [];
  for (const meal of MEAL_ORDER) {
    if (
      MEALS[meal].categories.has(category) &&
      !route.some((s) => s.role === meal) &&
      !input.mealsDone?.has(meal)
    ) {
      roles.push(meal);
    }
  }
  const visits = route.filter((s) => s.role === 'visit').length;
  const repeatsShow =
    ONE_PER_DAY.has(category) &&
    route.some((s) => s.role === 'visit' && categoryOf(input, s.place) === category);
  if (!MEAL_ONLY.has(category) && !repeatsShow && visits < input.ctx.pace.maxStops) {
    roles.push('visit');
  }
  return onlyRole === undefined ? roles : roles.filter((r) => r === onlyRole);
}

/** Move a stop or reverse a stretch of the route, if that raises the day's value. */
function reorder(input: BuildDayInput, state: State): State | null {
  const n = state.route.length;
  let best: State | null = null;
  const consider = (route: RouteStop[]) => {
    const next = evaluate(input, route);
    if (next && next.value > (best ?? state).value + EPSILON) best = next;
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const reversed = [
        ...state.route.slice(0, i),
        ...state.route.slice(i, j + 1).reverse(),
        ...state.route.slice(j + 1),
      ];
      consider(reversed);
    }
    for (let to = 0; to < n; to++) {
      if (to === i) continue;
      const moved = [...state.route];
      const [stop] = moved.splice(i, 1);
      if (stop) moved.splice(to, 0, stop);
      consider(moved);
    }
  }
  return best;
}

/** Replace an unpinned stop with an unused place in the same role, if that raises the value. */
function swap(input: BuildDayInput, state: State, pool: readonly number[]): State | null {
  const used = new Set(state.route.map((s) => s.place));
  let best: State | null = null;
  state.route.forEach((stop, i) => {
    if (stop.pinned) return;
    const others = state.route.filter((_, k) => k !== i);
    for (const place of pool) {
      if (used.has(place) || !rolesFor(input, others, place, stop.role).length) continue;
      const route = [...state.route];
      route[i] = { place, role: stop.role, pinned: false };
      const next = evaluate(input, route);
      if (next && next.value > (best ?? state).value + EPSILON) best = next;
    }
  });
  return best;
}

function evaluate(input: BuildDayInput, route: RouteStop[]): State | null {
  const schedule = scheduleDay(route, input.ctx);
  if (!schedule) return null;
  return { route, schedule, value: routeValue(input, route, schedule) };
}

export function routeValue(
  input: Pick<BuildDayInput, 'ctx' | 'scores'>,
  route: readonly RouteStop[],
  schedule: Schedule,
): number {
  const penalties = repeatPenalties(input.ctx, route);
  const end = schedule.stops.at(-1)?.end ?? 0;
  const idle = input.ctx.pace.mealsInBudget
    ? 0
    : schedule.stops.reduce(
        // The first stop's wait is a later start, not time stuck between stops.
        (sum, s, i) => (i === 0 ? sum : sum + Math.max(0, s.start - s.arrive - IDLE_FREE_MINUTES)),
        0,
      );
  // The way to and from the lodging costs like walking, so days lean toward it.
  let value =
    -WALK_COST_PER_MINUTE * (schedule.walkMinutes + schedule.homeMinutes) -
    LATE_COST_PER_MINUTE * Math.max(0, end - LATE_AFTER) -
    IDLE_COST_PER_MINUTE * idle;
  route.forEach((stop, i) => {
    value += (input.scores[stop.place]?.total ?? 0) + (penalties[i] ?? 0);
  });
  return value;
}

/** Penalty points per stop: each sightseeing stop pays for earlier visits of its category. */
export function repeatPenalties(ctx: DayContext, route: readonly RouteStop[]): number[] {
  const seen = new Map<Category, number>();
  return route.map((stop) => {
    if (stop.role !== 'visit') return 0;
    const category = ctx.pack.places[stop.place]?.category;
    if (category === undefined) return 0;
    const earlier = seen.get(category) ?? 0;
    seen.set(category, earlier + 1);
    return -REPEAT_CATEGORY_PENALTY * earlier;
  });
}

function categoryOf(input: BuildDayInput, place: number): Category {
  const p = input.ctx.pack.places[place];
  if (!p) throw new RangeError(`no place at index ${place}`);
  return p.category;
}
