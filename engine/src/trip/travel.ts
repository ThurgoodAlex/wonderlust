/**
 * Travel days between two cities of a trip (ADR-017): how long the ride takes, which halves of
 * the day get stops, and the day windows that keep those stops clear of the train.
 */
import { haversineMeters, type LatLng } from '../geo/haversine';
import type { PaceRules } from '../solver/rules';
import type { DayWindow } from '../solver/solve';

export const TRANSFER_MODES = ['train', 'bus', 'flight', 'ferry', 'car'] as const;
export type TransferMode = (typeof TRANSFER_MODES)[number];

/** What the traveler said about a ride. Times are minutes from midnight; null: not typed. */
export interface TransferTimes {
  readonly mode: TransferMode;
  readonly depart: number | null;
  readonly arrive: number | null;
  /** The traveler's choice for the morning half; null: by ride length. */
  readonly morning: boolean | null;
  /** Same for the arrival half. */
  readonly evening: boolean | null;
}

export interface RideTimes {
  readonly depart: number;
  /** On the departure day's clock: past 1440 when the ride ends after midnight. */
  readonly arrive: number;
  readonly ride: number;
  /** One of the times came from the distance estimate, not the traveler. */
  readonly estimated: boolean;
  readonly overnight: boolean;
}

/** Leaving at this time when the traveler hasn't typed one. */
export const DEFAULT_DEPARTURE = 11 * 60;
/** Getting to the platform before departure, and checking in and dropping bags after arrival. */
export const TRANSFER_BUFFER_MINUTES = 45;
/** A ride up to this long leaves room for a morning in the old city too. */
export const SHORT_RIDE_MINUTES = 3 * 60;
/** A ride longer than this, or arriving after `LATE_ARRIVAL`, leaves the day to the journey. */
export const LONG_RIDE_MINUTES = 6 * 60;
export const LATE_ARRIVAL = 20 * 60;
/** A half of the travel day that's off: no sightseeing and no meals planned. */
export const NO_STOPS: DayWindow = { maxStops: 0, budgetMinutes: 0 };

/**
 * A rough ride time from straight-line distance: about 0.9 min/km plus half an hour of stops and
 * slow running for a train or bus; two hours at airports plus 0.1 min/km for a flight.
 */
export function estimateRideMinutes(mode: TransferMode, from: LatLng, to: LatLng): number {
  const km = haversineMeters(from, to) / 1000;
  const minutes = mode === 'flight' ? 120 + 0.1 * km : 30 + 0.9 * km;
  return Math.round(minutes / 5) * 5;
}

/** Departure and arrival: as typed, or filled in from the estimate. */
export function rideTimes(transfer: TransferTimes, from: LatLng, to: LatLng): RideTimes {
  const { depart, arrive } = transfer;
  if (depart !== null && arrive !== null) {
    const overnight = arrive < depart;
    const end = overnight ? arrive + 24 * 60 : arrive;
    return { depart, arrive: end, ride: end - depart, estimated: false, overnight };
  }
  const ride = estimateRideMinutes(transfer.mode, from, to);
  const start = depart ?? (arrive !== null ? arrive - ride : DEFAULT_DEPARTURE);
  const end = start + ride;
  return { depart: start, arrive: end, ride, estimated: true, overnight: end >= 24 * 60 };
}

/** Which halves of the travel day get stops: by ride length, unless the traveler chose. */
export function travelHalves(
  transfer: TransferTimes,
  times: RideTimes,
): { readonly morning: boolean; readonly evening: boolean } {
  const journeyDay =
    times.overnight || times.ride > LONG_RIDE_MINUTES || times.arrive > LATE_ARRIVAL;
  const byLength = {
    morning: !journeyDay && times.ride <= SHORT_RIDE_MINUTES,
    evening: !journeyDay,
  };
  return {
    morning: transfer.morning ?? byLength.morning,
    evening: transfer.evening ?? byLength.evening,
  };
}

/**
 * The windows for the travel day's two halves. The morning ends at the departure station in
 * time for the train; the arrival half starts at the arrival station once settled in, with half
 * the pace's sightseeing and meals as usual.
 */
export function travelDayWindows(
  times: RideTimes,
  halves: { readonly morning: boolean; readonly evening: boolean },
  pace: PaceRules,
  fromStation: LatLng,
  toStation: LatLng,
  /**
   * Where the traveler stays in the new city, and the way there from the station. The arrival
   * half then starts there, once the bags are dropped. (The morning needs nothing: it leaves
   * from the old city's lodging, which the solver request carries.)
   */
  arrivalLodging?: { readonly at: LatLng; readonly minutes: number },
): { readonly morning: DayWindow; readonly evening: DayWindow } {
  return {
    morning: halves.morning
      ? { dayEnd: times.depart - TRANSFER_BUFFER_MINUTES, endAt: fromStation }
      : NO_STOPS,
    evening:
      halves.evening && !times.overnight
        ? {
            dayStart: times.arrive + TRANSFER_BUFFER_MINUTES + (arrivalLodging?.minutes ?? 0),
            ...(!arrivalLodging && { startAt: toStation }),
            maxStops: Math.ceil(pace.maxStops / 2),
          }
        : NO_STOPS,
  };
}
