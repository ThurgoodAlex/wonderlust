import {
  checkPlan,
  solvePlan,
  type CityPack,
  type Plan,
  type PlanRequest,
} from '@wonderlust/engine';
import type { EvalCase } from './cases';
import { planMetrics, type PlanMetrics } from './metrics';
import { daySanity } from './sanity';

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
  };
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
