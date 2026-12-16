import type { Identity, Publisher, ShareRecord, Store, TripRecord, Usage } from './store';

// The sync and share API's rules (ADR-015): whole-trip revisions with `baseRev` and 409 on
// conflict, per-user quotas, and share snapshots with private fields stripped. Pure apart from
// the injected store, publisher and identity, so it is unit-tested without AWS.

export interface Limits {
  readonly maxTrips: number;
  /** Total trip JSON bytes per user. */
  readonly maxBytes: number;
  /** One trip's JSON bytes; well under DynamoDB's 400 KB item limit even before gzip. */
  readonly maxTripBytes: number;
  readonly sharesPerDay: number;
}

/** ADR-015 "Per-user quotas". */
export const LIMITS: Limits = {
  maxTrips: 200,
  maxBytes: 20_000_000,
  maxTripBytes: 350_000,
  sharesPerDay: 50,
};

export interface Deps {
  readonly store: Store;
  readonly publisher: Publisher;
  readonly identity: Identity;
  readonly limits: Limits;
  readonly now: () => Date;
  /** A new 128-bit random share id, base64url. */
  readonly randomId: () => string;
}

/** The signed-in caller, from the verified access token; never from the request body. */
export interface Caller {
  readonly sub: string;
  readonly username: string;
}

export interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

/** A trip as the API returns it. */
export interface WireTrip {
  readonly id: string;
  readonly rev: number;
  readonly seq: number;
  readonly deleted: boolean;
  readonly updatedAt: string;
  readonly trip: unknown;
}

export interface ShareOptions {
  readonly includeNotes: boolean;
  readonly includeVisits: boolean;
}

export interface Snapshot {
  readonly format: 'wonderlust-share';
  readonly version: 1;
  readonly shareId: string;
  readonly sharedAt: string;
  readonly trip: Record<string, unknown>;
}

export type Service = ReturnType<typeof createService>;

const TRIP_ID = /^[A-Za-z0-9-]{1,64}$/;
const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
/** Commits that lose a race on the usage item are retried this many times. */
const ATTEMPTS = 4;

const BUSY: Reply = { status: 503, body: { error: 'busy' } };

