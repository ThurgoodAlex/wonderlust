import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { daySummary } from '../plan/outline';
import { DayTimeline } from './DayTimeline';
import { StarIcon } from './icons';
import { useSheetPull } from './useSheetPull';

type TimelineProps = ComponentProps<typeof DayTimeline>;

interface Props extends TimelineProps {
  readonly day: number;
  /** A sheet over the map on a phone, or the column beside it on desktop. */
  readonly variant: 'sheet' | 'column';
  /** The day's header, at the top of the column on desktop. */
  readonly header?: ReactNode;
  /** Above the timeline, scrolling with it: Now and Next on the Today tab. */
  readonly lead?: ReactNode;
  /** The whole trip as one line, shown in place of the day while it's on. */
  readonly line?: ReactNode;
  /** Switch between the day and the whole trip; unset where only the day makes sense. */
  readonly onLine?: (on: boolean) => void;
  readonly onAdjust: () => void;
  /** Reports how tall the sheet is, so the map keeps the route above it. */
  readonly onHeight?: (pixels: number) => void;
}

/**
 * The day you're looking at: a one-line summary, its must-sees, then the timeline. On a phone
 * it's a sheet over the lower part of the map that pulls up to read more; on desktop it's the
 * column beside the map.
 */
export function DayPane({
  variant,
  header,
  lead,
  line,
  onLine,
  onAdjust,
  onHeight,
  day,
  ...timeline
}: Props) {
  const { trip, view } = timeline;
  // Three resting heights: a peek (handle and day title, most of the map), short and tall.
  const [snap, setSnap] = useState<Snap>('short');
  const pane = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = pane.current;
    if (!el || !onHeight) return;
    const observer = new ResizeObserver(() => onHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeight]);
  // Dragging the handle: the sheet follows the finger, then settles on the nearest resting
  // height, allowing for a flick. A tap steps up, and from the top back down.
  const grab = useRef<{ y0: number; t0: number; h0: number } | null>(null);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // Pulling the list down from its top lowers the sheet a step, rather than bouncing the page.
  useSheetPull(scroller, {
    onPull: () => undefined,
    onEnd: (dy, speed) => {
      if (dy > 60 || (dy > 24 && speed > 0.4)) setSnap(snap === 'tall' ? 'short' : 'peek');
    },
  });
  const onGrab = (e: PointerEvent) => {
    grab.current = { y0: e.clientY, t0: e.timeStamp, h0: pane.current?.offsetHeight ?? 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDrag = (e: PointerEvent) => {
    const g = grab.current;
    if (!g || Math.abs(e.clientY - g.y0) < 6) return;
    const h = snapHeights();
    setDragHeight(Math.min(h.tall, Math.max(h.peek, g.h0 - (e.clientY - g.y0))));
  };
  const onRelease = (e: PointerEvent) => {
    const g = grab.current;
    grab.current = null;
    setDragHeight(null);
    if (!g || e.type === 'pointercancel') return;
    const dy = e.clientY - g.y0;
    if (Math.abs(dy) < 6) {
      setSnap(snap === 'short' ? 'tall' : snap === 'peek' ? 'short' : 'short');
      return;
    }
    const speed = dy / Math.max(1, e.timeStamp - g.t0);
    setSnap(nearestSnap(g.h0 - dy - speed * 120));
  };

  const mustSees = (view?.items ?? []).flatMap((item) =>
    item.kind === 'stop' && item.info?.mustSee ? [item] : [],
  );
  const sheet = variant === 'sheet';
  return (
    <section
      ref={pane}
      style={dragHeight !== null ? { height: dragHeight, transition: 'none' } : undefined}
      aria-label="The day"
      className={
        sheet
          ? `wl-sheet-in pointer-events-auto absolute inset-x-0 bottom-16 z-10 flex flex-col rounded-t-[22px] bg-sheet shadow-[0_-8px_28px_-12px_rgb(0_0_0/0.45)] transition-[height] duration-300 ease-[var(--ease-spring)] lg:hidden ${
              SNAP_CLASS[snap]
            }`
          : 'pointer-events-auto absolute top-16 bottom-0 left-[72px] z-10 hidden w-[420px] flex-col border-r border-rail bg-sheet lg:flex'
      }
    >
      {sheet && (
        <button
          type="button"
          aria-label={snap === 'tall' ? 'Show more map' : 'Show more of the day'}
          aria-expanded={snap === 'tall'}
          className="mx-auto flex h-10 w-full shrink-0 touch-none items-center justify-center"
          onPointerDown={onGrab}
          onPointerMove={onDrag}
          onPointerUp={onRelease}
          onPointerCancel={onRelease}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSnap(snap === 'short' ? 'tall' : 'short');
            }
          }}
        >
          <span aria-hidden="true" className="h-1.5 w-11 rounded-full bg-rail" />
        </button>
      )}
      {header}
      <div className={`shrink-0 px-4 ${sheet ? 'pb-2' : 'pt-2 pb-3'}`}>
        {onLine && <ViewSwitch line={Boolean(line)} onLine={onLine} />}
        <div className={`flex items-baseline justify-between gap-3 ${line ? 'hidden' : ''}`}>
          <p className="text-[13px] font-bold">{daySummary(trip, day)}</p>
          <button
            type="button"
            className="shrink-0 text-[13px] font-extrabold underline decoration-2 underline-offset-2"
            onClick={onAdjust}
          >
            Adjust
          </button>
        </div>
        {!line && mustSees.length > 0 && (
          <div className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {mustSees.map((m) => (
              <button
                key={m.key}
                type="button"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#fff1b8] py-1 pr-2.5 pl-1.5 text-xs font-extrabold whitespace-nowrap transition hover:bg-[#ffe27a]"
                onClick={() => timeline.onCurrent(m.key)}
              >
                <StarIcon className="h-3.5 w-3.5 fill-[#ffd34d]" />
                {m.stop.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div ref={scroller} data-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {line ?? (
          <>
            {lead}
            <DayTimeline {...timeline} />
          </>
        )}
      </div>
    </section>
  );
}

type Snap = 'peek' | 'short' | 'tall';

/** Peek leaves the handle and the day's title; the others match these classes. */
const PEEK_PX = 148;
const SNAP_CLASS: Record<Snap, string> = {
  peek: 'h-[148px]',
  short: 'h-[48dvh]',
  tall: 'h-[calc(100dvh-9rem)]',
};

function snapHeights() {
  return { peek: PEEK_PX, short: window.innerHeight * 0.48, tall: window.innerHeight - 144 };
}

/** The resting height nearest to a height the sheet is heading for. */
function nearestSnap(height: number): Snap {
  const h = snapHeights();
  const order: Snap[] = ['peek', 'short', 'tall'];
  return order.reduce((best, k) =>
    Math.abs(h[k] - height) < Math.abs(h[best] - height) ? k : best,
  );
}

/** Day, or the whole trip as one line. */
function ViewSwitch({ line, onLine }: { line: boolean; onLine: (on: boolean) => void }) {
  const options = [
    { on: false, label: 'This day' },
    { on: true, label: 'Whole trip' },
  ];
  return (
    <div role="group" aria-label="Show" className="mb-2 flex gap-1 rounded-full bg-steel p-1">
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          aria-pressed={line === o.on}
          className={`flex-1 rounded-full px-3 py-1 text-[13px] transition ${
            line === o.on
              ? 'bg-sheet font-extrabold shadow-[0_1px_0_var(--color-rail)]'
              : 'font-bold text-ink-soft hover:text-ink'
          }`}
          onClick={() => onLine(o.on)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
