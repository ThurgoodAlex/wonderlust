import type { Plan } from '@wonderlust/engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SolverClient, SolverError } from '../solver/client';
import type { PackInfo, PackSource, Solved } from '../solver/protocol';
import { deleteTrip, listTrips, saveTrip } from '../storage/trips';
import { newPlaces, newTrip, planRequest, removePlace, togglePin, type Trip } from './trip';

const RESOLVE_DELAY_MS = 150;
const SAVE_DELAY_MS = 300;

export type Status =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly milliseconds: number | null }
  | { readonly kind: 'solving' }
  | { readonly kind: 'error'; readonly message: string };

export interface Notice {
  readonly kind: 'packMissing';
  readonly source: PackSource;
}

/**
 * The plan view's state: the open trip, its pack, solving in the worker, and saving to
 * IndexedDB. Components get plain data and intent callbacks.
 */
export function useTripPlanner() {
  const solver = useRef<SolverClient | null>(null);
  const loaded = useRef<PackInfo | null>(null);
  const latestCall = useRef(0);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [pack, setPack] = useState<PackInfo | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [changed, setChanged] = useState<ReadonlySet<number>>(new Set());
  /** Set when the trip's inputs change and the plan must be re-solved. */
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const client = new SolverClient();
    solver.current = client;
    return () => {
      client.terminate();
      solver.current = null;
      loaded.current = null;
    };
  }, []);

  /** Apply a solver result, unless a newer call has started since. */
  const apply = useCallback((call: number, base: Trip, solved: Solved, previous: Plan | null) => {
    if (call !== latestCall.current) return;
    setTrip({
      ...base,
      plan: solved.plan,
      places: solved.places,
      packId: solved.plan.packId,
      updatedAt: new Date().toISOString(),
    });
    setChanged(newPlaces(previous, solved.plan));
    setStatus({ kind: 'ready', milliseconds: solved.milliseconds });
  }, []);

  const fail = useCallback((call: number, error: unknown) => {
    if (call !== latestCall.current) return;
    setStatus({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
  }, []);

  /** Make sure the worker holds this trip's pack. Falls back to the demo if it isn't built. */
  const ensurePack = useCallback(async (source: PackSource): Promise<PackInfo | null> => {
    const client = solver.current;
    if (!client) return null;
    if (loaded.current?.source === source) return loaded.current;
    try {
      const info = await client.call({ type: 'load', source });
      loaded.current = info;
      setPack(info);
      return info;
    } catch (error) {
      if (error instanceof SolverError && error.missing) {
        setNotice({ kind: 'packMissing', source });
        return null;
      }
      throw error;
    }
  }, []);

  const solveFull = useCallback(
    async (base: Trip) => {
      const call = ++latestCall.current;
      setStatus({ kind: 'solving' });
      try {
        let current = base;
        let info = await ensurePack(current.source);
        if (!info) {
          current = { ...current, source: 'demo', pins: [], exclude: [], plan: null, places: {} };
          info = await ensurePack('demo');
        }
        if (!info || !solver.current) return;
        // Place indexes only mean something within one pack version.
        if (current.packId !== null && current.packId !== info.id) {
          current = { ...current, pins: [], exclude: [], plan: null, places: {} };
        }
        const solved = await solver.current.call({ type: 'solve', request: planRequest(current) });
        apply(call, current, solved, base.packId === info.id ? base.plan : null);
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, ensurePack, fail],
  );

  const replan = useCallback(
    async (next: Trip, dayIndex: number) => {
      const client = solver.current;
      if (!client || !next.plan) return;
      const call = ++latestCall.current;
      setTrip(next);
      setStatus({ kind: 'solving' });
      try {
        const solved = await client.call({
          type: 'replanDay',
          request: planRequest(next),
          plan: next.plan,
          dayIndex,
        });
        apply(call, next, solved, next.plan);
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, fail],
  );

  // First load: open the most recent trip, or start one.
  useEffect(() => {
    let cancelled = false;
    listTrips()
      .catch(() => [] as Trip[])
      .then(async (saved) => {
        if (cancelled) return;
        setTrips(saved);
        const first = saved[0] ?? newTrip('prague', crypto.randomUUID(), new Date());
        setTrip(first);
        if (first.plan) {
          const info = await ensurePack(first.source);
          if (info && info.id === first.packId) setStatus({ kind: 'ready', milliseconds: null });
          else void solveFull(first);
        } else {
          void solveFull(first);
        }
      });
    return () => {
      cancelled = true;
    };
    // Runs once; the callbacks it uses are stable enough for a one-off start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-solve shortly after the user stops changing preferences.
  useEffect(() => {
    if (!stale || !trip) return;
    const timer = setTimeout(() => {
      setStale(false);
      void solveFull(trip);
    }, RESOLVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [stale, trip, solveFull]);

  // Save the open trip shortly after it changes.
  useEffect(() => {
    if (!trip?.plan) return;
    const timer = setTimeout(() => {
      saveTrip(trip)
        .then(() => setTrips((all) => [trip, ...all.filter((t) => t.id !== trip.id)]))
        .catch((error: unknown) =>
          setStatus({ kind: 'error', message: `Couldn't save the trip: ${String(error)}` }),
        );
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [trip]);

  return {
    trips,
    trip,
    pack,
    status,
    notice,
    changed,
    dismissNotice: () => setNotice(null),
    /** Change what the plan is solved from (preferences, dates, days, city). */
    updateInputs: (change: (t: Trip) => Trip) => {
      if (!trip) return;
      setTrip(change(trip));
      setStale(true);
    },
    /** Change something that doesn't affect the plan (title, notes). */
    updateDetails: (change: (t: Trip) => Trip) => {
      if (trip) setTrip({ ...change(trip), updatedAt: new Date().toISOString() });
    },
    removeStop: (place: number, dayIndex: number) => {
      if (trip) void replan(removePlace(trip, place), dayIndex);
    },
    togglePin: (place: number, dayIndex: number) => {
      if (trip) void replan(togglePin(trip, place, dayIndex), dayIndex);
    },
    openTrip: (id: string) => {
      const saved = trips.find((t) => t.id === id);
      if (!saved) return;
      setTrip(saved);
      setChanged(new Set());
      void solveIfNeeded(saved);
    },
    startTrip: () => {
      const fresh = newTrip(trip?.source ?? 'prague', crypto.randomUUID(), new Date());
      setTrip(fresh);
      setChanged(new Set());
      void solveFull(fresh);
    },
    removeTrip: async (id: string) => {
      await deleteTrip(id);
      const rest = trips.filter((t) => t.id !== id);
      setTrips(rest);
      if (trip?.id !== id) return;
      const next = rest[0] ?? newTrip(trip.source, crypto.randomUUID(), new Date());
      setTrip(next);
      setChanged(new Set());
      void solveIfNeeded(next);
    },
  };

  async function solveIfNeeded(saved: Trip) {
    const info = await ensurePack(saved.source).catch(() => null);
    if (saved.plan && info?.id === saved.packId) setStatus({ kind: 'ready', milliseconds: null });
    else void solveFull(saved);
  }
}
