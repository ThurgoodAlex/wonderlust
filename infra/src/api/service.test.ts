import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryIdentity, MemoryPublisher, MemoryStore } from './memoryStore';
import { createService, makeSnapshot, type Limits, type Service, type WireTrip } from './service';

const ALEX = { sub: 'sub-alex', username: 'alex' };
const SAM = { sub: 'sub-sam', username: 'Google_123' };
const LIMITS: Limits = { maxTrips: 3, maxBytes: 2_000, maxTripBytes: 1_000, sharesPerDay: 2 };

function trip(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: 'Prague, 3 days',
    notes: { 'node/1': 'Ask for the window seat' },
    visited: { 'node/1': { name: 'Café', date: '2027-09-01', time: 600 } },
    plan: { days: [] },
    ...extra,
  };
}

let store: MemoryStore;
let publisher: MemoryPublisher;
let identity: MemoryIdentity;
let service: Service;
let clock: Date;
let ids: number;

beforeEach(() => {
  store = new MemoryStore();
  publisher = new MemoryPublisher();
  identity = new MemoryIdentity();
  clock = new Date('2026-12-15T10:00:00Z');
  ids = 0;
  service = createService({
    store,
    publisher,
    identity,
    limits: LIMITS,
    now: () => clock,
    randomId: () => `share${String(++ids).padStart(17, '0')}`,
  });
});

