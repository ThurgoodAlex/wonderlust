import { cityFiles } from './files';
import { isOnDemand, type PackSource } from './protocol';

/** The pack file isn't deployed yet (e.g. Prague before its first build). */
export class PackMissingError extends Error {
  override name = 'PackMissingError';
}

/** What `cities/{id}/city.json` says about a city built on demand. */
export interface CityInfo {
  /** `quick`: estimated walks, online map. `full`: routed walks and an offline map (ADR-019). */
  readonly stage?: 'quick' | 'full';
  /** The pack's path under the site, e.g. `cities/r5400890/20261217050000.v1.json`. */
  readonly pack: string;
  /** The offline map's path, once the city has a full pack. */
  readonly tiles?: string;
  /** The footpath graph the map routes over (ADR-021), once the city has a full pack. */
  readonly walk?: string;
}

/** Reads the city's `city.json`. It is revalidated on every load (`no-cache`), so it's current. */
export async function fetchCityInfo(source: PackSource, baseUrl: string): Promise<CityInfo> {
  const response = await fetch(`${baseUrl}cities/${source}/city.json`);
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  if (response.status === 404 || response.status === 403 || (response.ok && !isJson)) {
    throw new PackMissingError(`The ${source} pack hasn't been built yet.`);
  }
  if (!response.ok) throw new Error(`Couldn't find the ${source} pack (HTTP ${response.status}).`);
  const info = (await response.json()) as Partial<CityInfo>;
  if (typeof info.pack !== 'string') throw new Error(`The ${source} pack's details are damaged.`);
  return {
    pack: info.pack,
    ...(info.stage === 'quick' || info.stage === 'full' ? { stage: info.stage } : {}),
    ...(typeof info.tiles === 'string' ? { tiles: info.tiles } : {}),
    ...(typeof info.walk === 'string' ? { walk: info.walk } : {}),
  };
}

/** A city's static files: `tiles` is null while an on-demand city has only its quick pack. */
export interface ResolvedFiles {
  readonly pack: string;
  readonly tiles: string | null;
  /** The footpath graph; curated cities keep it beside their pack, so it isn't listed here. */
  readonly walk?: string | null;
}

/**
 * The files a city needs, to plan and to draw its map. Curated cities have fixed paths; a city
 * built on demand is found through its `city.json`. Null for the demo city, and for an
 * on-demand city that is not built (or can't be reached).
 */
export async function resolveCityFiles(
  source: PackSource,
  baseUrl: string,
): Promise<ResolvedFiles | null> {
  const fixed = cityFiles(source, baseUrl);
  if (fixed) return fixed;
  if (!isOnDemand(source)) return null;
  try {
    const info = await fetchCityInfo(source, baseUrl);
    return {
      pack: `${baseUrl}${info.pack}`,
      tiles: info.tiles ? `${baseUrl}${info.tiles}` : null,
      walk: info.walk ? `${baseUrl}${info.walk}` : null,
    };
  } catch {
    return null;
  }
}
