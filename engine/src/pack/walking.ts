import { haversineMeters } from '../geo/haversine';
import type { CityPack } from './types';

/** Walking minutes between two places, by index into `pack.places`. */
export type WalkMinutes = (from: number, to: number) => number;

/**
 * Walking time from the pack: the routed footpath distance when either place lists the other
 * among its nearest neighbors, otherwise straight-line distance × the pack's detour factor.
 */
export function createWalkMinutes(pack: CityPack): WalkMinutes {
  const { metersPerMinute, detourFactor } = pack.walking;
  const routed = pack.places.map((place) => new Map(place.walk.map((leg) => [leg.to, leg.meters])));

  return (from, to) => {
    if (from === to) return 0;
    const a = routed[from]?.get(to);
    const b = routed[to]?.get(from);
    const meters =
      a !== undefined || b !== undefined
        ? Math.min(a ?? Infinity, b ?? Infinity)
        : straightLineMeters(pack, from, to) * detourFactor;
    return meters / metersPerMinute;
  };
}

function straightLineMeters(pack: CityPack, from: number, to: number): number {
  const a = pack.places[from];
  const b = pack.places[to];
  if (!a || !b) throw new RangeError(`no place at index ${a ? to : from}`);
  return haversineMeters(a, b);
}
