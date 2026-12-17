import type { CityState } from '../plan/cityBuild';
import type { Trip } from '../plan/trip';
import type { PutResult, RemoteTrip, SyncApi } from './engine';

/** A failed API call. `code` is the API's error name, e.g. `tripQuota` or `shareQuota`. */
export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`API ${status} ${code}`);
  }
}

export interface ShareLink {
  readonly shareId: string;
  readonly tripId: string;
  readonly createdAt: string;
}

export interface ShareOptions {
  readonly includeNotes: boolean;
  readonly includeVisits: boolean;
}

/** The sync and share API (infra/README.md). Every call carries a fresh access token. */
export class Api implements SyncApi {
  constructor(
    private readonly base: string,
    private readonly token: () => Promise<string>,
    private readonly fetcher: typeof fetch = fetch.bind(globalThis),
  ) {}

  async listTrips(since: number): Promise<{ trips: RemoteTrip[]; cursor: number }> {
    return (await this.call('GET', `/trips?since=${since}`)) as {
      trips: RemoteTrip[];
      cursor: number;
    };
  }

  async putTrip(id: string, baseRev: number, trip: Trip): Promise<PutResult> {
    try {
      const { rev } = (await this.call('PUT', `/trips/${id}`, { baseRev, trip })) as {
        rev: number;
      };
      return { kind: 'ok', rev };
    } catch (error) {
      if (error instanceof ConflictError) return { kind: 'conflict', remote: error.remote };
      throw error;
    }
  }

  async deleteTrip(id: string): Promise<void> {
    await this.call('DELETE', `/trips/${id}`);
  }

  async share(tripId: string, options: ShareOptions): Promise<string> {
    const { shareId } = (await this.call('POST', `/trips/${tripId}/share`, options)) as {
      shareId: string;
    };
    return shareId;
  }

  async listShares(): Promise<ShareLink[]> {
    return ((await this.call('GET', '/shares')) as { shares: ShareLink[] }).shares;
  }

  async revokeShare(shareId: string): Promise<void> {
    await this.call('DELETE', `/shares/${shareId}`);
  }

  /** Ask for a city nobody has built yet to be built (ADR-019), or learn its state. */
  async requestCity(id: string): Promise<CityState> {
    return (await this.call('POST', '/cities', { id })) as unknown as CityState;
  }

  async cityStatus(id: string): Promise<CityState> {
    return (await this.call('GET', `/cities/${id}`)) as unknown as CityState;
  }

  async deleteAccount(): Promise<void> {
    await this.call('DELETE', '/me');
  }

  private async call(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await this.fetcher(`${this.base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await this.token()}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (response.status === 409) throw new ConflictError((json.trip as RemoteTrip | null) ?? null);
    if (!response.ok) {
      throw new ApiError(response.status, typeof json.error === 'string' ? json.error : 'error');
    }
    return json;
  }
}

class ConflictError extends Error {
  constructor(readonly remote: RemoteTrip | null) {
    super('Conflict');
  }
}
