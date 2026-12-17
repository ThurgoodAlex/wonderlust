import { useMemo } from 'react';
import type { Api } from '../sync/api';
import { ensureCity, type CityCalls, type Progress } from './cityBuild';
import { searchCities, type FoundCity } from './citySearch';
import type { OnDemandSource } from '../solver/protocol';

/** What the city search needs to offer cities nobody has built yet. */
export interface CityBuilder {
  readonly search: (query: string, signal: AbortSignal) => Promise<FoundCity[]>;
  /** Resolves when the city's pack is published; rejects with a `CityUnavailable`. */
  readonly ensure: (
    source: OnDemandSource,
    signal: AbortSignal,
    onProgress: (progress: Progress) => void,
  ) => Promise<void>;
  /** Only signed-in travelers can ask for a new city; built ones need no account. */
  readonly signedIn: boolean;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    };
    const stop = () => {
      done();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      done();
      resolve();
    }, ms);
    signal.addEventListener('abort', stop);
  });
}

/** A city's pack is published once its `city.json` can be read. */
async function isReady(source: OnDemandSource, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}cities/${source}/city.json`, {
      cache: 'no-store',
      signal,
    });
    return response.ok && (response.headers.get('content-type')?.includes('json') ?? false);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return false;
  }
}

export function useCityBuilder(api: Api | null): CityBuilder {
  return useMemo(
    () => ({
      signedIn: api !== null,
      search: (query, signal) => searchCities(query, { signal }),
      ensure: (source, signal, onProgress) => {
        const calls: CityCalls = {
          isReady: (s) => isReady(s, signal),
          request: (s) => {
            if (!api) throw new Error('not signed in');
            return api.requestCity(s);
          },
          status: (s) => {
            if (!api) throw new Error('not signed in');
            return api.cityStatus(s);
          },
          wait,
        };
        return ensureCity(source, calls, { signedIn: api !== null, signal, onProgress });
      },
    }),
    [api],
  );
}
