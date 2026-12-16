/**
 * Hand-made, fictional packs for unit tests. Nothing here is real OSM data: the city is
 * "Testville" and ids are in a range real OSM nodes don't use in these tests' context.
 */
import type {
  Category,
  CityPack,
  OpeningInterval,
  Place,
  PlaceSignals,
  WalkLeg,
  Weekday,
} from '../pack/types';

export const NO_SIGNALS: PlaceSignals = {
  wikidata: false,
  wikipedia: false,
  website: false,
  openingHours: false,
  heritage: false,
  touristAttraction: false,
  tagCount: 4,
};

export interface FixturePlace {
  name: string;
  category: Category;
  /** Meters east and north of the fixture city centre; easier to reason about than degrees. */
  x: number;
  y: number;
  hours?: readonly OpeningInterval[] | null;
  chain?: boolean;
  mustSee?: boolean;
  fee?: boolean | null;
  signals?: Partial<PlaceSignals>;
  /** English Wikipedia article the place's description comes from. */
  wikipedia?: string;
  walk?: readonly WalkLeg[];
  neighborhood?: number;
}

const CENTRE = { lat: 50.0, lng: 14.0 };
const METERS_PER_DEG_LAT = 111_195;
const METERS_PER_DEG_LNG = METERS_PER_DEG_LAT * Math.cos((CENTRE.lat * Math.PI) / 180);

export function fixturePlace(p: FixturePlace, index: number): Place {
  const hours = p.hours === undefined ? null : p.hours;
  return {
    osmId: `node/${9_000_000_000 + index}`,
    name: p.name,
    lat: CENTRE.lat + p.y / METERS_PER_DEG_LAT,
    lng: CENTRE.lng + p.x / METERS_PER_DEG_LNG,
    category: p.category,
    neighborhood: p.neighborhood ?? 0,
    chain: p.chain ?? false,
    mustSee: p.mustSee ?? false,
    fee: p.fee ?? null,
    openingHours: hours === null ? null : 'fixture',
    hours,
    signals: { ...NO_SIGNALS, openingHours: hours !== null, ...p.signals },
    cuisine: [],
    kind: null,
    about: p.wikipedia ? { text: 'Fixture.', source: 'wikipedia', title: p.wikipedia } : null,
    photo: null,
    walk: p.walk ?? [],
  };
}

export function fixturePack(places: readonly FixturePlace[]): CityPack {
  return {
    id: 'testville@v1',
    city: 'Testville',
    osmTimestamp: '2026-12-14T21:00:00Z',
    attribution: 'Fictional test data',
    bbox: null,
    walking: { metersPerMinute: 75, detourFactor: 1.3, neighborsPerPlace: 30 },
    neighborhoods: [
      { name: 'Old Town', lat: CENTRE.lat, lng: CENTRE.lng },
      { name: 'Hillside', lat: CENTRE.lat + 0.02, lng: CENTRE.lng + 0.02 },
    ],
    places: places.map(fixturePlace),
    stations: [],
    country: null,
  };
}

/** Open every day of the week between `opens` and `closes` (minutes from midnight). */
export function daily(opens: number, closes: number): OpeningInterval[] {
  return ([0, 1, 2, 3, 4, 5, 6] as const).map((d: Weekday) => [d, opens, closes] as const);
}

export const h = (hours: number, minutes = 0): number => hours * 60 + minutes;

/** Deterministic PRNG (mulberry32) for generated fixtures. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
