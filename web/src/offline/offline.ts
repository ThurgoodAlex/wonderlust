/**
 * The cache that keeps each city's pack and map tiles on the device. The service worker
 * (vite.config.ts) answers pack and tile requests from it, so a trip plans and draws its map with
 * no signal (PRD US-021). Keep the name in step with vite.config.ts.
 */
export const OFFLINE_CACHE = 'wonderlust-city-files';

/** How much of a city works offline: `map` false means its street map needs a signal. */
export type OfflineState =
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved'; readonly map: boolean }
  | { readonly kind: 'failed' };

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
  readonly tiles: string;
}): Promise<boolean> {
  // Ask the browser not to clear the cache under storage pressure in the middle of a trip.
  void navigator.storage?.persist?.().catch(() => false);
  const cache = await caches.open(OFFLINE_CACHE);
  if (!(await cache.match(files.pack))) await cache.add(files.pack);
  // Checked even when cached: a dev server's index.html can end up cached under the tile URL.
  if (!(await hasTiles(files.tiles))) {
    await cache.delete(files.tiles);
    return false;
  }
  if (!(await cache.match(files.tiles))) await cache.add(files.tiles);
  return true;
}
