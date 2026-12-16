/**
 * Where the traveler sleeps in a city: full days leave from it in the morning and come back to
 * it at night. The trip there and back is a walk when it's short, else a tram, metro or taxi.
 */
import { haversineMeters, type LatLng } from '../geo/haversine';
import type { CityPack, WalkingParams } from '../pack/types';

/** Getting between the lodging and a stop. */
export interface HomeLeg {
  readonly minutes: number;
  /** walk: within the pace's longest walk. transit: further, so a tram, metro or taxi. */
  readonly mode: 'walk' | 'transit';
}

/**
 * A ride across town, roughly: walking to a stop and waiting, then about 20 km/h on a tram or
 * metro. Packs have no timetables, so this is an estimate and the app says "about".
 */
export const TRANSIT_OVERHEAD_MINUTES = 10;
export const TRANSIT_MINUTES_PER_KM = 3;
/**
 * Good places this close to the lodging weigh more when the city is split into day areas, so a
 * day tends to form around where the traveler stays.
 */
export const LODGING_PULL_RADIUS_METERS = 1500;
export const LODGING_PULL_WEIGHT = 1.5;
/** Each day also considers the best breakfast and dinner places this close to the lodging. */
export const LODGING_FOOD_RADIUS_METERS = 700;

/** The way between the lodging and a place: a walk up to `maxWalkMinutes`, else a ride. */
export function homeLeg(
  pack: CityPack,
  lodging: LatLng,
  place: number,
  maxWalkMinutes: number,
): HomeLeg {
  const to = pack.places[place];
  if (!to) throw new RangeError(`no place at index ${place}`);
  return legBetween(pack.walking, lodging, to, maxWalkMinutes);
}

/** Same between two points, such as the arrival station and the lodging. */
export function legBetween(
  walking: Pick<WalkingParams, 'metersPerMinute' | 'detourFactor'>,
  from: LatLng,
  to: LatLng,
  maxWalkMinutes: number,
): HomeLeg {
  const meters = haversineMeters(from, to);
  // As `walkMinutesFromPoint`: points have no routed footpaths, so straight line × detour.
  const walk = (meters * walking.detourFactor) / walking.metersPerMinute;
  if (walk <= maxWalkMinutes) return { minutes: walk, mode: 'walk' };
  const ride = TRANSIT_OVERHEAD_MINUTES + (TRANSIT_MINUTES_PER_KM * meters) / 1000;
  return { minutes: Math.min(ride, walk), mode: 'transit' };
}
