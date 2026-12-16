import { beforeEach, describe, expect, it } from 'vitest';
import { newTrip, tripDays, type Trip } from '../plan/trip';
import {
  syncOnce,
  type PutResult,
  type RemoteTrip,
  type SyncApi,
  type SyncStorage,
  type TripSync,
} from './engine';

/** The API's rules in miniature: whole-trip revisions, 409 on a stale baseRev, tombstones. */
class FakeServer {
  readonly rows = new Map<
    string,
    { rev: number; seq: number; deleted: boolean; trip: Trip | null }
  >();
  seq = 0;
  calls = 0;

  api(): SyncApi {
    return {
      listTrips: async (since) => {
        this.calls++;
        const trips = [...this.rows.entries()]
          .filter(([, row]) => row.seq > since)
          .map(([id, row]) => ({ id, rev: row.rev, deleted: row.deleted, trip: row.trip }));
        return { trips, cursor: this.seq };
      },
      putTrip: async (id, baseRev, trip): Promise<PutResult> => {
        this.calls++;
        const row = this.rows.get(id);
        if ((row?.rev ?? 0) !== baseRev) {
          return { kind: 'conflict', remote: row ? { id, ...row } : null };
        }
        const rev = baseRev + 1;
        this.rows.set(id, { rev, seq: ++this.seq, deleted: false, trip: structuredClone(trip) });
        return { kind: 'ok', rev };
      },
      deleteTrip: async (id) => {
        this.calls++;
        const row = this.rows.get(id);
        if (row && !row.deleted) {
          this.rows.set(id, { rev: row.rev + 1, seq: ++this.seq, deleted: true, trip: null });
        }
      },
    };
  }
}

/** One device's IndexedDB, as the app's storage module would mark it. */
class Device implements SyncStorage {
  readonly trips = new Map<string, Trip>();
  readonly syncs = new Map<string, TripSync>();
  cursor = 0;

  /** The app saving a trip: dirty only if it really changed. */
  save(trip: Trip) {
    const before = this.trips.get(trip.id);
    this.trips.set(trip.id, trip);
    if (before?.updatedAt === trip.updatedAt) return;
    const sync = this.syncs.get(trip.id);
    this.syncs.set(trip.id, {
      id: trip.id,
      rev: sync?.rev ?? 0,
      base: sync?.base ?? null,
      dirty: true,
      deleted: false,
    });
  }

  remove(id: string) {
    this.trips.delete(id);
    const sync = this.syncs.get(id);
    if (sync && sync.rev > 0)
      this.syncs.set(id, { ...sync, dirty: true, deleted: true, base: null });
    else this.syncs.delete(id);
  }

  async getTrip(id: string) {
    return this.trips.get(id) ?? null;
  }
  async getSync(id: string) {
    return this.syncs.get(id) ?? null;
  }
  async dirty() {
    return [...this.syncs.values()].filter((s) => s.dirty);
  }
  async write(id: string, trip: Trip | null, sync: TripSync | null) {
    if (trip) this.trips.set(id, trip);
    else this.trips.delete(id);
    if (sync) this.syncs.set(id, sync);
    else this.syncs.delete(id);
  }
  async pushed(id: string, rev: number, sent: Trip) {
    const now = this.trips.get(id);
    this.syncs.set(id, {
      id,
      rev,
      base: sent,
      deleted: false,
      dirty: now !== undefined && now.updatedAt !== sent.updatedAt,
    });
  }
  async getCursor() {
    return this.cursor;
  }
  async setCursor(cursor: number) {
    this.cursor = cursor;
  }
}

let clock = 0;
function stamp(): string {
  return new Date(Date.UTC(2027, 8, 1, 10, 0, clock++)).toISOString();
}

function trip(id: string, title: string): Trip {
  return { ...newTrip('demo', id, new Date('2027-09-01T10:00:00Z')), title, updatedAt: stamp() };
}

function edit(t: Trip, change: Partial<Trip>): Trip {
  return { ...t, ...change, updatedAt: stamp() };
}

let server: FakeServer;
let phone: Device;
let laptop: Device;
const sync = (device: Device) => syncOnce(server.api(), device);

beforeEach(() => {
  server = new FakeServer();
  phone = new Device();
  laptop = new Device();
});

