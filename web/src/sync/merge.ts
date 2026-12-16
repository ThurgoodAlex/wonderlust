import { routeName } from '../plan/labels';
import { tripTitle, type Trip } from '../plan/trip';

// What happens when a trip was edited on two devices before either synced (ADR-015, "Sync and
// conflicts"). `base` is the last copy both devices agreed on, so each side's changes can be
// told apart from the other's: notes and visits merge per place, and for the rest of the trip a
// side that didn't change it simply takes the other's. Only when both changed the plan or
// preferences does the newer copy win, with the other kept as "(copy)" so no edit is lost.

export interface Merged {
  /** The trip to keep under its id, and to push on top of the server copy. */
  readonly keep: Trip;
  /** The losing side when both changed the plan, as a new trip. */
  readonly copy: Trip | null;
}

export function mergeConflict(
  local: Trip,
  server: Trip,
  base: Trip | null,
  newId: () => string = () => crypto.randomUUID(),
): Merged {
  const localNewer = local.updatedAt >= server.updatedAt;
  const notes = mergeByPlace(local.notes, server.notes, base?.notes ?? null, localNewer);
  const visited = mergeByPlace(local.visited, server.visited, base?.visited ?? null, localNewer);
  const localChanged = base === null || rest(local) !== rest(base);
  const serverChanged = base === null || rest(server) !== rest(base);

  let winner = localNewer ? local : server;
  let loser: Trip | null = null;
  if (localChanged && serverChanged) loser = localNewer ? server : local;
  else if (localChanged) winner = local;
  else if (serverChanged) winner = server;

  const keep: Trip = {
    ...winner,
    notes,
    visited,
    updatedAt: localNewer ? local.updatedAt : server.updatedAt,
  };
  const copy: Trip | null = loser && {
    ...loser,
    id: newId(),
    title: `${tripTitle(loser, routeName(loser))} (copy)`,
  };
  return { keep, copy };
}

/** Per place: a side that changed or removed a key wins over one that didn't; else the newer. */
function mergeByPlace<T>(
  local: Readonly<Record<string, T>>,
  server: Readonly<Record<string, T>>,
  base: Readonly<Record<string, T>> | null,
  localNewer: boolean,
): Record<string, T> {
  const merged: Record<string, T> = {};
  for (const key of new Set([...Object.keys(local), ...Object.keys(server)])) {
    const l = local[key];
    const s = server[key];
    const b = base?.[key];
    const localSame = base !== null && same(l, b);
    const serverSame = base !== null && same(s, b);
    let value: T | undefined;
    if (localSame) value = s;
    else if (serverSame) value = l;
    else if (l === undefined || s === undefined) value = l ?? s;
    else value = localNewer ? l : s;
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}

/** Everything but the parts merged per place and the edit time, to tell whether a side changed it. */
function rest(trip: Trip): string {
  return JSON.stringify({ ...trip, notes: null, visited: null, updatedAt: null });
}

function same<T>(a: T | undefined, b: T | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
