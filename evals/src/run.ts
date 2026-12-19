import {
  checkPlan,
  legBetween,
  PACES,
  rideTimes,
  solvePlan,
  travelDayWindows,
  travelHalves,
  type CityPack,
  type DayWindow,
  type Plan,
  type PlanRequest,
} from '@wonderlust/engine';
import type { EvalCase, Ride } from './cases';
import { planMetrics, type PlanMetrics } from './metrics';
import { daySanity, headlinerSanity } from './sanity';

/** PRD §4.3: a 5-day plan in under a second on a mid-range phone. */
export const SOLVER_TARGET_MS = 1000;

export interface CaseResult {
  readonly id: string;
  readonly about: string;
  readonly packId: string;
  readonly plan: Plan;
  /** Median of the timed runs. */
  readonly solveMs: number;
  /** Hard-check failures other than solver time, one line each. Empty means the plan passes. */
  readonly failures: readonly string[];
  readonly metrics: PlanMetrics;
}

/** Turn a case into an engine request, resolving OSM ids to place indexes in this pack. */
export function toRequest(pack: CityPack, c: EvalCase): PlanRequest {
  const index = new Map(pack.places.map((p, i) => [p.osmId, i]));
  const find = (osmId: string): number => {
    const i = index.get(osmId);
    if (i === undefined) throw new Error(`${c.id}: ${osmId} is not in ${pack.id}`);
    return i;
  };
  return {
    days: c.days,
    firstWeekday: c.firstWeekday,
    preferences: {
      interests: c.interests,
      noChains: c.noChains ?? false,
      offBeatenPath: c.offBeatenPath ?? false,
      pace: c.pace,
      budget: c.budget ?? 'mid',
    },
    pins: (c.pins ?? []).map((p) => ({ place: find(p.osmId), dayIndex: p.dayIndex })),
    mustInclude: (c.mustSees ?? []).map(find),
    exclude: (c.exclude ?? []).map(find),
    ...travelWindows(pack, c),
    ...(c.lodging && { lodging: c.lodging }),
  };
}

/** The travel days' windows of a case that is one city of a multi-city trip (ADR-017). */
function travelWindows(pack: CityPack, c: EvalCase): Pick<PlanRequest, 'windows'> {
  const windows: Record<number, DayWindow> = {};
  const half = (ride: Ride, which: 'morning' | 'evening'): DayWindow => {
    const station = ride.station
      ? pack.stations.find((s) => s.osmId === ride.station)
      : pack.stations[0];
    if (!station) throw new Error(`${c.id}: no station ${ride.station ?? ''} in ${pack.id}`);
    // Typed times, so the other city's station only matters to an estimate: not used here.
    const transfer = { mode: 'train' as const, ...ride, morning: null, evening: null };
    const times = rideTimes(transfer, station, station);
    const halves = travelHalves(transfer, times);
    const pace = PACES[c.pace];
    // Arriving with a lodging: the bags go there first, and the afternoon starts from it.
    const lodging =
      which === 'evening' && c.lodging
        ? {
            at: c.lodging,
            minutes: legBetween(pack.walking, station, c.lodging, pace.maxLegMinutes).minutes,
          }
        : undefined;
    return travelDayWindows(times, halves, pace, station, station, ...(lodging ? [lodging] : []))[
      which
    ];
  };
  if (c.arrives) windows[0] = half(c.arrives, 'evening');
  if (c.departs) windows[c.days - 1] = half(c.departs, 'morning');
  return Object.keys(windows).length > 0 ? { windows } : {};
}

/**
 * Solve one case and run the hard checks (PRD §6): every stop is a real pack place, opening
 * hours, pace budget, no duplicates and pins (all via the engine's independent `checkPlan`),
 * every stop has a `why`, and every day passes the day sanity checks (`sanity.ts`). Solver
 * time is measured here and judged by the caller, since it depends on the machine.
 */
export function runCase(pack: CityPack, c: EvalCase, timedRuns = 1): CaseResult {
  const request = toRequest(pack, c);
  const times: number[] = [];
  let plan: Plan | undefined;
  for (let run = 0; run < Math.max(1, timedRuns); run++) {
    const start = performance.now();
    plan = solvePlan(pack, request);
    times.push(performance.now() - start);
  }
  if (!plan) throw new Error('unreachable: at least one run');

  const failures = checkPlan(pack, request, plan).map(
    (v) => `day ${v.dayIndex + 1}: ${v.rule}: ${v.detail}`,
  );
  plan.days.forEach((day) => {
    day.stops.forEach((s) => {
      if (s.why.trim() === '') failures.push(`day ${day.dayIndex + 1}: noWhy: ${s.name}`);
    });
    failures.push(...daySanity(pack, day, c.pace));
  });
  if (c.pace !== 'relaxed' && !c.offBeatenPath && !c.arrives && !c.departs) {
    failures.push(...headlinerSanity(pack, plan, c.days));
  }

  return {
    id: c.id,
    about: c.about,
    packId: pack.id,
    plan,
    solveMs: median(times),
    failures,
    metrics: planMetrics(pack, plan),
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}
