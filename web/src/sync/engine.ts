import { isFromNewerApp, upgradeTrip, type Trip } from '../plan/trip';
import { mergeConflict } from './merge';

// Outbox sync (ADR-015, "Sync and conflicts"). IndexedDB stays the source of truth: the app
// saves there as always, saving marks the trip dirty, and a sync pulls what changed on the
// server since the last cursor, then pushes each dirty trip with the revision it was edited
// from. Planning never waits on any of this.

/** What this device knows about a trip's server copy. */
export interface TripSync {
  readonly id: string;
  /** The server revision this device's copy is based on; 0 for a trip never pushed. */
  readonly rev: number;
  /** Changed here since the last push. */
  readonly dirty: boolean;
  /** Deleted here; the deletion still has to reach the server. */
  readonly deleted: boolean;
  /** The last copy both sides agreed on, for merging a conflict. */
  readonly base: Trip | null;
}

export interface RemoteTrip {
  readonly id: string;
  readonly rev: number;
  readonly deleted: boolean;
  readonly trip: Trip | null;
}

export type PutResult =
  | { readonly kind: 'ok'; readonly rev: number }
  | { readonly kind: 'conflict'; readonly remote: RemoteTrip | null };

export interface SyncApi {
  listTrips(since: number): Promise<{ trips: RemoteTrip[]; cursor: number }>;
  putTrip(id: string, baseRev: number, trip: Trip): Promise<PutResult>;
  deleteTrip(id: string): Promise<void>;
}

export interface SyncStorage {
  getTrip(id: string): Promise<Trip | null>;
  getSync(id: string): Promise<TripSync | null>;
  /** Every trip with changes to push. */
  dirty(): Promise<TripSync[]>;
  /** Write a trip (or delete it, for null) and its sync record together, without marking it dirty. */
  write(id: string, trip: Trip | null, sync: TripSync | null): Promise<void>;
  /** After a push: the new rev, and dirty only if the trip changed again while it was in flight. */
  pushed(id: string, rev: number, sent: Trip): Promise<void>;
  getCursor(): Promise<number>;
  setCursor(cursor: number): Promise<void>;
}

/** Run one sync. Returns the ids of trips that changed on this device, for the UI to reload. */
export async function syncOnce(api: SyncApi, storage: SyncStorage): Promise<Set<string>> {
  const changed = new Set<string>();
  const { trips, cursor } = await api.listTrips(await storage.getCursor());
  for (const remote of trips) await applyRemote(remote, storage, changed);
  await storage.setCursor(cursor);

  for (const pending of await storage.dirty()) {
    await push(pending.id, api, storage, changed);
  }
  return changed;
}

async function push(id: string, api: SyncApi, storage: SyncStorage, changed: Set<string>) {
  // A second try covers the usual conflict: merge the server copy, then push the merge.
  for (let attempt = 0; attempt < 2; attempt++) {
    const sync = await storage.getSync(id);
    if (!sync?.dirty) return;
    if (sync.deleted) {
      await api.deleteTrip(id);
      await storage.write(id, null, null);
      return;
    }
    const trip = await storage.getTrip(id);
    if (!trip) {
      await storage.write(id, null, null);
      return;
    }
    const result = await api.putTrip(id, sync.rev, trip);
    if (result.kind === 'ok') {
      await storage.pushed(id, result.rev, trip);
      return;
    }
    if (!result.remote) {
      // The server lost the trip (the account was deleted elsewhere): start it over.
      await storage.write(id, trip, { ...sync, rev: 0, base: null });
      continue;
    }
    await applyRemote(result.remote, storage, changed);
  }
}

async function applyRemote(remote: RemoteTrip, storage: SyncStorage, changed: Set<string>) {
  const sync = await storage.getSync(remote.id);
  // Already have it, e.g. the echo of this device's own push.
  if (sync && remote.rev <= sync.rev) return;
  const local = await storage.getTrip(remote.id);

  if (remote.deleted || !remote.trip) {
    if (local && sync?.dirty) {
      // Edited here after it was deleted elsewhere: the edit wins and brings it back.
      await storage.write(remote.id, local, { ...sync, rev: remote.rev, base: null });
      return;
    }
    await storage.write(remote.id, null, null);
    if (local) changed.add(remote.id);
    return;
  }

  // Written by a newer app: leave this device's copy alone rather than mangle it (ADR-017).
  if (isFromNewerApp(remote.trip)) return;
  const server = upgradeTrip(remote.trip);
  const clean: TripSync = {
    id: remote.id,
    rev: remote.rev,
    dirty: false,
    deleted: false,
    base: server,
  };
  if (!local || !sync?.dirty) {
    // Nothing unsynced here, or deleted here but edited elsewhere: the edit wins.
    await storage.write(remote.id, server, clean);
    changed.add(remote.id);
    return;
  }
  const { keep, copy } = mergeConflict(local, server, sync.base);
  await storage.write(remote.id, keep, { ...clean, dirty: true });
  changed.add(remote.id);
  if (copy) {
    await storage.write(copy.id, copy, {
      id: copy.id,
      rev: 0,
      dirty: true,
      deleted: false,
      base: null,
    });
    changed.add(copy.id);
  }
}
