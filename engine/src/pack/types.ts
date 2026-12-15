/**
 * City pack format v1, as written by the Python builder (packs/src/wonderlust_packs/pack.py).
 * See packs/README.md for the field-by-field description.
 */

export const CATEGORIES = [
  'museum',
  'gallery',
  'zoo',
  'viewpoint',
  'castle',
  'historic',
  'monument',
  'theatre',
  'park',
  'market',
  'cafe',
  'restaurant',
  'bar',
  'nightclub',
  'bookshop',
  'vintage',
  'records',
  'attraction',
  'memorial',
  'church',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** 0 = Monday … 6 = Sunday, as in the pack. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** [weekday, opens, closes] in minutes from midnight. `closes` can exceed 1440 (past midnight). */
export type OpeningInterval = readonly [weekday: Weekday, opens: number, closes: number];

export interface PlaceSignals {
  readonly wikidata: boolean;
  readonly wikipedia: boolean;
  readonly website: boolean;
  readonly openingHours: boolean;
  readonly heritage: boolean;
  readonly touristAttraction: boolean;
  readonly tagCount: number;
}

export interface WalkLeg {
  /** Index into `CityPack.places`. */
  readonly to: number;
  readonly meters: number;
}

export interface Place {
  /** Always a real OSM element, e.g. `node/123`. */
  readonly osmId: string;
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
  readonly category: Category;
  /** Index into `CityPack.neighborhoods`. */
  readonly neighborhood: number;
  /** Has an OSM brand tag. */
  readonly chain: boolean;
  /** On the city's short, curated list of sights a first-time visitor expects. */
  readonly mustSee: boolean;
  /** Entry costs money, from OSM `fee`/`charge`. null: not tagged. */
  readonly fee: boolean | null;
  /** Raw OSM `opening_hours`, or null when the place has none. */
  readonly openingHours: string | null;
  /** Parsed weekly hours. null: unknown or unparseable. []: always closed. */
  readonly hours: readonly OpeningInterval[] | null;
  readonly signals: PlaceSignals;
  readonly cuisine: readonly string[];
  /** Routed walking distances to nearby places, nearest first. */
  readonly walk: readonly WalkLeg[];
}

export interface Neighborhood {
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
}

export interface WalkingParams {
  readonly metersPerMinute: number;
  readonly detourFactor: number;
  readonly neighborsPerPlace: number;
}

export interface CityPack {
  /** e.g. `prague@v1`. */
  readonly id: string;
  readonly city: string;
  readonly osmTimestamp: string;
  readonly attribution: string;
  readonly bbox: readonly [minLat: number, minLng: number, maxLat: number, maxLng: number] | null;
  readonly walking: WalkingParams;
  readonly neighborhoods: readonly Neighborhood[];
  readonly places: readonly Place[];
}
