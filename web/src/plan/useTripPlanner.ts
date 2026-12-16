import {
  describeShift,
  PLANNER_VERSION,
  type LatLng,
  type Plan,
  type PlanRequest,
  type RestOfDayAdjust,
} from '@wonderlust/engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SolverClient, SolverError } from '../solver/client';
import type { PackInfo, PackSource, Solved } from '../solver/protocol';
import { deleteTrip, listTrips, saveTrip } from '../storage/trips';
import {
  fasterDay,
  isoDate,
  newPlaces,
  planRequest,
  removePlace,
  togglePin,
  tripDayIndex,
  type Trip,
} from './trip';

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
/** The last change to the rest of today: what it did, and the trip before it, for Undo. */
export interface Shift {
  readonly before: Trip;
  readonly text: string;
}

export function useTripPlanner() {
  const solver = useRef<SolverClient | null>(null);
  const loaded = useRef<PackInfo | null>(null);
  const latestCall = useRef(0);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [pack, setPack] = useState<PackInfo | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [notice, setNotice] = useState<Notice | null>(null);
  /** The saved trips have been read. */
  const [listed, setListed] = useState(false);
  const [changed, setChanged] = useState<ReadonlySet<number>>(new Set());
  const [shift, setShift] = useState<Shift | null>(null);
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
  const apply = useCallback(
    (call: number, base: Trip, solved: Solved, previous: Plan | null, whole: boolean) => {
      if (call !== latestCall.current) return;
      setTrip({
        ...base,
        plan: solved.plan,
        // Re-planning one day leaves the others as an older planner made them.
        plannerVersion: whole ? PLANNER_VERSION : base.plannerVersion,
        places: solved.places,
        packId: solved.plan.packId,
        updatedAt: new Date().toISOString(),
      });
      setChanged(newPlaces(previous, solved.plan));
      // Undo covers the last change to today only, so any newer plan replaces it.
      setShift(null);
      setStatus({ kind: 'ready', milliseconds: solved.milliseconds });
    },
    [],
  );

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
          current = {
            ...current,
            source: 'demo',
            pins: [],
            exclude: [],
            mustSees: [],
            plan: null,
            places: {},
          };
          info = await ensurePack('demo');
        }
        if (!info || !solver.current) return;
        // Place indexes only mean something within one pack version.
        if (current.packId !== null && current.packId !== info.id) {
          current = { ...current, pins: [], exclude: [], mustSees: [], plan: null, places: {} };
        }
        const solved = await solver.current.call({ type: 'solve', request: planRequest(current) });
        apply(call, current, solved, base.packId === info.id ? base.plan : null, true);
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
        // New trip's sample days may have loaded another city since this plan was made.
        await ensurePack(next.source);
        const solved = await client.call({
          type: 'replanDay',
          request: planRequest(next),
          plan: next.plan,
          dayIndex,
        });
        apply(call, next, solved, next.plan, false);
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, ensurePack, fail],
  );

  const replanRest = useCallback(
    async (before: Trip, dayIndex: number, adjust: RestOfDayAdjust, from: LatLng | null) => {
      const client = solver.current;
      if (!client || !before.plan) return;
      const call = ++latestCall.current;
      const clock = new Date();
      const now = clock.getHours() * 60 + clock.getMinutes();
      const base = adjust === 'more' ? fasterDay(before, dayIndex) : before;
      setStatus({ kind: 'solving' });
      try {
        await ensurePack(base.source);
        const solved = await client.call({
          type: 'replanRestOfDay',
          request: planRequest(base),
          plan: base.plan ?? before.plan,
          dayIndex,
          now,
          adjust,
          from,
        });
        apply(call, base, solved, before.plan, false);
        const was = before.plan.days[dayIndex];
        const is = solved.plan.days[dayIndex];
        if (call === latestCall.current && was && is) {
          setShift({ before, text: describeShift(was, is, { now, adjust }) });
        }
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, ensurePack, fail],
  );

  // First load: open the trip that's on today, else the most recent one. With no trips yet,
  // nothing opens and the app starts a new one with the user.
  useEffect(() => {
    let cancelled = false;
    listTrips()
      .catch(() => [] as Trip[])
      .then(async (saved) => {
        if (cancelled) return;
        setTrips(saved);
        setListed(true);
        const today = isoDate(new Date());
        const first = saved.find((t) => tripDayIndex(t, today) !== null) ?? saved[0];
        if (!first) {
          setStatus({ kind: 'ready', milliseconds: null });
          return;
        }
        setTrip(first);
        await solveIfNeeded(first);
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
    listed,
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
    /**
     * Re-plan what's left of today (PRD US-022): tired, raining, running late, more time,
     * hungry, a coffee break, or from where the traveler is (`from`).
     */
    restOfToday: (dayIndex: number, adjust: RestOfDayAdjust, from: LatLng | null = null) => {
      if (trip) void replanRest(trip, dayIndex, adjust, from);
    },
    /** What the last change to today did, with the trip as it was before, for Undo. */
    shift,
    undoShift: () => {
      if (!shift) return;
      ++latestCall.current;
      setTrip({ ...shift.before, updatedAt: new Date().toISOString() });
      setChanged(new Set());
      setShift(null);
    },
    dismissShift: () => setShift(null),
    togglePin: (place: number, dayIndex: number) => {
      if (trip) void replan(togglePin(trip, place, dayIndex), dayIndex);
    },
    openTrip: (id: string) => {
      const saved = trips.find((t) => t.id === id);
      if (!saved) return;
      setShift(null);
      setTrip(saved);
      setChanged(new Set());
      void solveIfNeeded(saved);
    },
    /** Plan a new trip the user has set up. */
    createTrip: (fresh: Trip) => {
      setTrip(fresh);
      setChanged(new Set());
      void solveFull(fresh);
    },
    /**
     * Plan a sample day for New trip, leaving the open trip alone. Null when the city's pack
     * isn't published yet.
     */
    solveSample: async (source: PackSource, request: PlanRequest): Promise<Solved | null> => {
      const info = await ensurePack(source);
      if (!info || !solver.current) return null;
      return solver.current.call({ type: 'solve', request });
    },
    /** Re-plan the whole trip with the current planner; pins, removals, notes and visits stay. */
    refreshPlan: () => {
      if (trip) void solveFull(trip);
    },
    /** Open a trip made elsewhere, e.g. one copied from a share link; it saves as a new trip. */
    adoptTrip: (adopted: Trip) => {
      setShift(null);
      setTrip(adopted);
      setChanged(new Set());
      void solveIfNeeded(adopted);
    },
    /** Trips a sync changed on this device: refresh the list, and the open trip if it's one. */
    syncedChanges: async (ids: ReadonlySet<string>) => {
      const saved = await listTrips().catch(() => null);
      if (!saved) return;
      setTrips(saved);
      // With nothing open yet (a new device just signed in), open what arrived.
      if (trip && !ids.has(trip.id)) return;
      const next = saved.find((t) => t.id === trip?.id) ?? saved[0] ?? null;
      setShift(null);
      setChanged(new Set());
      setTrip(next);
      if (next) void solveIfNeeded(next);
    },
    removeTrip: async (id: string) => {
      await deleteTrip(id);
      const rest = trips.filter((t) => t.id !== id);
      setTrips(rest);
      if (trip?.id !== id) return;
      const next = rest[0] ?? null;
      setTrip(next);
      setChanged(new Set());
      if (next) void solveIfNeeded(next);
    },
  };

  async function solveIfNeeded(saved: Trip) {
    const info = await ensurePack(saved.source).catch(() => null);
    if (saved.plan && info?.id === saved.packId) {
      setStatus({ kind: 'ready', milliseconds: null });
      await refreshPlaces(saved, saved.plan);
    } else void solveFull(saved);
  }

  /**
   * A pack can gain details (like descriptions) without a new version, so read a saved plan's
   * place details from the pack again; the plan itself stays as it is.
   */
  async function refreshPlaces(saved: Trip, plan: Plan) {
    const places = await solver.current?.call({ type: 'places', plan }).catch(() => null);
    if (!places || JSON.stringify(places) === JSON.stringify(saved.places)) return;
    setTrip((open) => (open?.id === saved.id && open.plan === plan ? { ...open, places } : open));
  }
}