describe('syncOnce', () => {
  it('carries a trip made offline on one device to another', async () => {
    laptop.save(trip('t1', 'Prague'));
    expect([...(await sync(laptop))]).toEqual([]);
    expect(laptop.syncs.get('t1')).toMatchObject({ rev: 1, dirty: false });

    const changed = await sync(phone);
    expect([...changed]).toEqual(['t1']);
    expect(phone.trips.get('t1')?.title).toBe('Prague');
    expect(phone.syncs.get('t1')).toMatchObject({ rev: 1, dirty: false });
  });

  it('does nothing more once both are in sync', async () => {
    laptop.save(trip('t1', 'Prague'));
    await sync(laptop);
    await sync(phone);
    // The laptop's own push comes back in its next pull; it must not count as a change.
    expect((await sync(laptop)).size).toBe(0);
    expect((await sync(phone)).size).toBe(0);
    expect(server.rows.get('t1')?.rev).toBe(1);
  });

  it('merges notes made on two offline devices without a conflict copy', async () => {
    const t = trip('t1', 'Prague');
    laptop.save(t);
    await sync(laptop);
    await sync(phone);

    laptop.save(edit(laptop.trips.get('t1') ?? t, { notes: { a: 'laptop' } }));
    phone.save(edit(phone.trips.get('t1') ?? t, { notes: { b: 'phone' } }));
    await sync(laptop);
    await sync(phone);
    await sync(laptop);

    for (const device of [laptop, phone]) {
      expect(device.trips.get('t1')?.notes).toEqual({ a: 'laptop', b: 'phone' });
      expect(device.trips.size).toBe(1);
    }
    expect(server.rows.get('t1')?.rev).toBe(3);
  });

  it('keeps both versions when both devices changed the plan', async () => {
    const t = trip('t1', 'Prague');
    laptop.save(t);
    await sync(laptop);
    await sync(phone);

    laptop.save(edit(t, { legs: legDays(2) }));
    phone.save(edit(t, { legs: legDays(5) }));
    await sync(laptop);
    await sync(phone);
    await sync(laptop);

    for (const device of [laptop, phone]) {
      const titles = [...device.trips.values()].map((x) => `${x.title}:${tripDays(x)}`).sort();
      expect(titles).toEqual(['Prague (copy):2', 'Prague:5']);
    }
  });

  it('sends a deletion and applies it on the other device', async () => {
    laptop.save(trip('t1', 'Prague'));
    await sync(laptop);
    await sync(phone);

    laptop.remove('t1');
    await sync(laptop);
    expect(laptop.syncs.size).toBe(0);
    expect([...(await sync(phone))]).toEqual(['t1']);
    expect(phone.trips.size).toBe(0);
  });

  it('lets an offline edit bring back a trip deleted elsewhere', async () => {
    const t = trip('t1', 'Prague');
    laptop.save(t);
    await sync(laptop);
    await sync(phone);

    laptop.remove('t1');
    await sync(laptop);
    phone.save(edit(phone.trips.get('t1') ?? t, { title: 'Still going' }));
    await sync(phone);
    await sync(laptop);

    expect(laptop.trips.get('t1')?.title).toBe('Still going');
    expect(server.rows.get('t1')).toMatchObject({ deleted: false });
  });

  it('keeps a trip dirty if it changed again while its push was in flight', async () => {
    const t = trip('t1', 'Prague');
    laptop.save(t);
    const api = server.api();
    const slow: SyncApi = {
      ...api,
      putTrip: async (id, baseRev, sent) => {
        const result = await api.putTrip(id, baseRev, sent);
        laptop.save(edit(t, { title: 'Edited meanwhile' }));
        return result;
      },
    };
    await syncOnce(slow, laptop);
    expect(laptop.syncs.get('t1')).toMatchObject({ rev: 1, dirty: true });
    await sync(laptop);
    expect(server.rows.get('t1')?.trip?.title).toBe('Edited meanwhile');
  });

  it('uploads trips again if the server lost them', async () => {
    laptop.save(trip('t1', 'Prague'));
    await sync(laptop);
    server.rows.clear();
    laptop.save(edit(laptop.trips.get('t1') ?? trip('t1', ''), { title: 'After reset' }));
    await sync(laptop);
    expect(server.rows.get('t1')).toMatchObject({ rev: 1 });
  });
});

describe('a remote trip that is only an echo', () => {
  it('is skipped by rev', async () => {
    const remote: RemoteTrip = { id: 't1', rev: 1, deleted: false, trip: trip('t1', 'x') };
    phone.syncs.set('t1', { id: 't1', rev: 1, dirty: true, deleted: false, base: null });
    phone.trips.set('t1', trip('t1', 'local edit'));
    const api: SyncApi = {
      listTrips: async () => ({ trips: [remote], cursor: 1 }),
      putTrip: async () => ({ kind: 'ok', rev: 2 }),
      deleteTrip: async () => undefined,
    };
    await syncOnce(api, phone);
    expect(phone.trips.get('t1')?.title).toBe('local edit');
  });
});

/** A one-city trip's city with `days` days: a change to the plan's inputs. */
function legDays(days: number): Trip['legs'] {
  return newTrip('demo', 'x', new Date(2027, 0, 1)).legs.map((leg) => ({ ...leg, days }));
}
