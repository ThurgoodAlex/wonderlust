// Runs the engine off the main thread so the UI stays responsive while plans are solved.
import {
  describePlace,
  moveStop,
  replanDay,
  replanRestOfDay,
  solvePlan,
  type CityPack,
  type Plan,
} from '@wonderlust/engine';
import { loadPack, PackMissingError } from './packs';
import { searchPack, type SearchHit } from './search';
import type {
  MustSeeInfo,
  PackInfo,
  PackSource,
  PlaceInfo,
  Places,
  Solved,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

/**
 * Packs parsed so far, most recently used last. A multi-city trip solves leg by leg, so at most
 * two are kept: the leg being solved and the one before it (ADR-017).
 */
const packs = new Map<PackSource, CityPack>();
const KEEP_PACKS = 2;

async function packFor(source: PackSource): Promise<CityPack> {
  let pack = packs.get(source);
  if (!pack) pack = await loadPack(source, import.meta.env.BASE_URL);
  packs.delete(source);
  packs.set(source, pack);
  while (packs.size > KEEP_PACKS) {
    const oldest = packs.keys().next().value;
    if (oldest === undefined) break;
    packs.delete(oldest);
  }
  return pack;
}

function placesOf(current: CityPack, plan: Plan): Record<number, PlaceInfo> {
  const places: Record<number, PlaceInfo> = {};
  for (const stop of plan.days.flatMap((d) => d.stops)) {
    const place = current.places[stop.place];
    if (!place) continue;
    places[stop.place] = {
      lat: place.lat,
      lng: place.lng,
      neighborhood: current.neighborhoods[place.neighborhood]?.name ?? '',
      openingHours: place.openingHours,
      hours: place.hours,
      description: describePlace(place),
      mustSee: place.mustSee,
      photo: place.photo,
    };
  }
  return places;
}

function mustSeesOf(current: CityPack): MustSeeInfo[] {
  return current.places
    .map((place, i) => ({ place, i }))
    .filter(({ place }) => place.mustSee)
    .map(({ place, i }) => ({
      place: i,
      name: place.name,
      lat: place.lat,
      lng: place.lng,
      neighborhood: current.neighborhoods[place.neighborhood]?.name ?? '',
      description: describePlace(place),
      photo: place.photo,
    }));
}

function center(current: CityPack): readonly [number, number] {
  if (current.bbox) {
    const [minLat, minLng, maxLat, maxLng] = current.bbox;
    return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
  }
  const n = Math.max(current.neighborhoods.length, 1);
  const lng = current.neighborhoods.reduce((s, x) => s + x.lng, 0) / n;
  const lat = current.neighborhoods.reduce((s, x) => s + x.lat, 0) / n;
  return [lng, lat];
}

function solved(current: CityPack, run: () => Plan): Solved {
  const started = performance.now();
  const plan = run();
  return { plan, places: placesOf(current, plan), milliseconds: performance.now() - started };
}

async function handle(
  message: WorkerRequest,
): Promise<PackInfo | Places | Solved | readonly SearchHit[]> {
  const pack = await packFor(message.source);
  if (message.type === 'load') {
    return {
      source: message.source,
      id: pack.id,
      city: pack.city,
      attribution: pack.attribution,
      osmTimestamp: pack.osmTimestamp,
      center: center(pack),
      demo: message.source === 'demo',
      stations: pack.stations,
      country: pack.country,
      mustSees: mustSeesOf(pack),
      walking: pack.walking,
    };
  }
  if (message.type === 'search') return searchPack(pack, message.query);
  const current = pack;
  if (message.type === 'places') return placesOf(current, message.plan);
  if (message.type === 'solve') return solved(current, () => solvePlan(current, message.request));
  if (message.type === 'moveStop') {
    const { request, plan, place, toDay } = message;
    return solved(current, () => moveStop(current, request, plan, place, toDay));
  }
  if (message.type === 'replanRestOfDay') {
    const { request, plan, dayIndex, now, adjust, from } = message;
    const options = { now, adjust, ...(from && { from }) };
    return solved(current, () => replanRestOfDay(current, request, plan, dayIndex, options));
  }
  return solved(current, () => replanDay(current, message.request, message.plan, message.dayIndex));
}

// The web tsconfig uses the DOM lib, not WebWorker (they conflict), so type the bits we use.
interface WorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerRequest>) => void): void;
  postMessage(message: WorkerResponse): void;
}
const scope = self as unknown as WorkerScope;
scope.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id } = event.data;
  handle(event.data).then(
    (value) => scope.postMessage({ id, ok: true, value } satisfies WorkerResponse),
    (error: unknown) =>
      scope.postMessage({
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        missing: error instanceof PackMissingError,
      } satisfies WorkerResponse),
  );
});
