import { haversineMeters, type LatLng } from '../geo/haversine';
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
  const byBoat = boatLegsOf(pack);

  return (from, to) => {
    if (from === to) return 0;
    if (byBoat(from, to)) return BOAT_MINUTES;
    const a = routed[from]?.get(to);
    const b = routed[to]?.get(from);
    const meters =
      a !== undefined || b !== undefined
        ? Math.min(a ?? Infinity, b ?? Infinity)
        : straightLineMeters(pack, from, to) * detourFactor;
    return meters / metersPerMinute;
  };
}

/**
 * Walking time from a point that isn't a place (where the traveler is): straight-line distance ×
 * the pack's detour factor, as for places with no routed leg between them.
 */
export function walkMinutesFromPoint(pack: CityPack, from: LatLng, to: number): number {
  const place = pack.places[to];
  if (!place) throw new RangeError(`no place at index ${to}`);
  return (haversineMeters(from, place) * pack.walking.detourFactor) / pack.walking.metersPerMinute;
}

function straightLineMeters(pack: CityPack, from: number, to: number): number {
  const a = pack.places[from];
  const b = pack.places[to];
  if (!a || !b) throw new RangeError(`no place at index ${a ? to : from}`);
  return haversineMeters(a, b);
}

/** Waiting for the boat plus the ride, between the mainland and an island sight. */
export const BOAT_MINUTES = 35;
/** A footpath-connected group this small (and cut off from the rest) is an island, not a street. */
const MAX_ISLAND_SHARE = 0.05;
/** Straight-line gap below which a cut-off group is just missing footpaths, not water. */
const MIN_WATER_METERS = 600;

/**
 * Whether getting between two places takes a boat. Routed footpaths only ever link places on
 * the same land, so a small group of places with no footpath to the rest (the Statue of Liberty
 * and Ellis Island) is an island, if it also lies well apart from everything else. Places with
 * no footpath legs at all are left alone: that is missing data, not water.
 */
export interface BoatLegs {
  (from: number, to: number): boolean;
  /** Whether a place is on an island: cut off from the mainland footpaths. */
  island(place: number): boolean;
}

export function createBoatLegs(pack: CityPack): BoatLegs {
  const parent = pack.places.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] ?? root;
    parent[i] = root;
    return root;
  };
  pack.places.forEach((place, i) => {
    for (const leg of place.walk) parent[find(i)] = find(leg.to);
  });
  const size = new Map<number, number>();
  pack.places.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1));
  const largest = Math.max(0, ...size.values());
  const islandLimit = Math.min(Math.max(8, pack.places.length * MAX_ISLAND_SHARE), largest / 4);
  const isSmall = (i: number) => (size.get(find(i)) ?? 0) <= islandLimit;
  const islandCache = new Map<number, boolean>();
  const isIsland = (i: number) => {
    const root = find(i);
    const cached = islandCache.get(root);
    if (cached !== undefined) return cached;
    let island = (size.get(root) ?? 0) >= 2 && isSmall(i);
    // Water, not a missing footpath: no place on bigger land lies close to any of the group.
    for (let a = 0; island && a < pack.places.length; a++) {
      if (find(a) !== root) continue;
      for (let o = 0; island && o < pack.places.length; o++) {
        if (!isSmall(o) && straightLineMeters(pack, a, o) < MIN_WATER_METERS) island = false;
      }
    }
    islandCache.set(root, island);
    return island;
  };

  // One island can split into several footpath groups, so close places stay a walk.
  const leg = (from: number, to: number) =>
    find(from) !== find(to) &&
    (isIsland(from) || isIsland(to)) &&
    straightLineMeters(pack, from, to) >= MIN_WATER_METERS;
  return Object.assign(leg, { island: isIsland });
}

const boatLegCache = new WeakMap<CityPack, BoatLegs>();

/** `createBoatLegs`, built once per pack. */
export function boatLegsOf(pack: CityPack): BoatLegs {
  let legs = boatLegCache.get(pack);
  if (!legs) {
    legs = createBoatLegs(pack);
    boatLegCache.set(pack, legs);
  }
  return legs;
}
