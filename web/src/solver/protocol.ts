import type {
  OpeningInterval,
  Plan,
  PlaceDescription,
  PlacePhoto,
  PlanRequest,
  RestOfDayAdjust,
  Station,
  WalkingParams,
} from '@wonderlust/engine';
import type { SearchHit } from './search';

/** A city built on demand (ADR-019): `r` and its OpenStreetMap relation id, e.g. `r5400890`. */
export type OnDemandSource = `r${number}`;

/**
 * Where a city pack comes from. Curated packs are static files built by `packs/`; any other
 * city is built the first time someone asks for it.
 */
export type PackSource =
  'prague' | 'vienna' | 'salzburg' | 'munich' | 'new-york' | 'demo' | OnDemandSource;

/**
 * The OSM boundary relations of the cities that ship as packs of their own. Searching the world
 * finds these relations too, so they stand for the curated city (routed footpaths, offline map)
 * instead of a second, quick-built copy.
 */
const CURATED_RELATIONS: Readonly<Record<string, Exclude<PackSource, 'demo' | OnDemandSource>>> = {
  r435514: 'prague',
  r109166: 'vienna',
  r86538: 'salzburg',
  r62428: 'munich',
  r175905: 'new-york',
};

/** The curated city a found relation stands for, else the source itself. */
export function canonicalSource(source: PackSource): PackSource {
  return CURATED_RELATIONS[source] ?? source;
}

export function isOnDemand(source: string): source is OnDemandSource {
  return /^r[1-9][0-9]{0,11}$/.test(source);
}

export interface PackInfo {
  readonly source: PackSource;
  /** The pack's own id and version, e.g. `prague@v1`. */
  readonly id: string;
  readonly city: string;
  readonly attribution: string;
  readonly osmTimestamp: string;
  readonly center: readonly [lng: number, lat: number];
  readonly demo: boolean;
  /** Main stations, main one first: where travel days start and end. */
  readonly stations: readonly Station[];
  /** ISO country code; null for packs built before it. */
  readonly country: string | null;
  /** The city's curated must-see sights, for picking the ones to plan days around. */
  readonly mustSees: readonly MustSeeInfo[];
  /** Walking speed and detour, for the way between a station and the lodging. */
  readonly walking: Pick<WalkingParams, 'metersPerMinute' | 'detourFactor'>;
}

export interface MustSeeInfo {
  /** Index into the pack's places. */
  readonly place: number;
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
  readonly neighborhood: string;
  readonly description: PlaceDescription;
  readonly photo: PlacePhoto | null;
}

/** What the UI needs about a planned place that the plan itself doesn't carry. */
export interface PlaceInfo {
  readonly lat: number;
  readonly lng: number;
  readonly neighborhood: string;
  readonly openingHours: string | null;
  /** Parsed weekly hours (null: unknown). Missing on trips saved before the plan showed them. */
  readonly hours?: readonly OpeningInterval[] | null;
  /** What the place is. Missing on trips saved before packs had descriptions. */
  readonly description?: PlaceDescription;
  /** On the city's must-see list. Missing on older saved trips. */
  readonly mustSee?: boolean;
  /** A Commons photo with its credit. Missing on older saved trips, null when there is none. */
  readonly photo?: PlacePhoto | null;
}

export interface Solved {
  readonly plan: Plan;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  readonly milliseconds: number;
}

export type SolverCall =
  | { readonly type: 'load'; readonly source: PackSource }
  /** Fresh place details for a saved plan, e.g. after the pack gained descriptions. */
  | { readonly type: 'places'; readonly source: PackSource; readonly plan: Plan }
  | { readonly type: 'solve'; readonly source: PackSource; readonly request: PlanRequest }
  /** Places and stations by name, to find where the lodging is. */
  | { readonly type: 'search'; readonly source: PackSource; readonly query: string }
  | {
      readonly type: 'replanDay';
      readonly source: PackSource;
      readonly request: PlanRequest;
      readonly plan: Plan;
      readonly dayIndex: number;
    }
  /** Move a stop to another day; both days are re-planned (engine `moveStop`). */
  | {
      readonly type: 'moveStop';
      readonly source: PackSource;
      readonly request: PlanRequest;
      readonly plan: Plan;
      readonly place: number;
      readonly toDay: number;
    }
  | {
      readonly type: 'replanRestOfDay';
      readonly source: PackSource;
      readonly request: PlanRequest;
      readonly plan: Plan;
      readonly dayIndex: number;
      /** Minutes from midnight, on the traveler's clock. */
      readonly now: number;
      readonly adjust: RestOfDayAdjust;
      /** Where the traveler is, from the phone's location. */
      readonly from: { readonly lat: number; readonly lng: number } | null;
    };

export type Places = Readonly<Record<number, PlaceInfo>>;

export type SolverReply<T extends SolverCall> = T['type'] extends 'load'
  ? PackInfo
  : T['type'] extends 'places'
    ? Places
    : T['type'] extends 'search'
      ? readonly SearchHit[]
      : Solved;

export type WorkerRequest = SolverCall & { readonly id: number };

export type WorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly value: PackInfo | Places | Solved | readonly SearchHit[];
    }
  | { readonly id: number; readonly ok: false; readonly error: string; readonly missing: boolean };
