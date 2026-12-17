import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { LegDay } from '../plan/trip';

/** A press this long without moving picks a stop up on a touch screen; shorter is a tap or scroll. */
const LONG_PRESS_MS = 350;
/** A mouse picks a stop up once it moves this far while pressed; less is a click. */
const DRAG_START_PX = 6;
/** A finger that moves this far before the long press is scrolling the list. */
const SCROLL_PX = 8;

/** The stop being dragged: what to move, and where the pointer is. */
export interface Dragging {
  readonly part: LegDay;
  readonly place: number;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  /** The day (of the stop's city) under the pointer, if any. */
  readonly over: number | null;
}

type Picked = Omit<Dragging, 'x' | 'y' | 'over'>;

/**
 * Drag a stop onto another day: press and move with a mouse, or long-press then move on a
 * phone. While a stop is held, `MoveTray` shows the days it can go to; dropping on one calls
 * `onDrop`. Rows call `press` on pointer down, and skip their click when `wasDrag()` says the
 * click ended a drag.
 */
export function useStopDrag(onDrop: (picked: Picked, toDay: number) => void, enabled: boolean) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const live = useRef<Dragging | null>(null);
  const dropped = useRef(false);
  const cleanup = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  }, [onDrop]);

  const set = (next: Dragging | null) => {
    live.current = next;
    setDragging(next);
  };

  const press = useCallback(
    (event: PointerEvent, picked: Picked) => {
      if (!enabled || event.button !== 0) return;
      cleanup.current?.();
      const touch = event.pointerType === 'touch';
      const startX = event.clientX;
      const startY = event.clientY;
      let timer: number | undefined;

      const begin = (x: number, y: number) => {
        set({ ...picked, x, y, over: dayUnder(x, y) });
        if (touch) navigator.vibrate?.(10);
      };
      const move = (e: globalThis.PointerEvent) => {
        const far = Math.hypot(e.clientX - startX, e.clientY - startY);
        if (!live.current) {
          if (touch && far > SCROLL_PX) end();
          else if (!touch && far > DRAG_START_PX) begin(e.clientX, e.clientY);
          return;
        }
        set({ ...live.current, x: e.clientX, y: e.clientY, over: dayUnder(e.clientX, e.clientY) });
      };
      const up = () => {
        const held = live.current;
        if (held) {
          // The click that may follow this pointer up ends the drag; it doesn't open the row.
          dropped.current = true;
          window.setTimeout(() => (dropped.current = false), 0);
          if (held.over !== null) drop.current(held, held.over);
        }
        end();
      };
      // Once a stop is held, the finger drags it rather than scrolling the page.
      const holdScroll = (e: TouchEvent) => {
        if (live.current) e.preventDefault();
      };
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') end();
      };
      const end = () => {
        window.clearTimeout(timer);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', end);
        window.removeEventListener('touchmove', holdScroll);
        window.removeEventListener('keydown', key);
        cleanup.current = null;
        set(null);
      };
      if (touch) timer = window.setTimeout(() => begin(startX, startY), LONG_PRESS_MS);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', end);
      window.addEventListener('touchmove', holdScroll, { passive: false });
      window.addEventListener('keydown', key);
      cleanup.current = end;
    },
    [enabled],
  );

  useEffect(() => () => cleanup.current?.(), []);

  /** True once, for the click that ends a drag, so the row doesn't also open. */
  const wasDrag = () => {
    const was = dropped.current;
    dropped.current = false;
    return was;
  };

  return { dragging, press, wasDrag };
}

function dayUnder(x: number, y: number): number | null {
  const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-day]');
  const day = target?.dataset.dropDay;
  return day === undefined ? null : Number(day);
}
