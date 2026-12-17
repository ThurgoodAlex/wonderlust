import type { CityPack } from '../pack/types';
import { replanDayFirst } from './replan';
import type { Plan, PlanRequest } from './solve';

/**
 * Move a stop to another day of the plan (drag between days). Other days stay as they are.
 *
 * The stop goes first on its new day, then that day's pins and must-sees, then its other
 * stops: if the day can't hold them all, it is the planner's own picks that make room. The day
 * it left is then re-planned to fill the gap, trying first any must-see the new day had to let
 * go (the two can swap days). A must-see neither day can fit is reported, never dropped
 * silently. `request.pins` should already pin `place` to `toDay`, so later re-plans keep it.
 */
export function moveStop(
  pack: CityPack,
  request: PlanRequest,
  plan: Plan,
  place: number,
  toDay: number,
): Plan {
  const from = plan.days.find((d) => d.stops.some((s) => s.place === place));
  const target = plan.days[toDay];
  if (!from) throw new RangeError(`place ${place} is not in the plan`);
  if (!target) throw new RangeError(`no day ${toDay} in the plan`);
  if (from.dayIndex === toDay) return plan;

  const mustSees = new Set(request.mustInclude ?? []);
  const targetMustSees = target.stops.map((s) => s.place).filter((p) => mustSees.has(p));
  const lifted: Plan = {
    ...plan,
    days: plan.days.map((d) =>
      d.dayIndex === from.dayIndex ? { ...d, stops: d.stops.filter((s) => s.place !== place) } : d,
    ),
  };
  const landed = replanDayFirst(pack, request, lifted, toDay, [place, ...targetMustSees]);
  const stillThere = new Set(landed.days[toDay]?.stops.map((s) => s.place));
  const letGo = targetMustSees.filter((p) => !stillThere.has(p));
  const done = replanDayFirst(pack, request, landed, from.dayIndex, letGo);

  const planned = new Set(done.days.flatMap((d) => d.stops.map((s) => s.place)));
  const lost = letGo.filter((p) => !planned.has(p));
  return {
    ...done,
    warnings: [
      ...done.warnings,
      ...lost.map((p) => ({ kind: 'pickUnplaced' as const, place: p, dayIndex: toDay })),
    ],
  };
}
