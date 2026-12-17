import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CloseIcon } from './icons';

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
  const start = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const onDown = (e: PointerEvent) => {
    start.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (start.current !== null) setPull(Math.max(0, e.clientY - start.current));
  };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (pull > 90 && onClose) onClose();
    setPull(0);
  };

  return (
    <section
      aria-label={title}
      style={pull ? { transform: `translateY(${pull}px)`, transition: 'none' } : undefined}
      className={`wl-panel-in pointer-events-auto absolute inset-x-0 ${aboveTabs ? 'bottom-16 max-h-[78dvh]' : 'bottom-0 max-h-[88dvh]'} z-40 flex flex-col rounded-t-[22px] bg-panel shadow-[0_-10px_40px_-12px_rgb(0_0_0/0.45)] sm:inset-x-auto sm:top-[84px] sm:bottom-20 sm:left-4 sm:max-h-none sm:w-[26rem] sm:rounded-[20px] sm:shadow-[0_12px_40px_-12px_rgb(0_0_0/0.5)] lg:top-16 lg:bottom-0 lg:z-20 lg:w-[420px] lg:rounded-none lg:border-r lg:border-rail lg:shadow-none ${rail ? 'lg:left-[72px]' : 'lg:left-0'}`}
    >
      <div
        aria-hidden="true"
        className={`flex h-8 shrink-0 touch-none justify-center pt-2 sm:hidden ${onClose ? '' : 'pointer-events-none'}`}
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
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}