describe('putTrip', () => {
  it('creates a trip at rev 1 and lists it', async () => {
    const put = await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    expect(put).toEqual({ status: 200, body: { rev: 1, seq: 1 } });

    const list = await service.listTrips(ALEX, '0');
    expect(list.status).toBe(200);
    const body = list.body as { trips: WireTrip[]; cursor: number };
    expect(body.cursor).toBe(1);
    expect(body.trips).toEqual([
      {
        id: 't1',
        rev: 1,
        seq: 1,
        deleted: false,
        updatedAt: '2026-12-15T10:00:00.000Z',
        trip: trip('t1'),
      },
    ]);
  });

  it('accepts an edit from the current rev and bumps it', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    const put = await service.putTrip(ALEX, 't1', { baseRev: 1, trip: trip('t1', { title: 'B' }) });
    expect(put).toEqual({ status: 200, body: { rev: 2, seq: 2 } });
  });

  it('returns 409 with the server copy when the trip changed elsewhere', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    await service.putTrip(ALEX, 't1', { baseRev: 1, trip: trip('t1', { title: 'Laptop' }) });
    const stale = await service.putTrip(ALEX, 't1', {
      baseRev: 1,
      trip: trip('t1', { title: 'Phone' }),
    });
    expect(stale.status).toBe(409);
    expect((stale.body as { trip: WireTrip }).trip).toMatchObject({
      rev: 2,
      trip: { title: 'Laptop' },
    });
  });

  it('returns 409 when creating a trip that already exists', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    const again = await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    expect(again.status).toBe(409);
  });

  it('keeps users apart: the same trip id under another user is a different trip', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    const sam = await service.putTrip(SAM, 't1', { baseRev: 0, trip: trip('t1') });
    expect(sam.status).toBe(200);
    const listed = (await service.listTrips(SAM, '0')).body as { trips: WireTrip[] };
    expect(listed.trips).toHaveLength(1);
  });

  it('rejects bad input', async () => {
    expect((await service.putTrip(ALEX, 't1', null)).status).toBe(400);
    expect((await service.putTrip(ALEX, 't1', { baseRev: -1, trip: trip('t1') })).status).toBe(400);
    expect((await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t2') })).status).toBe(400);
    expect((await service.putTrip(ALEX, 'bad id!', { baseRev: 0, trip: {} })).status).toBe(400);
    expect((await service.putTrip(ALEX, 't1', { baseRev: 0, trip: [] })).status).toBe(400);
  });

  it('rejects a trip over the size limit with 413', async () => {
    const big = trip('t1', { title: 'x'.repeat(LIMITS.maxTripBytes) });
    expect((await service.putTrip(ALEX, 't1', { baseRev: 0, trip: big })).status).toBe(413);
  });

  it('enforces the trip count quota, and frees a slot on delete', async () => {
    for (const id of ['a', 'b', 'c']) {
      expect((await service.putTrip(ALEX, id, { baseRev: 0, trip: trip(id) })).status).toBe(200);
    }
    const fourth = await service.putTrip(ALEX, 'd', { baseRev: 0, trip: trip('d') });
    expect(fourth).toEqual({ status: 403, body: { error: 'tripQuota' } });

    await service.deleteTrip(ALEX, 'a');
    expect((await service.putTrip(ALEX, 'd', { baseRev: 0, trip: trip('d') })).status).toBe(200);
  });

  it('enforces the storage quota but still lets a trip shrink', async () => {
    const fat = (id: string) => trip(id, { title: 'x'.repeat(700) });
    expect((await service.putTrip(ALEX, 'a', { baseRev: 0, trip: fat('a') })).status).toBe(200);
    expect((await service.putTrip(ALEX, 'b', { baseRev: 0, trip: fat('b') })).status).toBe(200);
    const over = await service.putTrip(ALEX, 'c', { baseRev: 0, trip: fat('c') });
    expect(over).toEqual({ status: 403, body: { error: 'storageQuota' } });
    expect((await service.putTrip(ALEX, 'a', { baseRev: 1, trip: trip('a') })).status).toBe(200);
    expect((await store.getUsage(ALEX.sub)).trips).toBe(2);
  });

  it('retries when another request changed usage in between', async () => {
    let raced = false;
    const commit = store.commitTrip.bind(store);
    store.commitTrip = async (...args) => {
      if (!raced) {
        raced = true;
        return 'usageChanged';
      }
      return commit(...args);
    };
    expect((await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') })).status).toBe(200);
  });
});

describe('deleteTrip and listTrips', () => {
  it('tombstones a trip so other devices see the deletion', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    const removed = await service.deleteTrip(ALEX, 't1');
    expect(removed).toEqual({ status: 200, body: { rev: 2, seq: 2 } });

    const body = (await service.listTrips(ALEX, '1')).body as { trips: WireTrip[] };
    expect(body.trips).toEqual([
      expect.objectContaining({ id: 't1', rev: 2, deleted: true, trip: null }),
    ]);
    expect(await store.getUsage(ALEX.sub)).toMatchObject({ trips: 0, bytes: 0 });
  });

  it('is idempotent for a missing or already deleted trip', async () => {
    expect((await service.deleteTrip(ALEX, 'nope')).status).toBe(200);
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    await service.deleteTrip(ALEX, 't1');
    expect(await service.deleteTrip(ALEX, 't1')).toEqual({ status: 200, body: { rev: 2, seq: 2 } });
  });

  it('lets an edit from the tombstone rev bring a deleted trip back', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    await service.deleteTrip(ALEX, 't1');
    const back = await service.putTrip(ALEX, 't1', { baseRev: 2, trip: trip('t1') });
    expect(back).toEqual({ status: 200, body: { rev: 3, seq: 3 } });
    expect((await store.getUsage(ALEX.sub)).trips).toBe(1);
  });

  it('lists only what changed since a cursor', async () => {
    await service.putTrip(ALEX, 'a', { baseRev: 0, trip: trip('a') });
    await service.putTrip(ALEX, 'b', { baseRev: 0, trip: trip('b') });
    await service.putTrip(ALEX, 'a', { baseRev: 1, trip: trip('a') });
    const body = (await service.listTrips(ALEX, '2')).body as { trips: WireTrip[]; cursor: number };
    expect(body.trips.map((t) => t.id)).toEqual(['a']);
    expect(body.cursor).toBe(3);

    const none = (await service.listTrips(ALEX, '3')).body as { cursor: number };
    expect(none.cursor).toBe(3);
  });

  it('rejects a bad cursor', async () => {
    expect((await service.listTrips(ALEX, 'x')).status).toBe(400);
    expect((await service.listTrips(ALEX, undefined)).status).toBe(200);
  });
});

