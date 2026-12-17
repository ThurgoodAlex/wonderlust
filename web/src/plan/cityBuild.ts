import type { OnDemandSource } from '../solver/protocol';

// Getting a city that nobody has built yet (ADR-019). Pure apart from the injected calls, so
// the waiting, the limits and the failures are unit-tested without a network.

/** What the build API says about a city. */
export interface CityState {
  readonly status: 'queued' | 'building' | 'ready' | 'failed';
  /** Words for the traveler when `status` is `failed`. */
  readonly reason?: string;
}

export interface CityCalls {
  /** The city's pack is published (`cities/{id}/city.json` exists). */
  isReady(source: OnDemandSource): Promise<boolean>;
  /** Ask for the city to be built; resolves with its state. Rejects with an `ApiError`-like. */
  request(source: OnDemandSource): Promise<CityState>;
  status(source: OnDemandSource): Promise<CityState>;
  wait(ms: number, signal: AbortSignal): Promise<void>;
}

/** Why a city can't be had right now, in words for the traveler. */
export class CityUnavailable extends Error {
  override name = 'CityUnavailable';
  constructor(
    message: string,
    /** `signIn`: only a signed-in traveler can ask for new cities. */
    readonly kind: 'signIn' | 'limit' | 'failed' | 'offline',
  ) {
    super(message);
  }
}

export const POLL_MS = 10_000;
/** Builds take about 3 minutes; give up waiting after 12. */
export const GIVE_UP_MS = 12 * 60_000;

export type Progress = 'asking' | 'queued' | 'building';

/**
 * Resolves when the city's pack is published. Reports progress as the build moves along.
 * `signedIn` is false when there is no account, which is fine for a city that is already built.
 */
export async function ensureCity(
  source: OnDemandSource,
  calls: CityCalls,
  options: {
    readonly signedIn: boolean;
    readonly signal: AbortSignal;
    readonly onProgress?: (progress: Progress) => void;
  },
): Promise<void> {
  const { signal, onProgress } = options;
  if (await calls.isReady(source)) return;
  if (!options.signedIn) {
    throw new CityUnavailable('Sign in to add a city that isn’t built yet.', 'signIn');
  }
  onProgress?.('asking');
  let state: CityState;
  try {
    state = await calls.request(source);
  } catch (error) {
    throw describe(error);
  }
  let waited = 0;
  for (;;) {
    if (state.status === 'ready') return;
    if (state.status === 'failed') {
      throw new CityUnavailable(
        state.reason || 'Something went wrong setting this city up.',
        'failed',
      );
    }
    onProgress?.(state.status);
    if (waited >= GIVE_UP_MS) {
      throw new CityUnavailable(
        'This is taking longer than usual. Try again in a few minutes.',
        'failed',
      );
    }
    await calls.wait(POLL_MS, signal);
    waited += POLL_MS;
    try {
      state = await calls.status(source);
    } catch (error) {
      throw describe(error);
    }
  }
}

function describe(error: unknown): Error {
  if (error instanceof CityUnavailable) return error;
  const code = (error as { code?: unknown } | null)?.code;
  const status = (error as { status?: unknown } | null)?.status;
  if (code === 'cityLimit') {
    return new CityUnavailable(
      'That’s the limit of new cities for now. Try again tomorrow, or pick one that’s ready.',
      'limit',
    );
  }
  if (status === 401) return new CityUnavailable('Sign in again to add this city.', 'signIn');
  if (status === 503 || status === 429) {
    return new CityUnavailable('City setup is paused right now. Try again later.', 'failed');
  }
  return new CityUnavailable(
    'Couldn’t reach city setup. Check your connection and try again.',
    'offline',
  );
}
