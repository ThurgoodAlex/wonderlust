import { useEffect, useRef, type RefObject } from 'react';

interface Handlers {
  /** The finger is pulling the sheet down by this many pixels. */
  readonly onPull: (dy: number) => void;
  /** The finger lifted (or the touch was cancelled): how far it pulled and how fast. */
  readonly onEnd: (dy: number, pxPerMs: number, cancelled: boolean) => void;
}

/**
 * Pull a sheet down from its scrolling content, but only when the content is already at the
 * top, so scrolling the list still works. The touch handlers are not passive, so the browser's
 * own overscroll (the iOS rubber band) never competes with the pull.
 */
export function useSheetPull(scroller: RefObject<HTMLElement | null>, handlers: Handlers) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let touch: { y0: number; t0: number; pulling: boolean } | null = null;

    const start = (e: TouchEvent) => {
      const first = e.touches[0];
      touch =
        e.touches.length === 1 && first
          ? { y0: first.clientY, t0: e.timeStamp, pulling: false }
          : null;
    };
    const move = (e: TouchEvent) => {
      const first = e.touches[0];
      if (!touch || !first) return;
      const dy = first.clientY - touch.y0;
      if (!touch.pulling) {
        // Only a downward drag that begins with the list scrolled to its top is a pull.
        if (dy > 8 && el.scrollTop <= 0) {
          touch.pulling = true;
          touch.y0 = first.clientY;
          touch.t0 = e.timeStamp;
        } else if (dy < -8 || el.scrollTop > 0) {
          touch = null;
          return;
        } else return;
      }
      e.preventDefault();
      latest.current.onPull(Math.max(0, first.clientY - touch.y0));
    };
    const end = (e: TouchEvent) => {
      const t = touch;
      touch = null;
      if (!t?.pulling) return;
      const last = e.changedTouches[0];
      const dy = last ? Math.max(0, last.clientY - t.y0) : 0;
      latest.current.onEnd(dy, dy / Math.max(1, e.timeStamp - t.t0), e.type === 'touchcancel');
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [scroller]);
}
