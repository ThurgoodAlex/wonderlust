import {
  CATEGORIES,
  type AboutSource,
  type Category,
  type CityPack,
  type Neighborhood,
  type OpeningInterval,
  type Place,
  type PlaceAbout,
  type PlacePhoto,
  type PlaceSignals,
  type Station,
  type WalkLeg,
  type WalkingParams,
  type Weekday,
} from './types';

/** The pack JSON doesn't match format v1. `message` names the offending path. */
export class PackFormatError extends Error {
  override name = 'PackFormatError';
}

type Json = Record<string, unknown>;

/**
 * Validate a city pack once, at load, and convert it to engine types. Everything inside the
 * engine trusts the result.
 */
export function parsePack(input: unknown): CityPack {
  const root = object(input, 'pack');
  const neighborhoods = array(root['neighborhoods'], 'neighborhoods').map((n, i) =>
    parseNeighborhood(n, `neighborhoods[${i}]`),
  );
  const rawPlaces = array(root['places'], 'places');
  const places = rawPlaces.map((p, i) =>
    parsePlace(p, `places[${i}]`, rawPlaces.length, neighborhoods.length),
  );
  return {
    id: nonEmptyString(root['id'], 'id'),
    city: nonEmptyString(root['city'], 'city'),
    osmTimestamp: string(root['osmTimestamp'], 'osmTimestamp'),
    attribution: nonEmptyString(root['attribution'], 'attribution'),
    bbox: root['bbox'] === null ? null : parseBbox(root['bbox']),
    walking: parseWalking(root['walking']),
    neighborhoods,
    places,
    stations: root['stations'] === undefined ? [] : parseStations(root['stations']),
    country: root['country'] == null ? null : nonEmptyString(root['country'], 'country'),
  };
}

function parseStations(input: unknown): Station[] {
  return array(input, 'stations').map((s, i) => {
    const path = `stations[${i}]`;
    const station = object(s, path);
    return {
      osmId: nonEmptyString(station['osmId'], `${path}.osmId`),
      name: nonEmptyString(station['name'], `${path}.name`),
      lat: number(station['lat'], `${path}.lat`),
      lng: number(station['lng'], `${path}.lng`),
    };
  });
}

function parseWalking(input: unknown): WalkingParams {
  const w = object(input, 'walking');
  return {
    metersPerMinute: positive(w['metersPerMinute'], 'walking.metersPerMinute'),
    detourFactor: positive(w['detourFactor'], 'walking.detourFactor'),
    neighborsPerPlace: number(w['neighborsPerPlace'], 'walking.neighborsPerPlace'),
  };
}

function parseBbox(input: unknown): CityPack['bbox'] {
  const values = array(input, 'bbox').map((v, i) => number(v, `bbox[${i}]`));
  const [minLat, minLng, maxLat, maxLng] = values;
  if (
    values.length !== 4 ||
    minLat === undefined ||
    minLng === undefined ||
    maxLat === undefined ||
    maxLng === undefined
  ) {
    throw new PackFormatError('bbox: expected [minLat, minLng, maxLat, maxLng]');
  }
  return [minLat, minLng, maxLat, maxLng];
}

function parseNeighborhood(input: unknown, path: string): Neighborhood {
  const n = object(input, path);
  return {
    name: nonEmptyString(n['name'], `${path}.name`),
    lat: number(n['lat'], `${path}.lat`),
    lng: number(n['lng'], `${path}.lng`),
  };
}

function parsePlace(
  input: unknown,
  path: string,
  placeCount: number,
  neighborhoodCount: number,
): Place {
  const p = object(input, path);
  const neighborhood = integer(p['neighborhood'], `${path}.neighborhood`);
  if (neighborhood < 0 || neighborhood >= neighborhoodCount) {
    throw new PackFormatError(`${path}.neighborhood: index ${neighborhood} out of range`);
  }
  const cuisine = p['cuisine'];
  return {
    osmId: nonEmptyString(p['osmId'], `${path}.osmId`),
    name: nonEmptyString(p['name'], `${path}.name`),
    lat: number(p['lat'], `${path}.lat`),
    lng: number(p['lng'], `${path}.lng`),
    category: parseCategory(p['category'], `${path}.category`),
    neighborhood,
    chain: boolean(p['chain'], `${path}.chain`),
    mustSee: p['mustSee'] === undefined ? false : boolean(p['mustSee'], `${path}.mustSee`),
    fee: p['fee'] === undefined || p['fee'] === null ? null : boolean(p['fee'], `${path}.fee`),
    openingHours:
      p['openingHours'] === null ? null : string(p['openingHours'], `${path}.openingHours`),
    hours: p['hours'] === null ? null : parseHours(p['hours'], `${path}.hours`),
    signals: parseSignals(p['signals'], `${path}.signals`),
    cuisine:
      cuisine === undefined
        ? []
        : array(cuisine, `${path}.cuisine`).map((c, i) => string(c, `${path}.cuisine[${i}]`)),
    kind: p['kind'] == null ? null : nonEmptyString(p['kind'], `${path}.kind`),
    about: p['about'] == null ? null : parseAbout(p['about'], `${path}.about`),
    photo: p['photo'] == null ? null : parsePhoto(p['photo'], `${path}.photo`),
    walk: parseWalk(p['walk'], `${path}.walk`, placeCount),
  };
}

