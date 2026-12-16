import { haversineMeters, type LatLng } from '../geo/haversine';
import type { CityPack, Weekday } from '../pack/types';
import { at } from '../util/at';
import { openWindows } from './rules';
import type { Pin } from './solve';

/** Picks closer than this share a day when there's room: one walk, not two trips across town. */
export const SAME_DAY_METERS = 1500;

/**
 * Give each place the traveler picked (their must-sees) a day, so days are built around them.
 * Picks near each other share a day, up to `perDay`; each group goes to the day with the
 * fewest picks on which all of it is open. Picks never open on the trip's days are left out.
 */
export function anchorPins(
  pack: CityPack,
  picks: readonly number[],
  weekdays: readonly Weekday[],
  perDay: number,
): Pin[] {
  const openOn = (place: number, weekday: Weekday) =>
    openWindows(at(pack.places, place), weekday).windows.length > 0;
  const usable = [...new Set(picks)].filter(
    (p) => pack.places[p] && weekdays.some((w) => openOn(p, w)),
  );
  let groups = usable.map((p) => [p]);

  // Merge the closest pair of groups: always while there are more groups than days, and
  // after that only while they're close enough to walk between.
  for (;;) {
    const pair = closestPair(pack, groups, perDay, groups.length > weekdays.length);
    if (!pair) break;
    const [a, b, meters] = pair;
    if (groups.length <= weekdays.length && meters > SAME_DAY_METERS) break;
    groups = [...groups.filter((_, i) => i !== a && i !== b), [...at(groups, a), ...at(groups, b)]];
  }

  const count = weekdays.map(() => 0);
  const pins: Pin[] = [];
  for (const group of [...groups].sort((x, y) => y.length - x.length || at(x, 0) - at(y, 0))) {
    const openDays = (day: number) => group.filter((p) => openOn(p, at(weekdays, day))).length;
    let best = 0;
    for (let day = 1; day < weekdays.length; day++) {
      const better =
        openDays(day) > openDays(best) ||
        (openDays(day) === openDays(best) && at(count, day) < at(count, best));
      if (better) best = day;
    }
    for (const place of group) {
      // A pick closed on the group's day goes to the emptiest day it is open.
      const day = openOn(place, at(weekdays, best))
        ? best
        : weekdays
            .map((_, d) => d)
            .filter((d) => openOn(place, at(weekdays, d)))
            .sort((x, y) => at(count, x) - at(count, y) || x - y)[0];
      if (day === undefined) continue;
      count[day] = at(count, day) + 1;
      pins.push({ place, dayIndex: day });
    }
  }
  return pins.sort((x, y) => x.dayIndex - y.dayIndex || x.place - y.place);
}

/** The two closest groups whose merge fits `perDay`, or any two when `force` is set. */
function closestPair(
  pack: CityPack,
  groups: readonly (readonly number[])[],
  perDay: number,
  force: boolean,
): [number, number, number] | null {
  const centres = groups.map((g) => centre(g.map((p) => at(pack.places, p))));
  let best: [number, number, number] | null = null;
  let bestAny: [number, number, number] | null = null;
  for (let a = 0; a < groups.length; a++) {
    for (let b = a + 1; b < groups.length; b++) {
      const meters = haversineMeters(at(centres, a), at(centres, b));
      if (!bestAny || meters < bestAny[2]) bestAny = [a, b, meters];
      const fits = at(groups, a).length + at(groups, b).length <= perDay;
      if (fits && (!best || meters < best[2])) best = [a, b, meters];
    }
  }
  return best ?? (force ? bestAny : null);
}

function centre(points: readonly LatLng[]): LatLng {
  const n = Math.max(points.length, 1);
  return {
    lat: points.reduce((s, p) => s + p.lat, 0) / n,
    lng: points.reduce((s, p) => s + p.lng, 0) / n,
  };
}
