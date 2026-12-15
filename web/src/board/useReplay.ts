import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardTrip } from './board';
import { buildReplay, replayAt, type ReplayFrame } from './replay';

export interface ReplayState {
  readonly trip: BoardTrip;
  readonly frame: ReplayFrame;
  readonly playing: boolean;
}

/** Plays one trip's replay on an animation-frame clock, honouring reduced motion. */
export function useReplay() {
  const [trip, setTrip] = useState<BoardTrip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const replay = useMemo(() => (trip ? buildReplay(trip.route) : null), [trip]);
  const elapsedRef = useRef(0);

  useEffect(() => {
    if (!replay || !playing) return;
    let last: number | null = null;
    let id = requestAnimationFrame(function tick(now) {
      elapsedRef.current += last === null ? 0 : now - last;
      last = now;
      setElapsed(elapsedRef.current);
      if (elapsedRef.current >= replay.totalMs) {
        setPlaying(false);
        return;
      }
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [replay, playing]);

  const state: ReplayState | null =
    trip && replay ? { trip, frame: replayAt(replay, elapsed), playing } : null;

  const seek = (ms: number) => {
    elapsedRef.current = ms;
    setElapsed(ms);
  };

  return {
    state,
    start: (next: BoardTrip) => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTrip(next);
      // With reduced motion, show the finished route at once instead of animating it.
      seek(reduceMotion ? buildReplay(next.route).totalMs : 0);
      setPlaying(!reduceMotion);
    },
    toggle: () => {
      if (!replay) return;
      if (!playing && elapsedRef.current >= replay.totalMs) seek(0);
      setPlaying(!playing);
    },
    stop: () => {
      setPlaying(false);
      setTrip(null);
    },
  };
}
