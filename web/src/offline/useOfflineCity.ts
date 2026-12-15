import { useEffect, useState } from 'react';
import { cityFiles } from '../solver/files';
import type { PackSource } from '../solver/protocol';
import { saveCityOffline, type OfflineState } from './offline';

/**
 * Saves the open trip's city for offline use as soon as the trip is open, and reports progress.
 * Null when there's nothing to save: the demo city, or a dev build, which has no service worker
 * to serve the saved files.
 */
export function useOfflineCity(source: PackSource | null): OfflineState | null {
  const [state, setState] = useState<{ source: PackSource; state: OfflineState } | null>(null);
  useEffect(() => {
    if (!source || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const files = cityFiles(source, import.meta.env.BASE_URL);
    if (!files) return;
    let live = true;
    const set = (next: OfflineState) => {
      if (live) setState({ source, state: next });
    };
    set({ kind: 'saving' });
    saveCityOffline(files).then(
      (map) => set({ kind: 'saved', map }),
      () => set({ kind: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [source]);
  return state && state.source === source ? state.state : null;
}
