/**
 * The cache that keeps each city's pack and map tiles on the device. The service worker
 * (vite.config.ts) answers pack and tile requests from it, so a trip plans and draws its map with
 * no signal (PRD US-021). Keep the name in step with vite.config.ts.
 */
export const OFFLINE_CACHE = 'wonderlust-city-files';

/**
 * How much of a trip works offline: `map` false means some city's street map needs a signal.
 * `bytes` is what the trip's cities take on the device, when the browser can tell.
 */
export type OfflineState =
  | { readonly kind: 'saving'; readonly done: number; readonly total: number }
  | {
      readonly kind: 'saved';
      readonly map: boolean;
      readonly cities: number;
      readonly bytes: number | null;
    }
  | { readonly kind: 'failed' };

/** The words for the trip's offline state, e.g. `All 4 cities work offline (78 MB)`. */
export function offlineLabel(state: OfflineState): string {
  if (state.kind === 'failed') return "Couldn't save for offline";
  if (state.kind === 'saving') {
    return state.total > 1
      ? `Saving city ${Math.min(state.done + 1, state.total)} of ${state.total} for offline…`
      : 'Saving for offline…';
  }
  const size = state.bytes === null ? '' : ` (${megabytes(state.bytes)})`;
  if (!state.map) return `Plans offline, map needs signal${size}`;
  return state.cities > 1
    ? `All ${state.cities} cities work offline${size}`
    : `Works offline${size}`;
}

/** `78 MB`, or `0.6 MB` under one. */
export function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  return `${mb < 1 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** What some saved files take in the offline cache; null when one isn't there. */
export async function cachedBytes(urls: readonly string[]): Promise<number | null> {
  const cache = await caches.open(OFFLINE_CACHE);
  let total = 0;
  for (const url of urls) {
    const response = await cache.match(url);
    if (!response) return null;
    total += (await response.blob()).size;
  }
  return total;
}

const PMTILES_MAGIC = 'PMTiles';

/**
 * Whether `url` serves a PMTiles file. A city's tile file may not be built yet, and the dev server
 * answers a missing file with index.html, so read the file's magic bytes.
 */
export async function hasTiles(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      headers: { Range: `bytes=0-${PMTILES_MAGIC.length - 1}` },
    });
    if (!response.ok) return false;
    const head = new Uint8Array(await response.arrayBuffer()).slice(0, PMTILES_MAGIC.length);
    return new TextDecoder().decode(head) === PMTILES_MAGIC;
  } catch {
    return false;
  }
}

/** Keep a city's files on the device. Resolves to whether its street map works offline. */
export async function saveCityOffline(files: {
  readonly pack: string;
  /** Null while a city built on demand has only its quick pack: no offline map yet. */
  readonly tiles: string | null;
}): Promise<boolean> {
  // Ask the browser not to clear the cache under storage pressure in the middle of a trip.
  void navigator.storage?.persist?.().catch(() => false);
  const cache = await caches.open(OFFLINE_CACHE);
  if (!(await cache.match(files.pack))) await cache.add(files.pack);
  if (!files.tiles) return false;
  // Checked even when cached: a dev server's index.html can end up cached under the tile URL.
  if (!(await hasTiles(files.tiles))) {
    await cache.delete(files.tiles);
    return false;
  }
  if (!(await cache.match(files.tiles))) await cache.add(files.tiles);
  return true;
}