const ABOUT_SOURCES: readonly AboutSource[] = ['wikipedia', 'osm', 'wikidata'];

function parseAbout(input: unknown, path: string): PlaceAbout {
  const a = object(input, path);
  const source = string(a['source'], `${path}.source`);
  if (!(ABOUT_SOURCES as readonly string[]).includes(source)) {
    throw new PackFormatError(`${path}.source: unknown source "${source}"`);
  }
  return {
    text: nonEmptyString(a['text'], `${path}.text`),
    source: source as AboutSource,
    title: a['title'] == null ? null : nonEmptyString(a['title'], `${path}.title`),
  };
}

/** Photos load from Wikimedia's own image hosts only, which the app caches for offline. */
const PHOTO_URL = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;

function parsePhoto(input: unknown, path: string): PlacePhoto {
  const p = object(input, path);
  const url = nonEmptyString(p['url'], `${path}.url`);
  if (!PHOTO_URL.test(url)) {
    throw new PackFormatError(`${path}.url: not a Wikimedia image URL`);
  }
  return {
    url,
    file: nonEmptyString(p['file'], `${path}.file`),
    credit: nonEmptyString(p['credit'], `${path}.credit`),
    license: nonEmptyString(p['license'], `${path}.license`),
  };
}

function parseCategory(input: unknown, path: string): Category {
  const value = string(input, path);
  if (!(CATEGORIES as readonly string[]).includes(value)) {
    throw new PackFormatError(`${path}: unknown category "${value}"`);
  }
  return value as Category;
}

function parseHours(input: unknown, path: string): OpeningInterval[] {
  return array(input, path).map((interval, i) => {
    const values = array(interval, `${path}[${i}]`).map((v) => integer(v, `${path}[${i}]`));
    const [day, opens, closes] = values;
    if (
      values.length !== 3 ||
      day === undefined ||
      opens === undefined ||
      closes === undefined ||
      day < 0 ||
      day > 6 ||
      opens < 0 ||
      closes <= opens ||
      closes > 2 * 1440
    ) {
      throw new PackFormatError(`${path}[${i}]: expected [weekday 0-6, opens, closes > opens]`);
    }
    return [day as Weekday, opens, closes] as const;
  });
}

function parseSignals(input: unknown, path: string): PlaceSignals {
  const s = object(input, path);
  return {
    wikidata: boolean(s['wikidata'], `${path}.wikidata`),
    wikipedia: boolean(s['wikipedia'], `${path}.wikipedia`),
    website: boolean(s['website'], `${path}.website`),
    openingHours: boolean(s['openingHours'], `${path}.openingHours`),
    heritage: boolean(s['heritage'], `${path}.heritage`),
    touristAttraction: boolean(s['touristAttraction'], `${path}.touristAttraction`),
    tagCount: integer(s['tagCount'], `${path}.tagCount`),
  };
}

function parseWalk(input: unknown, path: string, placeCount: number): WalkLeg[] {
  const flat = array(input, path).map((v) => number(v, path));
  if (flat.length % 2 !== 0) {
    throw new PackFormatError(`${path}: expected [placeIndex, meters, …] pairs`);
  }
  const legs: WalkLeg[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const to = flat[i] ?? -1;
    const meters = flat[i + 1] ?? -1;
    if (!Number.isInteger(to) || to < 0 || to >= placeCount || meters < 0) {
      throw new PackFormatError(`${path}: bad leg [${to}, ${meters}]`);
    }
    legs.push({ to, meters });
  }
  return legs;
}

// --- primitive checks -------------------------------------------------------------------------

function object(value: unknown, path: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PackFormatError(`${path}: expected an object`);
  }
  return value as Json;
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new PackFormatError(`${path}: expected an array`);
  return value;
}

function string(value: unknown, path: string): string {
  if (typeof value !== 'string') throw new PackFormatError(`${path}: expected a string`);
  return value;
}

function nonEmptyString(value: unknown, path: string): string {
  const s = string(value, path);
  if (s.trim() === '') throw new PackFormatError(`${path}: expected a non-empty string`);
  return s;
}

function number(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new PackFormatError(`${path}: expected a number`);
  }
  return value;
}

function positive(value: unknown, path: string): number {
  const n = number(value, path);
  if (n <= 0) throw new PackFormatError(`${path}: expected a positive number`);
  return n;
}

function integer(value: unknown, path: string): number {
  const n = number(value, path);
  if (!Number.isInteger(n)) throw new PackFormatError(`${path}: expected an integer`);
  return n;
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw new PackFormatError(`${path}: expected a boolean`);
  return value;
}
