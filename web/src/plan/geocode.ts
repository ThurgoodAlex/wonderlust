import type { LatLng } from '@wonderlust/engine';
import { inCity } from './lodging';

/**
 * Street address search for lodging (ADR-018). Packs have no hotels or addresses, so this asks
 * Photon, komoot's free, keyless geocoder over OpenStreetMap. It runs only when the traveler
 * presses search, never per keystroke, to stay within Photon's fair-use policy.
 */
export const PHOTON_API = 'https://photon.komoot.io/api/';

/** An address or named building that matched the search. */
export interface AddressHit {
  /** The building's name, e.g. a hotel's, or null for a plain address. */
  readonly name: string | null;
  /** The first line to show, e.g. `Vinohradská 1511/50` or `Hotel Josef`. */
  readonly title: string;
  /** The rest of the address, e.g. `Vinohrady · 120 00 Prague`. */
  readonly detail: string;
  readonly lat: number;
  readonly lng: number;
}

/** About 40 km in latitude: the box results must fall in, around the city centre. */
const BOX_DEGREES = 0.36;

/** The Photon request for `query` in the city centred on `center` (`[lng, lat]`). */
export function photonUrl(query: string, center: readonly [number, number], limit = 6): string {
  const [lng, lat] = center;
  // Longitude degrees shrink toward the poles; widen the box so it stays about 40 km across.
  const lngSpan = BOX_DEGREES / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const bbox = [lng - lngSpan, lat - BOX_DEGREES, lng + lngSpan, lat + BOX_DEGREES]
    .map((n) => n.toFixed(4))
    .join(',');
  const params = new URLSearchParams({
    q: query.trim(),
    lat: lat.toFixed(4),
    lon: lng.toFixed(4),
    bbox,
    limit: String(limit),
  });
  return `${PHOTON_API}?${params.toString()}`;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/**
 * The hits in a Photon response (GeoJSON), closest first is Photon's order and kept. Anything
 * malformed or outside the city is dropped, so the rest of the app can trust what it gets.
 */
export function parsePhoton(json: unknown, center: readonly [number, number]): AddressHit[] {
  if (typeof json !== 'object' || json === null) return [];
  const features = (json as { features?: unknown }).features;
  if (!Array.isArray(features)) return [];
  const hits: AddressHit[] = [];
  const seen = new Set<string>();
  for (const feature of features as unknown[]) {
    if (typeof feature !== 'object' || feature === null) continue;
    const { geometry, properties } = feature as { geometry?: unknown; properties?: unknown };
    const coordinates = (geometry as { coordinates?: unknown } | undefined)?.coordinates;
    if (!Array.isArray(coordinates)) continue;
    const [lng, lat] = coordinates as unknown[];
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const point: LatLng = { lat, lng };
    if (!inCity(point, center)) continue;

    const p = (typeof properties === 'object' && properties !== null ? properties : {}) as Record<
      string,
      unknown
    >;
    const street = text(p.street);
    const number = text(p.housenumber);
    const streetLine = street ? [street, number].filter(Boolean).join(' ') : null;
    const name = text(p.name);
    const title = name ?? streetLine;
    if (!title) continue;
    const place = [text(p.postcode), text(p.city)].filter(Boolean).join(' ');
    const detail = [name ? streetLine : null, text(p.district), place || null]
      .filter((part): part is string => part !== null && part !== title)
      .join(' · ');

    const key = `${title}|${detail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ name, title, detail, lat, lng });
  }
  return hits;
}

/** Why an address search gave nothing to pick from. */
export type AddressSearchError = 'offline' | 'failed';

/**
 * Looks up `query` near the city centre. Rejects with an `AddressSearchError` message when there
 * is no connection or Photon can't be reached, so the panel can point to the offline ways.
 */
export async function searchAddress(
  query: string,
  center: readonly [number, number],
  options: {
    readonly fetch?: typeof fetch;
    readonly signal?: AbortSignal;
    readonly online?: boolean;
  } = {},
): Promise<AddressHit[]> {
  const online = options.online ?? (typeof navigator === 'undefined' || navigator.onLine);
  if (!online) throw new Error('offline' satisfies AddressSearchError);
  const get = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await get(photonUrl(query, center), {
      headers: { Accept: 'application/json' },
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('failed' satisfies AddressSearchError, { cause: error });
  }
  if (!response.ok) throw new Error('failed' satisfies AddressSearchError);
  return parsePhoton(await response.json().catch(() => null), center);
}
