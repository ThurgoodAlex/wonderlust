import { upgradeTrip, type Trip } from '../plan/trip';

// Trips live only on this device (PRD US-015, ADR-012). One object store, keyed by trip id.
const DB_NAME = 'wonderlust';
const DB_VERSION = 1;
const STORE = 'trips';

let opening: Promise<IDBDatabase> | undefined;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'));
  });
  return opening;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const store = (await db()).transaction(STORE, mode).objectStore(STORE);
  return new Promise((resolve, reject) => {
    const request = action(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

/** All saved trips, most recently changed first. */
export async function listTrips(): Promise<Trip[]> {
  const trips = ((await run('readonly', (s) => s.getAll())) as Trip[]).map(upgradeTrip);
  return trips.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveTrip(trip: Trip): Promise<void> {
  await run('readwrite', (s) => s.put(trip));
}

export async function deleteTrip(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
}
