import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CloseIcon } from './icons';
import { useSheetPull } from './useSheetPull';

interface Props {
  readonly title: string;
  /** On desktop, whether the days rail is beside it (a trip is open). */
  readonly rail?: boolean;
  /** On a phone, whether it leaves the tab bar showing below it (one of the app's places). */
  readonly aboveTabs?: boolean;
  readonly onClose: (() => void) | null;
  readonly children: ReactNode;
}

/**
 * A panel over the map: as a sheet from the bottom on phones, floating on the left on tablets,
 * and in the day's column beside the days rail on desktop. Escape closes it.
 */
export function FloatingPanel({ title, rail = true, aboveTabs = false, onClose, children }: Props) {
  useEffect(() => {
    if (!onClose) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  // On phones the sheet can be pulled down by its handle to dismiss it.
  // The pull lives in a ref and is read at release, so a quick flick isn't lost to a stale render.
  const gesture = useRef<{ y0: number; t0: number; dy: number } | null>(null);
  const [pull, setPull] = useState(0);
  const onDown = (e: PointerEvent) => {
    gesture.current = { y0: e.clientY, t0: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    g.dy = Math.max(0, e.clientY - g.y0);
    setPull(g.dy);
  };
  const onUp = (e: PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const dy = Math.max(0, e.clientY - g.y0);
    const speed = dy / Math.max(1, e.timeStamp - g.t0);
    if (e.type === 'pointerup' && onClose && (dy > 70 || (dy > 24 && speed > 0.4))) onClose();
    setPull(0);
  };

  // Pulling down on the content while it's scrolled to the top does the same.
  const scroller = useRef<HTMLDivElement>(null);
  useSheetPull(scroller, {
    onPull: setPull,
    onEnd: (dy, speed, cancelled) => {
      if (!cancelled && onClose && (dy > 70 || (dy > 24 && speed > 0.4))) onClose();
      setPull(0);
    },
  });

  return (
    <section
      aria-label={title}
      style={pull ? { transform: `translateY(${pull}px)` } : undefined}
      className={`wl-panel-in pointer-events-auto absolute inset-x-0 ${aboveTabs ? 'bottom-16 max-h-[78dvh]' : 'bottom-0 max-h-[88dvh]'} z-40 flex flex-col rounded-t-[22px] bg-panel shadow-[0_-10px_40px_-12px_rgb(0_0_0/0.45)] sm:inset-x-auto sm:top-[84px] sm:bottom-20 sm:left-4 sm:max-h-none sm:w-[26rem] sm:rounded-[20px] sm:shadow-[0_12px_40px_-12px_rgb(0_0_0/0.5)] lg:top-16 lg:bottom-0 lg:z-20 lg:w-[420px] lg:rounded-none lg:border-r lg:border-rail lg:shadow-none ${rail ? 'lg:left-[72px]' : 'lg:left-0'}`}
    >
      <div
        aria-hidden="true"
        className={`flex h-10 shrink-0 touch-none justify-center pt-3 sm:hidden ${onClose ? '' : 'pointer-events-none'}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div className="h-1.5 w-11 rounded-full bg-rail" />
      </div>
      {onClose && (
        <button
          type="button"
          aria-label="Close"
          className="absolute top-3 right-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-sheet shadow-[0_2px_0_var(--color-rail)] transition hover:bg-steel active:scale-90"
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {children}
      </div>
    </section>
  );
}
