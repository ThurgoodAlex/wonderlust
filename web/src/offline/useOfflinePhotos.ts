import { useEffect } from 'react';

/** At most this many photos are fetched ahead per trip; the cache keeps 300 (vite.config.ts). */
const MAX_PHOTOS = 120;

/**
 * Fetches the photos of the trip's planned stops once, so the service worker keeps them for
 * when there's no signal. Best effort: a photo that fails just isn't shown offline.
 */
export function useOfflinePhotos(urls: readonly string[]): void {
  const key = urls.slice(0, MAX_PHOTOS).join('\n');
  useEffect(() => {
    if (!key || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const controller = new AbortController();
    void (async () => {
      for (const url of key.split('\n')) {
        if (controller.signal.aborted) return;
        // Same request as the <img crossOrigin="anonymous">, so it hits the same cache entry.
        await fetch(url, { mode: 'cors', signal: controller.signal }).catch(() => undefined);
      }
    })();
    return () => controller.abort();
  }, [key]);
}
