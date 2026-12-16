import type { PlannedStop } from '@wonderlust/engine';
import type { PlaceInfo } from '../solver/protocol';
import { travelDay, type PackInfos, type TravelDay } from './route';
import { calendarDays, type CalendarDay, type LegDay, type Trip } from './trip';

/** One card in a day's row: a stop in one city, or the ride between two. */
export type DayItem =
  | {
      readonly kind: 'stop';
      /** Unique across the trip: place indexes repeat between cities' packs. */
      readonly key: string;
      readonly part: LegDay;
      readonly stop: PlannedStop;
      readonly info: PlaceInfo | undefined;
      /** 1-based, counting through the whole calendar day. */
      readonly number: number;
    }
  | {
      readonly kind: 'transfer';
      readonly key: string;
      readonly index: number;
      /** null until both cities' packs are known. */
      readonly travel: TravelDay | null;
    };

export interface DayView {
  readonly day: CalendarDay;
  /** On a travel day: the morning's stops, the ride, then the new city's stops. */
  readonly items: readonly DayItem[];
}

export function transferKey(index: number): string {
  return `transfer:${index}`;
}

/** A calendar day of the trip as the plan view shows it, or null past the trip's end. */
export function dayView(trip: Trip, index: number, infos: PackInfos): DayView | null {
  const day = calendarDays(trip)[index];
  if (!day) return null;
  const items: DayItem[] = [];
  let number = 0;
  day.parts.forEach((part, i) => {
    if (i > 0 && day.transfer !== null) {
      items.push({
        kind: 'transfer',
        key: transferKey(day.transfer),
        index: day.transfer,
        travel: travelDay(trip, day.transfer, infos),
      });
    }
    const leg = trip.legs[part.leg];
    for (const stop of leg?.plan?.days[part.dayIndex]?.stops ?? []) {
      items.push({
        kind: 'stop',
        key: `${part.leg}:${stop.place}`,
        part,
        stop,
        info: leg?.places[stop.place],
        number: ++number,
      });
    }
  });
  return { day, items };
}

/** The city a card belongs to: the ride's card shows the city being left. */
export function itemLeg(item: DayItem): number {
  return item.kind === 'stop' ? item.part.leg : item.index;
}
