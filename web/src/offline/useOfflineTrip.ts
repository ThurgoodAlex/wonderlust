import { useEffect, useState } from 'react';
import { resolveCityFiles } from '../solver/cityInfo';
import { isOnDemand, type PackSource } from '../solver/protocol';
import { cachedBytes, saveCityOffline, type OfflineState } from './offline';

/**
 * Saves every city of the open trip for offline use as soon as the trip is open, one after
 * another, and reports progress and the space they take (ADR-017: a route is used on the road,
 * so every city has to work with no signal, not just the one on screen). Null when there's
 * nothing to save: only the demo city, or a dev build, which has no service worker to serve
 * the saved files.
 */
/** How often a city that has only a quick pack is checked for its full pack (ADR-019). */
export const UPGRADE_CHECK_MS = 60_000;
const UPGRADE_CHECKS = 20;

export function useOfflineTrip(sources: readonly PackSource[]): OfflineState | null {
  const key = sources.join(',');
  const [state, setState] = useState<{ key: string; state: OfflineState } | null>(null);
  // Bumped to save again when a quick pack has been upgraded to a full one with an offline map.
  const [round, setRound] = useState(0);
  useEffect(() => {
    // No trip open means no cities: splitting the empty key would ask for a city called ''.
    if (!key || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const set = (next: OfflineState) => {
      if (live) setState({ key, state: next });
    };
    void (async () => {
      const resolved = await Promise.all(
        key.split(',').map(async (source) => ({
          source,
          files: await resolveCityFiles(source as PackSource, import.meta.env.BASE_URL),
        })),
      );
      const files = resolved.flatMap((r) => r.files ?? []);
      if (files.length === 0) return;
      let map = true;
      for (const [done, city] of files.entries()) {
        set({ kind: 'saving', done, total: files.length });
        map = (await saveCityOffline(city)) && map;
      }
      const urls = files.flatMap((f) => (map && f.tiles ? [f.pack, f.tiles] : [f.pack]));
      const bytes = await cachedBytes(urls).catch(() => null);
      set({ kind: 'saved', map, cities: files.length, bytes });
      // A city built on demand has its quick pack first and its offline map a few minutes later.
      const waiting = resolved.some((r) => isOnDemand(r.source) && r.files && !r.files.tiles);
      if (waiting && live && round < UPGRADE_CHECKS) {
        timer = setTimeout(() => setRound((n) => n + 1), UPGRADE_CHECK_MS);
      }
    })().catch(() => set({ kind: 'failed' }));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, round]);
  return state && state.key === key ? state.state : null;
}
