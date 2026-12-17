import { isOnDemand, type OnDemandSource } from '../solver/protocol';

/**
 * Find any city by name (ADR-020). Packs only cover the cities we built ahead of time, so this
 * asks OpenStreetMap's Nominatim for city boundaries; each result's OSM relation id is the id
 * of the city's pack (ADR-019). It runs only when the traveler presses search, never per
 * keystroke, to stay within Nominatim's usage policy.
 */
export const NOMINATIM_API = 'https://nominatim.openstreetmap.org/search';

/** A city found by name. */
export interface FoundCity {
  /** `r{relation id}`, the id its pack and build go by. */
  readonly source: OnDemandSource;
  readonly name: string;
  /** Where it is, e.g. `Lisbon · Portugal`. */
  readonly detail: string;
  /** ISO 3166-1 alpha-2, uppercase, or null. */
  readonly country: string | null;
}

export function nominatimUrl(query: string, limit = 8): string {
  const params = new URLSearchParams({
    q: query.trim(),
    format: 'jsonv2',
    featuretype: 'city',
    addressdetails: '1',
    'accept-language': 'en',
    limit: String(limit),
  });
  return `${NOMINATIM_API}?${params.toString()}`;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/**
 * The cities in a Nominatim response. Only boundary relations count: a lone point has no
 * boundary to build a pack from. Malformed entries and repeats are dropped.
 */
export function parseNominatim(json: unknown): FoundCity[] {
  if (!Array.isArray(json)) return [];
  const found: FoundCity[] = [];
  const seen = new Set<string>();
  for (const entry of json as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const id = typeof e.osm_id === 'number' ? e.osm_id : Number.NaN;
    const source = `r${id}`;
    if (e.osm_type !== 'relation' || !Number.isSafeInteger(id) || !isOnDemand(source)) continue;
    if (seen.has(source)) continue;
    const address = (
      typeof e.address === 'object' && e.address !== null ? e.address : {}
    ) as Record<string, unknown>;
    const name = text(e.name) ?? text(e.display_name)?.split(',')[0]?.trim() ?? null;
    if (!name) continue;
    seen.add(source);
    const code = text(address.country_code);
    found.push({
      source,
      name,
      detail: [text(address.state) ?? text(address.region), text(address.country)]
        .filter((part): part is string => part !== null && part !== name)
        .join(' · '),
      country: code && /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : null,
    });
  }
  return found;
}

/** Why a city search gave nothing to pick from. */
export type CitySearchError = 'offline' | 'failed';

export async function searchCities(
  query: string,
  options: {
    readonly fetch?: typeof fetch;
    readonly signal?: AbortSignal;
    readonly online?: boolean;
  } = {},
): Promise<FoundCity[]> {
  const online = options.online ?? (typeof navigator === 'undefined' || navigator.onLine);
  if (!online) throw new Error('offline' satisfies CitySearchError);
  const get = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await get(nominatimUrl(query), {
      headers: { Accept: 'application/json' },
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('failed' satisfies CitySearchError, { cause: error });
  }
  if (!response.ok) throw new Error('failed' satisfies CitySearchError);
  try {
    return parseNominatim(await response.json());
  } catch (error) {
    throw new Error('failed' satisfies CitySearchError, { cause: error });
  }
}
