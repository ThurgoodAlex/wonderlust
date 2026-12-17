import {
  describeShift,
  PLANNER_VERSION,
  type LatLng,
  type PlanRequest,
  type RestOfDayAdjust,
} from '@wonderlust/engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SolverClient, SolverError } from '../solver/client';
import type { PackInfo, PackSource, Solved } from '../solver/protocol';
import { rememberCity } from './onDemand';
import type { SearchHit } from '../solver/search';
import { deleteTrip, listTrips, saveTrip } from '../storage/trips';
import { moveNote, type Move } from './move';
import { legRequest, type PackInfos } from './route';
import {
  fasterDay,
  isoDate,
  isPlanned,
  moveToDay,
  newLeg,
  newPlaces,
  removePlace,
  togglePin,
  tripDayIndex,
  withLeg,
  withTransfer,
  type LegDay,
  type Transfer,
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

/** The last change to the rest of today: what it did, and the trip before it, for Undo. */
export interface Shift {
  readonly before: Trip;
  readonly text: string;
}

/** A stop's key across a whole trip: place indexes repeat between cities' packs. */
export function stopKey(leg: number, place: number): string {
  return `${leg}:${place}`;
}

/**
 * The plan view's state: the open trip, its cities' packs, solving in the worker leg by leg,
 * and saving to IndexedDB. Components get plain data and intent callbacks.
 */
export function useTripPlanner() {
  const solver = useRef<SolverClient | null>(null);
  const latestCall = useRef(0);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [packs, setPacks] = useState<PackInfos>({});
  const known = useRef<Partial<Record<PackSource, PackInfo>>>({});
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [notice, setNotice] = useState<Notice | null>(null);
  /** The saved trips have been read. */
  const [listed, setListed] = useState(false);
  /** Stops a re-solve added, by `stopKey`. */
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set());
  const [shift, setShift] = useState<Shift | null>(null);
  /** Set when the trip's inputs change and the plan must be re-solved. */
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const client = new SolverClient();
    solver.current = client;
    return () => {
      client.terminate();
      solver.current = null;
    };
  }, []);

  /** Load a city's pack details once; null when its pack isn't published. */
  const ensurePack = useCallback(async (source: PackSource): Promise<PackInfo | null> => {
    const client = solver.current;
    if (!client) return null;
    const cached = known.current[source];
    if (cached) return cached;
    try {
      const info = await client.call({ type: 'load', source });
      known.current = { ...known.current, [source]: info };
      rememberCity(source, { name: info.city, country: info.country });
      setPacks(known.current);
      return info;
    } catch (error) {
      if (error instanceof SolverError && error.missing) {
        setNotice({ kind: 'packMissing', source });
        return null;
      }
      throw error;
    }
  }, []);

  /** Apply new plans for some legs, unless a newer call has started since. */
  const apply = useCallback(
    (
      call: number,
      base: Trip,
      solved: ReadonlyMap<number, Solved>,
      previous: Trip | null,
      whole: boolean,
      milliseconds: number,
    ) => {
      if (call !== latestCall.current) return;
      const fresh = new Set<string>();
      const legs = base.legs.map((leg, i) => {
        const result = solved.get(i);
        if (!result) return leg;
        const before = previous?.legs[i];
        const kept = before?.packId === result.plan.packId ? (before.plan ?? null) : null;
        for (const place of newPlaces(kept, result.plan)) fresh.add(stopKey(i, place));
        return {
          ...leg,
          plan: result.plan,
          // Re-planning one day leaves the others as an older planner made them.
          plannerVersion: whole ? PLANNER_VERSION : leg.plannerVersion,
          places: result.places,
          packId: result.plan.packId,
        };
      });
      setTrip({ ...base, legs, updatedAt: new Date().toISOString() });
      setChanged(fresh);
      // Undo covers the last change to today only, so any newer plan replaces it.
      setShift(null);
      setStatus({ kind: 'ready', milliseconds });
    },
    [],
  );

  const fail = useCallback((call: number, error: unknown) => {
    if (call !== latestCall.current) return;
    setStatus({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
  }, []);

  /** Every city's pack details, falling back to the demo city where a pack isn't built. */
  const preparePacks = useCallback(
    async (base: Trip): Promise<Trip> => {
      let current = base;
      for (const [i, leg] of base.legs.entries()) {
        let info = await ensurePack(leg.source);
        if (!info) {
          current = withLeg(current, i, (l) => ({ ...newLeg('demo', l.days) }));
          info = await ensurePack('demo');
        }
        // Place indexes only mean something within one pack version.
        if (info && leg.packId !== null && leg.packId !== info.id) {
          current = withLeg(current, i, (l) => ({ ...newLeg(l.source, l.days) }));
        }
      }
      return current;
    },
    [ensurePack],
  );

  /** Solve every city of the trip, one after another (ADR-017). */
  const solveFull = useCallback(
    async (base: Trip) => {
      const call = ++latestCall.current;
      setStatus({ kind: 'solving' });
      try {
        const current = await preparePacks(base);
        const client = solver.current;
        if (!client || call !== latestCall.current) return;
        const solved = new Map<number, Solved>();
        let milliseconds = 0;
        for (const [i, leg] of current.legs.entries()) {
          const result = await client.call({
            type: 'solve',
            source: leg.source,
            request: legRequest(current, i, known.current),
          });
          solved.set(i, result);
          milliseconds += result.milliseconds;
        }
        apply(call, current, solved, base, true, milliseconds);
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, fail, preparePacks],
  );

  /** Re-plan some days in place (a pin, a removal, a changed train), other days untouched. */
  const replanDays = useCallback(
    async (next: Trip, parts: readonly LegDay[]) => {
      const client = solver.current;
      if (!client || !isPlanned(next)) return;
      const call = ++latestCall.current;
      setTrip(next);
      setStatus({ kind: 'solving' });
      try {
        const solved = new Map<number, Solved>();
        let milliseconds = 0;
        for (const part of parts) {
          const leg = next.legs[part.leg];
          const plan = solved.get(part.leg)?.plan ?? leg?.plan;
          if (!leg || !plan) continue;
          const result = await client.call({
            type: 'replanDay',
            source: leg.source,
            request: legRequest(next, part.leg, known.current),
            plan,
            dayIndex: part.dayIndex,
          });
          const before = solved.get(part.leg);
          // Keep the place details of days re-planned earlier in this same call.
          solved.set(part.leg, { ...result, places: { ...before?.places, ...result.places } });
          milliseconds += result.milliseconds;
        }
        apply(call, next, solved, next, false, milliseconds);
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, fail],
  );

  const replanRest = useCallback(
    async (before: Trip, part: LegDay, adjust: RestOfDayAdjust, from: LatLng | null) => {
      const client = solver.current;
      const leg = before.legs[part.leg];
      if (!client || !leg?.plan) return;
      const call = ++latestCall.current;
      const clock = new Date();
      const now = clock.getHours() * 60 + clock.getMinutes();
      const base = adjust === 'more' ? fasterDay(before, part) : before;
      setStatus({ kind: 'solving' });
      try {
        const solved = await client.call({
          type: 'replanRestOfDay',
          source: leg.source,
          request: legRequest(base, part.leg, known.current),
          plan: leg.plan,
          dayIndex: part.dayIndex,
          now,
          adjust,
          from,
        });
        apply(call, base, new Map([[part.leg, solved]]), before, false, solved.milliseconds);
        const was = leg.plan.days[part.dayIndex];
        const is = solved.plan.days[part.dayIndex];
        if (call === latestCall.current && was && is) {
          setShift({ before, text: describeShift(was, is, { now, adjust }) });
        }
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, fail],
  );

  /** Move a stop to another day of its city; both days are re-planned, with Undo. */
  const moveStop = useCallback(
    async (before: Trip, move: Move) => {
      const client = solver.current;
      const leg = before.legs[move.leg];
      if (!client || !leg?.plan) return;
      const call = ++latestCall.current;
      const next = moveToDay(before, move.leg, move.place, move.toDay);
      setTrip(next);
      setStatus({ kind: 'solving' });
      try {
        const solved = await client.call({
          type: 'moveStop',
          source: leg.source,
          request: legRequest(next, move.leg, known.current),
          plan: leg.plan,
          place: move.place,
          toDay: move.toDay,
        });
        apply(call, next, new Map([[move.leg, solved]]), before, false, solved.milliseconds);
        if (call === latestCall.current) {
          setShift({ before, text: moveNote(before, move, leg.plan, solved.plan) });
        }
      } catch (error) {
        fail(call, error);
      }
    },
    [apply, fail],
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

  // Re-solve shortly after the user stops changing preferences or the route.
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
    if (!trip || !isPlanned(trip)) return;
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
    /** Pack details of the trip's cities, by city. */
    packs,
    status,
    notice,
    changed,
    dismissNotice: () => setNotice(null),
    /** Change what the plan is solved from (preferences, dates, cities, nights). */
    updateInputs: (change: (t: Trip) => Trip) => {
      if (!trip) return;
      setTrip(change(trip));
      setStale(true);
    },
    /** Change something that doesn't affect the plan (title, notes). */
    updateDetails: (change: (t: Trip) => Trip) => {
      if (trip) setTrip({ ...change(trip), updatedAt: new Date().toISOString() });
    },
    /** Change a train: only the travel day's two halves are planned again. */
    updateTransfer: (index: number, change: Partial<Transfer>) => {
      if (!trip) return;
      const next = withTransfer(trip, index, change);
      const old = next.legs[index];
      const parts: LegDay[] = old
        ? [
            { leg: index, dayIndex: old.days - 1 },
            { leg: index + 1, dayIndex: 0 },
          ]
        : [];
      if (isPlanned(next)) void replanDays(next, parts);
      else setTrip(next);
    },
    removeStop: (part: LegDay, place: number) => {
      if (trip) void replanDays(removePlace(trip, part.leg, place), [part]);
    },
    /**
     * Re-plan what's left of today (PRD US-022): tired, raining, running late, more time,
     * hungry, a coffee break, or from where the traveler is (`from`).
     */
    restOfToday: (part: LegDay, adjust: RestOfDayAdjust, from: LatLng | null = null) => {
      if (trip) void replanRest(trip, part, adjust, from);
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
    /** Move a stop to another day of its city (drag between days). */
    moveStop: (move: Move) => {
      if (trip) void moveStop(trip, move);
    },
    togglePin: (part: LegDay, place: number) => {
      if (trip) void replanDays(togglePin(trip, part, place), [part]);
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
    /** A city's pack details (its must-sees, stations), loading the pack if needed. */
    loadPack: ensurePack,
    /** Plan a sample day in `source`; the request can use the pack's must-sees. */
    solveSample: async (
      source: PackSource,
      request: (pack: PackInfo) => PlanRequest,
    ): Promise<Solved | null> => {
      const info = await ensurePack(source);
      if (!info || !solver.current) return null;
      return solver.current.call({ type: 'solve', source, request: request(info) });
    },
    /** Places and stations in a city by name, to find where the lodging is. */
    searchPlaces: async (source: PackSource, query: string): Promise<readonly SearchHit[]> => {
      if (!solver.current || !(await ensurePack(source))) return [];
      return solver.current.call({ type: 'search', source, query });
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
    const infos = await Promise.all(saved.legs.map((l) => ensurePack(l.source).catch(() => null)));
    const current = saved.legs.every((leg, i) => leg.plan && infos[i]?.id === leg.packId);
    if (!current) {
      void solveFull(saved);
      return;
    }
    setStatus({ kind: 'ready', milliseconds: null });
    await refreshPlaces(saved);
  }

  /**
   * A pack can gain details (like descriptions) without a new version, so read each city's
   * saved plan's place details from its pack again; the plans themselves stay as they are.
   */
  async function refreshPlaces(saved: Trip) {
    const fresh = await Promise.all(
      saved.legs.map(async (leg) =>
        leg.plan
          ? solver.current
              ?.call({ type: 'places', source: leg.source, plan: leg.plan })
              .catch(() => null)
          : null,
      ),
    );
    const changed = saved.legs.some(
      (leg, i) => fresh[i] && JSON.stringify(fresh[i]) !== JSON.stringify(leg.places),
    );
    if (!changed) return;
    setTrip((open) =>
      open?.id === saved.id
        ? {
            ...open,
            legs: open.legs.map((leg, i) => {
              const places = fresh[i];
              // Only for a plan still as it was; a newer plan brought its own details.
              return places && leg.plan === saved.legs[i]?.plan ? { ...leg, places } : leg;
            }),
          }
        : open,
    );
  }
}