export function createService(deps: Deps) {
  const { store, publisher, identity, limits } = deps;

  async function listTrips(caller: Caller, sinceParam: string | undefined): Promise<Reply> {
    const since = sinceParam === undefined ? 0 : Number(sinceParam);
    if (!Number.isSafeInteger(since) || since < 0) return badRequest('since');
    const trips = await store.listTrips(caller.sub, since);
    trips.sort((a, b) => a.seq - b.seq);
    // The cursor is the newest change returned, so a change committed during the read is
    // picked up next time rather than skipped.
    const cursor = trips.reduce((max, t) => Math.max(max, t.seq), since);
    return { status: 200, body: { trips: trips.map(wire), cursor } };
  }

  async function putTrip(caller: Caller, id: string, input: unknown): Promise<Reply> {
    if (!TRIP_ID.test(id)) return badRequest('id');
    if (!isRecord(input)) return badRequest('body');
    const { baseRev, trip } = input;
    if (typeof baseRev !== 'number' || !Number.isSafeInteger(baseRev) || baseRev < 0) {
      return badRequest('baseRev');
    }
    if (!isRecord(trip) || trip.id !== id) return badRequest('trip');
    const body = JSON.stringify(trip);
    const bytes = Buffer.byteLength(body);
    if (bytes > limits.maxTripBytes) return { status: 413, body: { error: 'tripTooLarge' } };

    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const [usage, current] = await Promise.all([
        store.getUsage(caller.sub),
        store.getTrip(caller.sub, id),
      ]);
      if ((current?.rev ?? 0) !== baseRev) {
        return { status: 409, body: { trip: current ? wire(current) : null } };
      }
      const live = current !== null && !current.deleted;
      const trips = usage.trips + (live ? 0 : 1);
      const total = usage.bytes - (live ? current.bytes : 0) + bytes;
      if (!live && trips > limits.maxTrips) return { status: 403, body: { error: 'tripQuota' } };
      // A trip that shrinks is always let through, so a user over quota can still edit down.
      if (total > limits.maxBytes && bytes > (live ? current.bytes : 0)) {
        return { status: 403, body: { error: 'storageQuota' } };
      }
      const seq = usage.seq + 1;
      const record: TripRecord = {
        id,
        rev: baseRev + 1,
        seq,
        deleted: false,
        updatedAt: deps.now().toISOString(),
        bytes,
        body,
      };
      const next: Usage = { ...usage, version: usage.version + 1, seq, trips, bytes: total };
      const result = await store.commitTrip(caller.sub, record, next, {
        usageVersion: usage.version,
        tripRev: current?.rev ?? null,
      });
      // On 'tripChanged' the next pass answers 409 with the copy that won.
      if (result === 'ok') return { status: 200, body: { rev: record.rev, seq } };
    }
    return BUSY;
  }

  /** Tombstone a trip so other devices learn of the deletion. Deleting twice is fine. */
  async function deleteTrip(caller: Caller, id: string): Promise<Reply> {
    if (!TRIP_ID.test(id)) return badRequest('id');
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const [usage, current] = await Promise.all([
        store.getUsage(caller.sub),
        store.getTrip(caller.sub, id),
      ]);
      if (!current || current.deleted) {
        return { status: 200, body: { rev: current?.rev ?? 0, seq: current?.seq ?? 0 } };
      }
      const seq = usage.seq + 1;
      const record: TripRecord = {
        id,
        rev: current.rev + 1,
        seq,
        deleted: true,
        updatedAt: deps.now().toISOString(),
        bytes: 0,
        body: null,
      };
      const next: Usage = {
        ...usage,
        version: usage.version + 1,
        seq,
        trips: usage.trips - 1,
        bytes: usage.bytes - current.bytes,
      };
      const result = await store.commitTrip(caller.sub, record, next, {
        usageVersion: usage.version,
        tripRev: current.rev,
      });
      if (result === 'ok') return { status: 200, body: { rev: record.rev, seq } };
    }
    return BUSY;
  }

  async function shareTrip(caller: Caller, id: string, input: unknown): Promise<Reply> {
    if (!TRIP_ID.test(id)) return badRequest('id');
    const options: ShareOptions = {
      includeNotes: isRecord(input) && input.includeNotes === true,
      includeVisits: isRecord(input) && input.includeVisits === true,
    };
    const current = await store.getTrip(caller.sub, id);
    if (!current?.body) return { status: 404, body: { error: 'notFound' } };

    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const usage = await store.getUsage(caller.sub);
      const now = deps.now();
      const day = now.toISOString().slice(0, 10);
      const today = usage.shareDay === day ? usage.sharesToday : 0;
      if (today >= limits.sharesPerDay) return { status: 429, body: { error: 'shareQuota' } };
      const share: ShareRecord = {
        shareId: deps.randomId(),
        owner: caller.sub,
        tripId: id,
        createdAt: now.toISOString(),
      };
      const next: Usage = {
        ...usage,
        version: usage.version + 1,
        shareDay: day,
        sharesToday: today + 1,
      };
      if ((await store.commitShare(share, next, usage.version)) !== 'ok') continue;
      const snapshot = makeSnapshot(
        JSON.parse(current.body) as Record<string, unknown>,
        options,
        share.shareId,
        now,
      );
      try {
        await publisher.put(share.shareId, JSON.stringify(snapshot));
      } catch (error) {
        await store.deleteShare(share);
        throw error;
      }
      return { status: 201, body: { shareId: share.shareId, path: `/s/${share.shareId}` } };
    }
    return BUSY;
  }

  async function listShares(caller: Caller): Promise<Reply> {
    const shares = await store.listShares(caller.sub);
    shares.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      status: 200,
      body: {
        shares: shares.map(({ shareId, tripId, createdAt }) => ({ shareId, tripId, createdAt })),
      },
    };
  }

  async function revokeShare(caller: Caller, shareId: string): Promise<Reply> {
    const share = SHARE_ID.test(shareId) ? await store.getShare(shareId) : null;
    // Someone else's share answers exactly like a missing one, so ids can't be probed.
    if (!share || share.owner !== caller.sub) return { status: 404, body: { error: 'notFound' } };
    await publisher.remove(shareId);
    await store.deleteShare(share);
    return { status: 204 };
  }

  /** Delete the account and everything it owns (ADR-015, "Security and privacy"). */
  async function deleteAccount(caller: Caller): Promise<Reply> {
    const shares = await store.listShares(caller.sub);
    for (const share of shares) await publisher.remove(share.shareId);
    await store.deleteUser(caller.sub, shares);
    await identity.deleteUser(caller.username);
    return { status: 204 };
  }

  return { listTrips, putTrip, deleteTrip, shareTrip, listShares, revokeShare, deleteAccount };
}

/**
 * A share's public copy of a trip. Notes and visits are location history, so off by default;
 * lodgings are always left out.
 */
export function makeSnapshot(
  trip: Record<string, unknown>,
  options: ShareOptions,
  shareId: string,
  now: Date,
): Snapshot {
  return {
    format: 'wonderlust-share',
    version: 1,
    shareId,
    sharedAt: now.toISOString(),
    trip: {
      ...trip,
      notes: options.includeNotes ? (trip.notes ?? {}) : {},
      visited: options.includeVisits ? (trip.visited ?? {}) : {},
      // Where the traveler sleeps is never shared: it's a home address for the trip.
      ...(Array.isArray(trip.legs) && {
        legs: trip.legs.map((leg: unknown) => (isRecord(leg) ? { ...leg, lodging: null } : leg)),
      }),
      // A multi-city trip's transfer notes hold booking numbers (ADR-017).
      ...(Array.isArray(trip.transfers) &&
        !options.includeNotes && {
          transfers: trip.transfers.map((t: unknown) => (isRecord(t) ? { ...t, note: '' } : t)),
        }),
    },
  };
}

function wire(record: TripRecord): WireTrip {
  return {
    id: record.id,
    rev: record.rev,
    seq: record.seq,
    deleted: record.deleted,
    updatedAt: record.updatedAt,
    trip: record.body === null ? null : (JSON.parse(record.body) as unknown),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function badRequest(field: string): Reply {
  return { status: 400, body: { error: 'badRequest', field } };
}