describe('shares', () => {
  it('publishes a snapshot without notes or visits by default', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    const shared = await service.shareTrip(ALEX, 't1', {});
    expect(shared).toEqual({
      status: 201,
      body: { shareId: 'share00000000000000001', path: '/s/share00000000000000001' },
    });
    const snapshot = JSON.parse(publisher.objects.get('share00000000000000001') ?? 'null');
    expect(snapshot).toMatchObject({ format: 'wonderlust-share', version: 1 });
    expect(snapshot.trip.notes).toEqual({});
    expect(snapshot.trip.visited).toEqual({});
    expect(snapshot.trip.title).toBe('Prague, 3 days');
  });

  it('drops transfer notes (booking numbers) with the other notes (ADR-017)', () => {
    const transfers = [{ mode: 'train', note: 'RJ 73, seat 45' }];
    const withTransfers = { ...trip('t1'), transfers };
    const hidden = makeSnapshot(
      withTransfers,
      { includeNotes: false, includeVisits: false },
      'id',
      clock,
    );
    expect(hidden.trip['transfers']).toEqual([{ mode: 'train', note: '' }]);
    const shown = makeSnapshot(
      withTransfers,
      { includeNotes: true, includeVisits: false },
      'id',
      clock,
    );
    expect(shown.trip['transfers']).toEqual(transfers);
  });

  it('never shares where the traveler is staying', () => {
    const legs = [{ source: 'prague', lodging: { name: 'Flat', lat: 50.08, lng: 14.42 } }];
    const snapshot = makeSnapshot(
      { ...trip('t1'), legs },
      { includeNotes: true, includeVisits: true },
      'id',
      clock,
    );
    expect(snapshot.trip['legs']).toEqual([{ source: 'prague', lodging: null }]);
  });

  it('keeps notes and visits when the owner chooses to', () => {
    const snapshot = makeSnapshot(
      trip('t1'),
      { includeNotes: true, includeVisits: true },
      'id',
      clock,
    );
    expect(snapshot.trip).toEqual(trip('t1'));
  });

  it('can only share an existing trip of your own', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    expect((await service.shareTrip(SAM, 't1', {})).status).toBe(404);
    await service.deleteTrip(ALEX, 't1');
    expect((await service.shareTrip(ALEX, 't1', {})).status).toBe(404);
  });

  it('limits shares per day, and the limit resets the next day', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    expect((await service.shareTrip(ALEX, 't1', {})).status).toBe(201);
    expect((await service.shareTrip(ALEX, 't1', {})).status).toBe(201);
    expect(await service.shareTrip(ALEX, 't1', {})).toEqual({
      status: 429,
      body: { error: 'shareQuota' },
    });
    clock = new Date('2026-12-16T00:01:00Z');
    expect((await service.shareTrip(ALEX, 't1', {})).status).toBe(201);
  });

  it('undoes the share record when publishing fails', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    publisher.put = () => Promise.reject(new Error('S3 down'));
    await expect(service.shareTrip(ALEX, 't1', {})).rejects.toThrow('S3 down');
    expect(store.shares.size).toBe(0);
  });

  it('lists and revokes your own shares only', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    await service.shareTrip(ALEX, 't1', {});
    const listed = await service.listShares(ALEX);
    expect(listed.body).toEqual({
      shares: [
        { shareId: 'share00000000000000001', tripId: 't1', createdAt: '2026-12-15T10:00:00.000Z' },
      ],
    });
    expect((await service.revokeShare(SAM, 'share00000000000000001')).status).toBe(404);
    expect((await service.revokeShare(ALEX, 'share00000000000000001')).status).toBe(204);
    expect(publisher.objects.size).toBe(0);
    expect(store.shares.size).toBe(0);
    expect((await service.revokeShare(ALEX, 'bad')).status).toBe(404);
  });
});

describe('deleteAccount', () => {
  it('removes trips, usage, share snapshots and the sign-in account', async () => {
    await service.putTrip(ALEX, 't1', { baseRev: 0, trip: trip('t1') });
    await service.shareTrip(ALEX, 't1', {});
    await service.putTrip(SAM, 't9', { baseRev: 0, trip: trip('t9') });

    expect((await service.deleteAccount(ALEX)).status).toBe(204);
    expect(await store.getTrip(ALEX.sub, 't1')).toBeNull();
    expect(store.usage.has(ALEX.sub)).toBe(false);
    expect(store.shares.size).toBe(0);
    expect(publisher.objects.size).toBe(0);
    expect(identity.deleted).toEqual(['alex']);
    expect(await store.getTrip(SAM.sub, 't9')).not.toBeNull();
  });
});
