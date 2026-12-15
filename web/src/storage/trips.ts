import { upgradeTrip, type Trip } from '../plan/trip';
import type { SyncStorage, TripSync } from '../sync/engine';

// Trips live on this device (PRD US-015, ADR-012) and stay the source of truth when signed in
// (ADR-015). `trips` holds them by id; `sync` holds each trip's server revision and whether it
// has changes to push; `syncMeta` holds the pull cursor and whose account they belong to.
const DB_NAME = 'wonderlust';
const DB_VERSION = 2;
const TRIPS = 'trips';
const SYNC = 'sync';
const META = 'syncMeta';

let opening: Promise<IDBDatabase> | undefined;
const listeners = new Set<() => void>();

function db(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const names = request.result.objectStoreNames;
      if (!names.contains(TRIPS)) request.result.createObjectStore(TRIPS, { keyPath: 'id' });
      if (!names.contains(SYNC)) request.result.createObjectStore(SYNC, { keyPath: 'id' });
      if (!names.contains(META)) request.result.createObjectStore(META);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'));
  });
  return opening;
}

/** Run `action` in one transaction over `stores`, resolving once it commits. */
async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  action: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  const tx = (await db()).transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
  const result = await action(tx);
  await done;
  return result;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** Called after the app saves or deletes a trip, so a signed-in device can push it soon. */
export function onLocalChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** All saved trips, most recently changed first. */
export async function listTrips(): Promise<Trip[]> {
  const trips = await transact([TRIPS], 'readonly', (tx) =>
    request(tx.objectStore(TRIPS).getAll() as IDBRequest<Trip[]>),
  );
  return trips.map(upgradeTrip).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Save a trip. Marks it for sync only when it really changed, not when it was just reopened. */
export async function saveTrip(trip: Trip): Promise<void> {
  const changed = await transact([TRIPS, SYNC], 'readwrite', async (tx) => {
    const trips = tx.objectStore(TRIPS);
    const before = (await request(trips.get(trip.id))) as Trip | undefined;
    trips.put(trip);
    if (before?.updatedAt === trip.updatedAt) return false;
    const syncs = tx.objectStore(SYNC);
    const sync = (await request(syncs.get(trip.id))) as TripSync | undefined;
    syncs.put({
      id: trip.id,
      rev: sync?.rev ?? 0,
      base: sync?.base ?? null,
      dirty: true,
      deleted: false,
    } satisfies TripSync);
    return true;
  });
  if (changed) for (const listener of listeners) listener();
}

export async function deleteTrip(id: string): Promise<void> {
  await transact([TRIPS, SYNC], 'readwrite', async (tx) => {
    tx.objectStore(TRIPS).delete(id);
    const syncs = tx.objectStore(SYNC);
    const sync = (await request(syncs.get(id))) as TripSync | undefined;
    // A trip the server has needs a tombstone pushed; one it never had can just go.
    if (sync && sync.rev > 0) syncs.put({ ...sync, dirty: true, deleted: true, base: null });
    else syncs.delete(id);
  });
  for (const listener of listeners) listener();
}

/**
 * Get this device ready to sync with an account. A different account than last time starts
 * over: every trip here is uploaded to it (ADR-015, "First sign-in"); nothing is deleted.
 */
export async function startSync(account: string): Promise<void> {
  await transact([TRIPS, SYNC, META], 'readwrite', async (tx) => {
    const meta = tx.objectStore(META);
    if ((await request(meta.get('account'))) === account) return;
    const syncs = tx.objectStore(SYNC);
    syncs.clear();
    const ids = (await request(tx.objectStore(TRIPS).getAllKeys())) as string[];
    for (const id of ids) {
      syncs.put({ id, rev: 0, base: null, dirty: true, deleted: false } satisfies TripSync);
    }
    meta.put(account, 'account');
    meta.put(0, 'cursor');
  });
}

/** Signing out forgets the server state; the trips themselves stay on the device. */
export async function stopSync(): Promise<void> {
  await transact([SYNC, META], 'readwrite', (tx) => {
    tx.objectStore(SYNC).clear();
    tx.objectStore(META).clear();
  });
}

/** IndexedDB as the sync engine sees it. */
export const syncStorage: SyncStorage = {
  getTrip: async (id) => {
    const trip = await transact([TRIPS], 'readonly', (tx) =>
      request(tx.objectStore(TRIPS).get(id) as IDBRequest<Trip | undefined>),
    );
    return trip ? upgradeTrip(trip) : null;
  },
  getSync: async (id) =>
    (await transact([SYNC], 'readonly', (tx) =>
      request(tx.objectStore(SYNC).get(id) as IDBRequest<TripSync | undefined>),
    )) ?? null,
  dirty: async () =>
    (
      await transact([SYNC], 'readonly', (tx) =>
        request(tx.objectStore(SYNC).getAll() as IDBRequest<TripSync[]>),
      )
    ).filter((s) => s.dirty),
  write: (id, trip, sync) =>
    transact([TRIPS, SYNC], 'readwrite', (tx) => {
      if (trip) tx.objectStore(TRIPS).put(trip);
      else tx.objectStore(TRIPS).delete(id);
      if (sync) tx.objectStore(SYNC).put(sync);
      else tx.objectStore(SYNC).delete(id);
    }),
  pushed: (id, rev, sent) =>
    transact([TRIPS, SYNC], 'readwrite', async (tx) => {
      const now = (await request(tx.objectStore(TRIPS).get(id))) as Trip | undefined;
      tx.objectStore(SYNC).put({
        id,
        rev,
        base: sent,
        deleted: false,
        dirty: now !== undefined && now.updatedAt !== sent.updatedAt,
      } satisfies TripSync);
    }),
  getCursor: async () =>
    ((await transact([META], 'readonly', (tx) => request(tx.objectStore(META).get('cursor')))) as
      number | undefined) ?? 0,
  setCursor: (cursor) =>
    transact([META], 'readwrite', (tx) => {
      tx.objectStore(META).put(cursor, 'cursor');
    }),
};
