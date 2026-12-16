import {
  legBetween,
  PACES,
  rideTimes,
  travelDayWindows,
  travelHalves,
  type DayWindow,
  type HomeLeg,
  type PlanRequest,
  type RideTimes,
} from '@wonderlust/engine';
import type { PackInfo, PackSource } from '../solver/protocol';
import { planRequest, type Trip } from './trip';

/** Pack details by city, as loaded so far. */
export type PackInfos = Readonly<Partial<Record<PackSource, PackInfo>>>;

/** Where a travel day starts or ends in a city. */
export interface TripStation {
  /** null when the pack has no stations and the city centre stands in. */
  readonly osmId: string | null;
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
}

/** The chosen station, else the city's main one, else its centre. */
export function stationOf(info: PackInfo, osmId: string | null): TripStation {
  const station = info.stations.find((s) => s.osmId === osmId) ?? info.stations[0];
  if (station) return station;
  const [lng, lat] = info.center;
  return { osmId: null, name: `${info.city} centre`, lat, lng };
}

/** Everything about one travel day: the ride, which halves get stops, and their windows. */
export interface TravelDay {
  readonly from: TripStation;
  readonly to: TripStation;
  readonly times: RideTimes;
  readonly halves: { readonly morning: boolean; readonly evening: boolean };
  readonly morning: DayWindow;
  readonly evening: DayWindow;
  /** From the arrival station to the new city's lodging, when it is set. */
  readonly toLodging: HomeLeg | null;
}

/** The travel day of transfer `index`, or null until both cities' packs are known. */
export function travelDay(trip: Trip, index: number, infos: PackInfos): TravelDay | null {
  const transfer = trip.transfers[index];
  const fromInfo = infos[trip.legs[index]?.source ?? 'demo'];
  const toInfo = infos[trip.legs[index + 1]?.source ?? 'demo'];
  if (!transfer || !fromInfo || !toInfo) return null;
  const from = stationOf(fromInfo, transfer.fromStation);
  const to = stationOf(toInfo, transfer.toStation);
  const times = rideTimes(transfer, from, to);
  const halves = travelHalves(transfer, times);
  const pace = PACES[trip.preferences.pace];
  const lodging = trip.legs[index + 1]?.lodging;
  const toLodging = lodging ? legBetween(toInfo.walking, to, lodging, pace.maxLegMinutes) : null;
  const windows = travelDayWindows(
    times,
    halves,
    pace,
    from,
    to,
    ...(lodging && toLodging ? [{ at: lodging, minutes: toLodging.minutes }] : []),
  );
  return { from, to, times, halves, ...windows, toLodging };
}

/** The solver request for one city: its days, with the travel days at either end narrowed. */
export function legRequest(trip: Trip, legIndex: number, infos: PackInfos): PlanRequest {
  const request = planRequest(trip, legIndex);
  const windows: Record<number, DayWindow> = {};
  const arrival = legIndex > 0 ? travelDay(trip, legIndex - 1, infos) : null;
  const departure = travelDay(trip, legIndex, infos);
  if (arrival) windows[0] = arrival.evening;
  if (departure) windows[request.days - 1] = departure.morning;
  return Object.keys(windows).length > 0 ? { ...request, windows } : request;
}
