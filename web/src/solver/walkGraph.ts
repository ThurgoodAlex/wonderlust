import { parseWalkGraph, routeWalk, type LatLng, type WalkGraph } from '@wonderlust/engine';
import { resolveCityFiles } from './cityInfo';
import { cityFiles } from './files';
import { isOnDemand, type PackSource } from './protocol';

const loaded = new Map<PackSource, Promise<WalkGraph | null>>();

/** Where a city's footpath graph is: next to its pack (ADR-021). Null for cities without one. */
export function walkGraphUrl(source: PackSource, baseUrl: string): string | null {
  const files = cityFiles(source, baseUrl);
  return files ? files.pack.replace(/\.json$/, '.walk.json') : null;
}

/**
 * A city's footpath graph, fetched once. Null when the city has none (or it can't be read): the
 * map then draws straight lines between stops, as before.
 */
export function loadWalkGraph(source: PackSource, baseUrl: string): Promise<WalkGraph | null> {
  const known = loaded.get(source);
  if (known) return known;
  const request = graphUrl(source, baseUrl).then((url) => (url ? fetchGraph(url) : null));
  loaded.set(source, request);
  // A failure may be a dropped connection: try again next time instead of remembering it.
  void request.then((graph) => {
    if (!graph) loaded.delete(source);
  });
  return request;
}

/** A city built on demand gets its graph with its full pack, named in its `city.json`. */
async function graphUrl(source: PackSource, baseUrl: string): Promise<string | null> {
  if (!isOnDemand(source)) return walkGraphUrl(source, baseUrl);
  return (await resolveCityFiles(source, baseUrl))?.walk ?? null;
}

async function fetchGraph(url: string): Promise<WalkGraph | null> {
  try {
    const response = await fetch(url);
    const isJson = response.headers.get('content-type')?.includes('json') ?? false;
    // Vite's dev server answers a missing file with index.html, so check the type too.
    if (!response.ok || !isJson) return null;
    return parseWalkGraph(await response.json());
  } catch {
    return null;
  }
}

const routes = new WeakMap<WalkGraph, Map<string, readonly LatLng[]>>();

/** The footpath between two places, or their straight line when none is found. Remembered. */
export function walkingPath(
  graph: WalkGraph | null,
  from: { readonly id: number } & LatLng,
  to: { readonly id: number } & LatLng,
): readonly LatLng[] {
  const straight = [from, to];
  if (!graph) return straight;
  let cache = routes.get(graph);
  if (!cache) routes.set(graph, (cache = new Map()));
  const key = `${from.id}>${to.id}`;
  let path = cache.get(key);
  if (!path) {
    path = routeWalk(graph, from, to) ?? straight;
    cache.set(key, path);
  }
  return path;
}
