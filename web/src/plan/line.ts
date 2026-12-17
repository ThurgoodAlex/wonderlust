import { dayView, type DayItem } from './dayView';
import type { PackInfos } from './route';
import { tripDays, type Trip } from './trip';

/** One row of the whole trip drawn as a single line, top to bottom. */
export type LineRow =
  | { readonly kind: 'city'; readonly key: string; readonly day: number; readonly leg: number }
  | { readonly kind: 'day'; readonly key: string; readonly day: number }
  | {
      readonly kind: 'stop';
      readonly key: string;
      readonly day: number;
      readonly item: Extract<DayItem, { kind: 'stop' }>;
    }
  | {
      readonly kind: 'ride';
      readonly key: string;
      readonly day: number;
      readonly item: Extract<DayItem, { kind: 'transfer' }>;
    };

/**
 * Every city, day and stop of the trip in order, like the stations of one transit line. A travel
 * day keeps its own row once; the ride and the new city's station sit inside it, between the
 * morning's stops and the arrival's, so scrolling past them keeps the map on that day.
 */
export function tripLine(trip: Trip, infos: PackInfos): LineRow[] {
  const rows: LineRow[] = [];
  let city = -1;
  const enter = (leg: number, day: number) => {
    if (leg === city) return;
    city = leg;
    rows.push({ kind: 'city', key: `city:${leg}`, day, leg });
  };
  for (let index = 0; index < tripDays(trip); index++) {
    const view = dayView(trip, index, infos);
    if (!view) continue;
    const first = view.day.parts[0];
    if (first) enter(first.leg, index);
    rows.push({ kind: 'day', key: `day:${index}`, day: index });
    for (const item of view.items) {
      if (item.kind === 'transfer') {
        rows.push({ kind: 'ride', key: item.key, day: index, item });
        enter(item.index + 1, index);
      } else {
        enter(item.part.leg, index);
        rows.push({ kind: 'stop', key: item.key, day: index, item });
      }
    }
    // A travel day with nothing planned after the ride still arrives in the new city.
    const last = view.day.parts[view.day.parts.length - 1];
    if (last && view.day.transfer !== null) enter(last.leg, index);
  }
  return rows;
}

/** The row to show for a day: its open stop's, else the day's own. */
export function lineRowAt(
  rows: readonly LineRow[],
  day: number,
  key: string | null,
): LineRow | undefined {
  return (
    rows.find((r) => r.day === day && key !== null && r.key === key) ??
    rows.find((r) => r.kind === 'day' && r.day === day)
  );
}
