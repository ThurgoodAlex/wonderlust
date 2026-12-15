import { useEffect, type ReactNode } from 'react';
import { CloseIcon } from './icons';

interface Props {
  readonly title: string;
  readonly onClose: (() => void) | null;
  readonly children: ReactNode;
}

/**
 * A panel that floats over the map: on the left on wide screens, as a sheet from the bottom on
 * phones. Escape closes it.
 */
export function FloatingPanel({ title, onClose, children }: Props) {
  useEffect(() => {
    if (!onClose) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  return (
    <section
      aria-label={title}
      className="wl-panel-in pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex max-h-[88dvh] flex-col rounded-t-[22px] bg-panel shadow-[0_-10px_40px_-12px_rgb(0_0_0/0.45)] sm:inset-x-auto sm:top-[92px] sm:bottom-4 sm:left-4 sm:max-h-none sm:w-[26rem] sm:rounded-[20px] sm:shadow-[0_12px_40px_-12px_rgb(0_0_0/0.5)]"
    >
      <div className="mx-auto mt-2 h-1.5 w-11 rounded-full bg-rail sm:hidden" aria-hidden="true" />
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
