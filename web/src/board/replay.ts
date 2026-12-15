import { haversineMeters } from '@wonderlust/engine';
import type { RouteDay, RouteStop } from './board';

/**
 * Trip replay (PRD US-025): the route draws itself day by day and each stop's card appears
 * as the line reaches it. `replayAt` gives the frame for a point in time, so the animation
 * itself is just a clock.
 */

/** Each day takes this long, plus a little per stop so busy days don't rush. */
const DAY_MS = 2500;
const STOP_MS = 450;

export interface ReplayDay {
  readonly day: RouteDay;
  readonly startMs: number;
  readonly durationMs: number;
  /** Cumulative distance to each stop along the day's route, in metres. */
  readonly distances: readonly number[];
}

export interface Replay {
  readonly days: readonly ReplayDay[];
  readonly totalMs: number;
}

export interface ReplayFrame {
  /** The visible part of each day's route so far, as [lng, lat] lines; future days are empty. */
  readonly lines: readonly { readonly color: string; readonly coordinates: [number, number][] }[];
  /** Index of the day being drawn, or the last day once done. */
  readonly dayIndex: number;
  /** Stops reached so far on the current day. */
  readonly reached: readonly RouteStop[];
  /** The pen's position, if any day has stops. */
  readonly head: [number, number] | null;
  readonly done: boolean;
}

export function buildReplay(route: readonly RouteDay[]): Replay {
  let startMs = 0;
  const days = route
    .filter((day) => day.stops.length > 0)
    .map((day): ReplayDay => {
      const distances = [0];
      for (let i = 1; i < day.stops.length; i++) {
        const a = day.stops[i - 1];
        const b = day.stops[i];
        distances.push((distances[i - 1] ?? 0) + (a && b ? haversineMeters(a, b) : 0));
      }
      const durationMs = DAY_MS + STOP_MS * day.stops.length;
      const replayDay = { day, startMs, durationMs, distances };
      startMs += durationMs;
      return replayDay;
    });
  return { days, totalMs: startMs };
}

export function replayAt(replay: Replay, ms: number): ReplayFrame {
  const t = Math.min(Math.max(ms, 0), replay.totalMs);
  const drawing = replay.days.findIndex((d) => t < d.startMs + d.durationMs);
  const current = drawing === -1 ? replay.days.length - 1 : drawing;
  const lines = replay.days.map((d, i) => {
    const progress = i < current ? 1 : i > current ? 0 : (t - d.startMs) / d.durationMs;
    return { color: d.day.color, coordinates: partialLine(d, progress) };
  });
  const day = replay.days[current];
  if (!day) return { lines, dayIndex: 0, reached: [], head: null, done: true };
  const progress = Math.min((t - day.startMs) / day.durationMs, 1);
  const travelled = progress * (day.distances[day.distances.length - 1] ?? 0);
  // On a day with no distance (one stop, or all in one spot), stops appear over time instead.
  const reached = day.day.stops.filter((_, i) =>
    (day.distances[day.distances.length - 1] ?? 0) > 0
      ? (day.distances[i] ?? 0) <= travelled + 1e-6
      : i <= progress * (day.day.stops.length - 1),
  );
  const line = lines[current]?.coordinates ?? [];
  return {
    lines,
    dayIndex: current,
    reached,
    head: line[line.length - 1] ?? null,
    done: t >= replay.totalMs,
  };
}

/** The route from its first stop to `progress` (0 to 1) of its length. */
function partialLine(day: ReplayDay, progress: number): [number, number][] {
  const stops = day.day.stops;
  const total = day.distances[day.distances.length - 1] ?? 0;
  if (progress <= 0) return [];
  if (progress >= 1 || total === 0) return stops.map((s) => [s.lng, s.lat]);
  const target = progress * total;
  const coordinates: [number, number][] = [];
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const at = day.distances[i] ?? 0;
    if (!stop) break;
    if (at <= target) {
      coordinates.push([stop.lng, stop.lat]);
      continue;
    }
    const previous = stops[i - 1];
    const before = day.distances[i - 1] ?? 0;
    if (previous) {
      const f = (target - before) / (at - before);
      coordinates.push([
        previous.lng + (stop.lng - previous.lng) * f,
        previous.lat + (stop.lat - previous.lat) * f,
      ]);
    }
    break;
  }
  return coordinates;
}
