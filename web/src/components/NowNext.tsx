import { CATEGORY_LABELS, formatTime, type PlannedStop } from '@wonderlust/engine';
import type { DayItem } from '../plan/dayView';
import type { NowAndNext } from '../plan/today';
import type { LegDay } from '../plan/trip';
import { CheckIcon, PinIcon, WalkIcon } from './icons';
import { Photo } from './Photo';
import { BUTTON, LABEL } from './styles';

type StopItem = Extract<DayItem, { kind: 'stop' }>;

interface Props {
  readonly today: NowAndNext;
  /** Minutes past midnight, for "in 20 min". */
  readonly minutes: number;
  readonly color: string;
  readonly onVisited: (stop: PlannedStop, part: LegDay) => void;
  readonly onShow: (key: string) => void;
}

/**
 * Today at a glance, for when you're out walking: where you should be now, where to go next
 * and how to get there. Ticking Been here moves the day on.
 */
export function NowNext({ today, minutes, color, onVisited, onShow }: Props) {
  if (today.done) {
    return (
      <div className="mx-4 mb-3 rounded-[18px] bg-steel p-4">
        <p className="text-lg leading-tight font-extrabold">That&apos;s today done.</p>
        <p className="mt-1 text-sm text-muted">
          Nothing else planned. Wander, or look ahead to tomorrow.
        </p>
      </div>
    );
  }
  const main = today.now ?? today.next;
  const then = today.now ? today.next : (today.later[0] ?? null);
  if (!main) return null;
  return (
    <div className="mx-4 mt-1 mb-3">
      <Hero
        item={main}
        label={today.now ? 'Now' : startsIn(main.stop.start, minutes)}
        color={color}
        onVisited={onVisited}
        onShow={onShow}
      />
      {then && (
        <button
          type="button"
          className="mt-2 flex w-full items-center gap-2 rounded-[14px] px-3 py-2 text-left text-sm transition hover:bg-steel"
          onClick={() => onShow(then.key)}
        >
          <span className={`${LABEL} text-muted`}>Then</span>
          <span className="min-w-0 flex-1 truncate font-extrabold">{then.stop.name}</span>
          <span className="shrink-0 font-semibold text-muted">{formatTime(then.stop.start)}</span>
        </button>
      )}
    </div>
  );
}

function Hero({
  item,
  label,
  color,
  onVisited,
  onShow,
}: {
  item: StopItem;
  label: string;
  color: string;
  onVisited: Props['onVisited'];
  onShow: Props['onShow'];
}) {
  const { stop, info } = item;
  const kind = info?.description?.kind ?? CATEGORY_LABELS[stop.category];
  const walk =
    stop.walkMinutesFromPrevious > 0 ? Math.max(1, Math.round(stop.walkMinutesFromPrevious)) : 0;
  return (
    <article
      aria-label={`${label}: ${stop.name}`}
      className="overflow-hidden rounded-[18px] bg-sheet shadow-[0_0_0_3px_var(--color-ink),0_5px_0_var(--color-ink)]"
    >
      <div className="flex gap-3 p-3.5">
        <div className="min-w-0 flex-1">
          <p className={`${LABEL} flex items-center gap-1.5`}>
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: color }}
            />
            {label}
          </p>
          <h3 className="mt-1 text-xl leading-tight font-extrabold">{stop.name}</h3>
          <p className="mt-0.5 text-[13px] text-muted">
            {[kind, info?.neighborhood].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[13px] font-bold">
            <span>
              {formatTime(stop.start)} – {formatTime(stop.end)}
            </span>
            {walk > 0 && (
              <span className="inline-flex items-center gap-1 text-muted">
                <WalkIcon className="h-3.5 w-3.5" /> {walk} min {stop.byBoat ? 'by boat' : 'walk'}
              </span>
            )}
          </p>
        </div>
        {info?.photo && (
          <Photo
            photo={info.photo}
            alt=""
            credit={false}
            className="h-20 w-20 shrink-0 rounded-[12px]"
          />
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t-2 border-rail px-3.5 py-2.5">
        <button type="button" className={BUTTON.primary} onClick={() => onVisited(stop, item.part)}>
          <CheckIcon className="h-3.5 w-3.5" /> Been here
        </button>
        {info && (
          <a
            className={BUTTON.outline}
            href={directionsUrl(info.lat, info.lng)}
            target="_blank"
            rel="noreferrer"
          >
            <WalkIcon className="h-3.5 w-3.5" /> Directions
          </a>
        )}
        <button type="button" className={BUTTON.quiet} onClick={() => onShow(item.key)}>
          <PinIcon className="h-3.5 w-3.5" /> Map
        </button>
      </div>
    </article>
  );
}

/** "Next · in 20 min", or the clock time when it's more than an hour off. */
function startsIn(start: number, minutes: number): string {
  const wait = start - minutes;
  if (wait <= 0) return 'Next · go now';
  if (wait < 60) return `Next · in ${wait} min`;
  return `Next · at ${formatTime(start)}`;
}

/** Walking directions in the phone's map app; only the destination is sent. */
function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lng.toFixed(5)}&travelmode=walking`;
}
