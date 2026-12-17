import type { CityPack, Weekday } from '../pack/types';
import { createWalkMinutes } from '../pack/walking';
import { haversineMeters } from '../geo/haversine';
import { scorePlace } from '../scoring/score';
import { at } from '../util/at';
import { buildDay } from './buildDay';
import { openWindows } from './rules';
import {
  CANDIDATES_PER_DAY,
  dayAnchor,
  dayContext,
  STATION_RADIUS_METERS,
  toDayPlan,
  type Plan,
  type PlanRequest,
} from './solve';

/** How far from the day's remaining stops a replacement may come from. */
export const REPLAN_RADIUS_METERS = 1500;

/**
 * Re-solve one day of an existing plan and leave the other days as they are (PRD US-011,
 * US-012). The day keeps its stops that are still allowed (not in `request.exclude`), plus any
 * of the request's pins for that day, and fills free time with nearby places that no other day
 * uses.
 */
export function replanDay(
  pack: CityPack,
  request: PlanRequest,
  plan: Plan,
  dayIndex: number,
): Plan {
  return replanDayFirst(pack, request, plan, dayIndex, []);
}

/**
 * `replanDay`, placing `first` before the day's other stops, so that when the day can't hold
 * everything it is one of the planner's own stops that goes, not these.
 */
export function replanDayFirst(
  pack: CityPack,
  request: PlanRequest,
  plan: Plan,
  dayIndex: number,
  first: readonly number[],
): Plan {
  const current = plan.days[dayIndex];
  if (!current) throw new RangeError(`no day ${dayIndex} in the plan`);

  const excluded = new Set(request.exclude ?? []);
  const elsewhere = new Set(
    plan.days.filter((d) => d.dayIndex !== dayIndex).flatMap((d) => d.stops.map((s) => s.place)),
  );
  const userPins = new Set(
    (request.pins ?? [])
      .filter((p) => p.dayIndex === dayIndex && pack.places[p.place] && !excluded.has(p.place))
      .map((p) => p.place),
  );
  const kept = current.stops.map((s) => s.place).filter((p) => !excluded.has(p));
  const fixed = [...new Set([...first, ...userPins, ...kept])].filter((p) => !elsewhere.has(p));

  const weekday: Weekday = current.weekday;
  const ctx = dayContext(pack, request, dayIndex, weekday, createWalkMinutes(pack));
  const scores = pack.places.map((p) => scorePlace(p, request.preferences));
  const station = dayAnchor(request, dayIndex);
  const anchors = station ? [station] : fixed.map((p) => at(pack.places, p));
  const radius = station ? STATION_RADIUS_METERS : REPLAN_RADIUS_METERS;
  const candidates = pack.places
    .map((_, i) => i)
    .filter(
      (i) =>
        !excluded.has(i) &&
        !elsewhere.has(i) &&
        (scores[i]?.total ?? 0) > 0 &&
        openWindows(at(pack.places, i), weekday).windows.length > 0 &&
        (anchors.length === 0 ||
          anchors.some((a) => haversineMeters(a, at(pack.places, i)) <= radius)),
    )
    .sort((a, b) => (scores[b]?.total ?? 0) - (scores[a]?.total ?? 0) || a - b)
    .slice(0, CANDIDATES_PER_DAY);

  const built = buildDay({ ctx, scores, candidates, pins: fixed });
  const warnings = plan.warnings.filter((w) => w.dayIndex !== dayIndex);
  for (const place of built.unplacedPins) {
    if (userPins.has(place)) warnings.push({ kind: 'pinUnplaced', place, dayIndex });
  }
  const day = toDayPlan(ctx, dayIndex, built, scores, userPins);
  return { ...plan, days: plan.days.map((d) => (d.dayIndex === dayIndex ? day : d)), warnings };
}
