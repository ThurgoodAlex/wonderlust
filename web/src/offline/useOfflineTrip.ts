import { useEffect, useState } from 'react';
import { cityFiles } from '../solver/files';
import type { PackSource } from '../solver/protocol';
import { cachedBytes, saveCityOffline, type OfflineState } from './offline';

/**
 * Saves every city of the open trip for offline use as soon as the trip is open, one after
 * another, and reports progress and the space they take (ADR-017: a route is used on the road,
 * so every city has to work with no signal, not just the one on screen). Null when there's
 * nothing to save: only the demo city, or a dev build, which has no service worker to serve
 * the saved files.
 */
export function useOfflineTrip(sources: readonly PackSource[]): OfflineState | null {
  const key = sources.join(',');
  const [state, setState] = useState<{ key: string; state: OfflineState } | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const files = key
      .split(',')
      .flatMap((source) => cityFiles(source as PackSource, import.meta.env.BASE_URL) ?? []);
    if (files.length === 0) return;
    let live = true;
    const set = (next: OfflineState) => {
      if (live) setState({ key, state: next });
    };
    void (async () => {
      let map = true;
      for (const [done, city] of files.entries()) {
        set({ kind: 'saving', done, total: files.length });
        map = (await saveCityOffline(city)) && map;
      }
      const urls = files.flatMap((f) => (map ? [f.pack, f.tiles] : [f.pack]));
      const bytes = await cachedBytes(urls).catch(() => null);
      set({ kind: 'saved', map, cities: files.length, bytes });
    })().catch(() => set({ kind: 'failed' }));
    return () => {
      live = false;
    };
  }, [key]);
  return state && state.key === key ? state.state : null;
}
