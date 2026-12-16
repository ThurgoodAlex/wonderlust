import { entryCost, type CityPack, type Plan } from '@wonderlust/engine';

export interface PlanMetrics {
  readonly days: number;
  /** Sightseeing stops, not counting meals. */
  readonly visits: number;
  readonly meals: number;
  /** Sum of every stop's score. */
  readonly totalScore: number;
  readonly scorePerStop: number;
  /**
   * Distinct categories ÷ visits, averaged over days that have visits. 1 means no day repeats a
   * category; 0 when no day has a visit.
   */
  readonly variety: number;
  /** Share of all stops with no tourist-attraction tag and no Wikipedia or Wikidata link. */
  readonly offBeatenRatio: number;
  /** Share of visits with paid entry, tagged or by category (the budget chip's signal). */
  readonly paidEntryShare: number;
  readonly walkMinutesPerDay: number;
  readonly maxWalkMinutesDay: number;
  /** Getting from the lodging to the day's first stop and back from its last; 0 without one. */
  readonly homeMinutesPerDay: number;
  /** Days with no stops at all. */
  readonly emptyDays: number;
  /** Share of stops planned on assumed opening hours ("check hours"). */
  readonly hoursAssumedShare: number;
  readonly warnings: number;
}

/** Quality metrics from PRD §6, computed from the plan and the pack it came from. */
export function planMetrics(pack: CityPack, plan: Plan): PlanMetrics {
  const stops = plan.days.flatMap((d) => d.stops);
  const visits = stops.filter((s) => s.role === 'visit');
  const offBeaten = stops.filter((s) => {
    const signals = pack.places[s.place]?.signals;
    return signals && !signals.touristAttraction && !signals.wikipedia && !signals.wikidata;
  });
  const dayVariety = plan.days
    .map((d) => d.stops.filter((s) => s.role === 'visit'))
    .filter((v) => v.length > 0)
    .map((v) => new Set(v.map((s) => s.category)).size / v.length);
  const walks = plan.days.map((d) => d.walkMinutes);
  const totalScore = stops.reduce((sum, s) => sum + s.score, 0);

  return {
    days: plan.days.length,
    visits: visits.length,
    meals: stops.length - visits.length,
    totalScore,
    scorePerStop: ratio(totalScore, stops.length),
    variety: mean(dayVariety),
    offBeatenRatio: ratio(offBeaten.length, stops.length),
    paidEntryShare: ratio(
      visits.filter((s) => {
        const place = pack.places[s.place];
        return place && entryCost(place)?.paid === true;
      }).length,
      visits.length,
    ),
    walkMinutesPerDay: mean(walks),
    maxWalkMinutesDay: Math.max(0, ...walks),
    homeMinutesPerDay: mean(
      plan.days.map((d) => (d.fromHome?.minutes ?? 0) + (d.toHome?.minutes ?? 0)),
    ),
    emptyDays: plan.days.filter((d) => d.stops.length === 0).length,
    hoursAssumedShare: ratio(stops.filter((s) => s.hoursAssumed).length, stops.length),
    warnings: plan.warnings.length,
  };
}

export function mean(values: readonly number[]): number {
  return ratio(
    values.reduce((sum, v) => sum + v, 0),
    values.length,
  );
}

function ratio(part: number, whole: number): number {
  return whole === 0 ? 0 : part / whole;
}
