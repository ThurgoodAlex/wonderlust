import {
  CATEGORY_LABELS,
  formatTime,
  wikipediaUrl,
  type PlannedStop,
  type RestOfDayAdjust,
} from '@wonderlust/engine';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DayItem, DayView } from '../plan/dayView';
import type { PackInfos } from '../plan/route';
import { calendarIndex, type LegDay, type Transfer, type Trip } from '../plan/trip';
import { dayColor } from './dayColors';
import { CheckIcon, CloseIcon, NoteIcon, PinIcon, PlayIcon } from './icons';
import { LABEL } from './styles';
import { TransferCard } from './TransferCard';
import { Photo } from './Photo';
import { freeTimeBefore } from '../plan/labels';

interface Props {
  readonly trip: Trip;
  readonly view: DayView | null;
  readonly packs: PackInfos;
  /** Stops a re-solve added, by key. */
  readonly changed: ReadonlySet<string>;
  /** The key of the card in the middle. */
  readonly current: string | null;
  /** The key of the stop to go to next, when the trip is on today. */
  readonly next: string | null;
  readonly busy: boolean;
  readonly playing: boolean;
  readonly onPlay: () => void;
  /** Set when the day shown is today: re-plan the rest of it. */
  readonly onRestOfToday: ((adjust: RestOfDayAdjust) => void) | null;
  /** What the last change to today did; Undo is null when there's nothing to undo. */
  readonly shift: {
    readonly text: string;
    readonly onUndo: (() => void) | null;
    readonly onClose: () => void;
  } | null;
  readonly onCurrent: (key: string) => void;
  /** Room taken on the left by an open panel, in pixels. */
  readonly left: number;
  /** Reports how tall the card tray is, so the map keeps the route above it. */
  readonly onHeight: (height: number) => void;
  readonly onPin: (part: LegDay, place: number) => void;
  readonly onRemove: (part: LegDay, place: number) => void;
  readonly onNote: (osmId: string, note: string) => void;
  readonly onVisited: (stop: PlannedStop, part: LegDay) => void;
  readonly onTransfer: (index: number, change: Partial<Transfer>) => void;
}

/**
 * The day as a row of cards over the map (PRD US-005, US-010 to US-012). Swipe or scroll
 * through them and the map follows; tap a station on the map and its card slides in. A travel
 * day's row runs from the morning's stops through the ride to the new city's stops (ADR-017).
 */
export function StopCards(props: Props) {
  const { view, current, playing } = props;
  const row = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  /** Until when scrolling is ours (bringing a card in), not the user's. */
  const ownScroll = useRef(0);
  const items = view?.items ?? [];
  const stopCount = items.filter((i) => i.kind === 'stop').length;
  const index = Math.max(
    items.findIndex((s) => s.key === current),
    0,
  );
  const item = items[index];
  const tray = useRef<HTMLDivElement>(null);
  const { onHeight } = props;
  useEffect(() => {
    const el = tray.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeight, view]);

  // Bring the current card to the middle when it changes from elsewhere (map, play, day).
  useEffect(() => {
    if (current === null) return;
    const card = cards.current.get(current);
    if (!card || !row.current) return;
    ownScroll.current = performance.now() + 700;
    const target = card.offsetLeft - (row.current.clientWidth - card.clientWidth) / 2;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.current.scrollTo({ left: target, behavior: reduced ? 'auto' : 'smooth' });
  }, [current, view]);

  // When the user stops swiping, the card nearest the middle becomes current.
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScroll = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = row.current;
      if (!el || performance.now() < ownScroll.current) return;
      const middle = el.scrollLeft + el.clientWidth / 2;
      let best: string | null = null;
      let distance = Infinity;
      for (const [key, card] of cards.current) {
        const d = Math.abs(card.offsetLeft + card.clientWidth / 2 - middle);
        if (d < distance) [best, distance] = [key, d];
      }
      if (best !== null && best !== current) props.onCurrent(best);
    }, 120);
  };

  if (!view) return null;
  const setRef = (key: string) => (el: HTMLElement | null) => {
    if (el) cards.current.set(key, el);
    else cards.current.delete(key);
  };
  return (
    <div
      ref={tray}
      className="pointer-events-none absolute right-0 bottom-0 z-10 pb-[max(14px,env(safe-area-inset-bottom))] transition-[left] duration-300 ease-[var(--ease-spring)]"
      style={{ left: props.left }}
    >
      {props.shift && <ShiftNote {...props.shift} />}
      {items.length > 0 && item && (
        <div className="wl-rise-in pointer-events-auto mx-auto mb-2.5 flex max-w-[44rem] items-center gap-2 px-3">
          {stopCount > 0 && (
            <button
              type="button"
              aria-pressed={playing}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-extrabold whitespace-nowrap shadow-[0_3px_0_#000] transition active:translate-y-0.5 active:shadow-[0_1px_0_#000] ${
                playing ? 'bg-fresh text-ink' : 'bg-ink text-white'
              }`}
              onClick={props.onPlay}
            >
              {playing ? (
                <span className="flex gap-0.5" aria-hidden="true">
                  <span className="h-3 w-1 rounded-sm bg-current" />
                  <span className="h-3 w-1 rounded-sm bg-current" />
                </span>
              ) : (
                <PlayIcon className="h-3.5 w-3.5" />
              )}
              {playing ? 'Pause' : 'Play the day'}
            </button>
          )}
          {props.onRestOfToday && <ChangeToday busy={props.busy} onAdjust={props.onRestOfToday} />}
          <span className="truncate rounded-full bg-sheet px-3 py-2 text-xs font-bold shadow-[0_3px_0_var(--color-rail)]">
            {position(items, index)}
          </span>
          <span className="ml-auto hidden items-center gap-1 rounded-full bg-sheet px-3 py-2.5 shadow-[0_3px_0_var(--color-rail)] sm:flex">
            {items.map((s, i) => (
              <button
                key={s.key}
                type="button"
                aria-label={s.kind === 'stop' ? `Stop ${s.number}` : 'The ride'}
                className={`h-2 rounded-full transition-all duration-300 ease-[var(--ease-spring)] ${
                  i === index
                    ? 'w-5 bg-ink'
                    : s.kind === 'transfer'
                      ? 'w-3 bg-muted'
                      : 'w-2 bg-rail hover:bg-muted'
                }`}
                onClick={() => props.onCurrent(s.key)}
              />
            ))}
          </span>
        </div>
      )}

      <div
        ref={row}
        className="pointer-events-auto flex snap-x snap-mandatory gap-3 overflow-x-auto px-[calc(50%-min(170px,42vw))] pt-2 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={onScroll}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          const target = items[index + step];
          if (step && target) {
            e.preventDefault();
            props.onCurrent(target.key);
          }
        }}
      >
        {items.length === 0 ? (
          <Card>
            <p className="text-sm font-semibold">
              Nothing open fits this day with these preferences. Try another pace or more interests.
            </p>
          </Card>
        ) : (
          items.map((it, i) =>
            it.kind === 'transfer' ? (
              <TransferCard
                key={it.key}
                trip={props.trip}
                index={it.index}
                travel={it.travel}
                packs={props.packs}
                on={i === index}
                busy={props.busy}
                setRef={setRef(it.key)}
                onCurrent={() => props.onCurrent(it.key)}
                onChange={(change) => props.onTransfer(it.index, change)}
              />
            ) : (
              <StopCard
                key={it.key}
                {...props}
                item={it}
                on={i === index}
                delay={Math.min(i, 6) * 60}
                setRef={setRef(it.key)}
              />
            ),
          )
        )}
      </div>
    </div>
  );
}

/** e.g. `3 of 5 · 9 min walk from 2`, or `The ride`. */
function position(items: readonly DayItem[], index: number): string {
  const item = items[index];
  const stops = items.filter((i) => i.kind === 'stop').length;
  if (!item) return '';
  if (item.kind === 'transfer') return stops ? `The ride · ${stops} stops today` : 'Travel day';
  const walk =
    item.number > 1 && items[index - 1]?.kind === 'stop'
      ? ` · ${Math.max(1, Math.round(item.stop.walkMinutesFromPrevious))} min walk from ${item.number - 1}`
      : '';
  return `${item.number} of ${stops}${walk}`;
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="w-[min(340px,84vw)] shrink-0 snap-center rounded-[20px] bg-sheet p-4 shadow-[0_4px_0_var(--color-rail),0_14px_30px_-14px_rgb(0_0_0/0.5)]">
      {children}
    </div>
  );
}

function StopCard({
  trip,
  item,
  on,
  delay,
  changed,
  next,
  busy,
  setRef,
  onCurrent,
  onPin,
  onRemove,
  onNote,
  onVisited,
}: Props & {
  item: Extract<DayItem, { kind: 'stop' }>;
  on: boolean;
  delay: number;
  setRef: (el: HTMLElement | null) => void;
}) {
  const { stop, info, part, number, key } = item;
  const note = trip.notes[stop.osmId] ?? '';
  const visited = stop.osmId in trip.visited;
  const [editing, setEditing] = useState(false);
  const color = dayColor(calendarIndex(trip, part));
  const hours = info?.openingHours && info.openingHours !== 'demo' ? info.openingHours : null;
  const fresh = changed.has(key);
  const description = info?.description;
  const kind = description?.kind ?? CATEGORY_LABELS[stop.category];
  const why = stop.why.replace(/^Picked because: /, '');
  const freeTime = freeTimeBefore(stop);

  return (
    <article
      ref={setRef}
      aria-label={`Stop ${number}: ${stop.name}`}
      aria-current={on ? 'true' : undefined}
      tabIndex={on ? 0 : -1}
      className={`wl-card-in relative flex w-[min(340px,84vw)] shrink-0 snap-center flex-col rounded-[20px] bg-sheet p-4 transition-[transform,box-shadow] duration-300 ease-[var(--ease-spring)] ${
        on
          ? '-translate-y-1.5 shadow-[0_0_0_3px_var(--color-ink),0_6px_0_var(--color-ink),0_18px_34px_-14px_rgb(0_0_0/0.55)]'
          : 'cursor-pointer shadow-[0_4px_0_var(--color-rail),0_14px_30px_-16px_rgb(0_0_0/0.45)]'
      } ${fresh ? 'wl-fresh' : ''}`}
      style={{ '--wl-delay': `${delay}ms` } as CSSProperties}
      onClick={() => !on && onCurrent(key)}
    >
      {info?.photo && (
        <Photo
          photo={info.photo}
          alt={stop.name}
          className="-mx-4 -mt-4 mb-3 h-28 rounded-t-[20px]"
        />
      )}
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-[3.5px] border-ink text-xs font-black transition-colors ${
            on ? 'bg-ink text-white' : 'bg-sheet'
          }`}
          style={stop.role !== 'visit' && !on ? { background: color } : undefined}
        >
          {visited ? <CheckIcon className="h-3.5 w-3.5" /> : number}
        </span>
        <span className={`${LABEL} truncate text-muted`}>
          {stop.role === 'visit' ? kind : `${stop.role} · ${kind}`}
          {info?.neighborhood ? ` · ${info.neighborhood}` : ''}
        </span>
        <span className="ml-auto text-right leading-none tabular-nums">
          <span className="block text-[17px] font-extrabold">{formatTime(stop.start)}</span>
          <span className="text-[11px] font-semibold text-muted">to {formatTime(stop.end)}</span>
        </span>
      </div>

      <h3 className="mt-2 text-[19px] leading-tight font-extrabold tracking-tight [font-stretch:94%]">
        {stop.name}
      </h3>
      <div className="mt-1 flex flex-wrap gap-1">
        {next === key && <Tag tone="next">Next up</Tag>}
        {info?.mustSee && (
          <Tag tone="star">
            {trip.legs[part.leg]?.mustSees.includes(stop.place) ? '★ Your must-see' : '★ Must-see'}
          </Tag>
        )}
        {stop.pinned && <Tag>Kept</Tag>}
        {fresh && <Tag tone="fresh">New</Tag>}
        {visited && <Tag tone="done">Been here</Tag>}
        {freeTime && <Tag>{freeTime}</Tag>}
      </div>
      {description?.text && (
        <p className={`mt-1.5 text-[13.5px] leading-snug ${on ? '' : 'line-clamp-2'}`}>
          {description.text}
          {on && description.wikipediaTitle && (
            <>
              {' '}
              <a
                className="text-xs font-semibold text-muted underline"
                href={wikipediaUrl(description.wikipediaTitle)}
                target="_blank"
                rel="noreferrer"
                title="Text from Wikipedia, CC BY-SA 4.0"
              >
                Wikipedia
              </a>
            </>
          )}
        </p>
      )}
      <p className={`mt-1.5 text-[12.5px] leading-snug text-ink-soft ${on ? '' : 'line-clamp-2'}`}>
        {why !== stop.why && <span className="font-bold">Why: </span>}
        {why}
      </p>
      {on && hours && <p className="mt-1 text-xs font-medium text-muted">{hours}</p>}

      {editing ? (
        <textarea
          autoFocus
          className="mt-2 block w-full rounded-[10px] border-2 border-ink p-2 text-sm"
          rows={2}
          placeholder="Your note, saved on this device"
          defaultValue={note}
          onBlur={(e) => {
            onNote(stop.osmId, e.target.value);
            setEditing(false);
          }}
        />
      ) : (
        note && (
          <p className="mt-2 rounded-[10px] bg-notice px-2.5 py-1.5 text-sm font-medium">{note}</p>
        )
      )}

      {on && (
        <div className="wl-rise-in mt-3 flex flex-wrap gap-1.5">
          <Action
            icon={<CheckIcon />}
            label="Been here"
            active={visited}
            title={visited ? 'Take it off your travel board' : 'Add it to your travel board'}
            onClick={() => onVisited(stop, part)}
          />
          <Action
            icon={<PinIcon />}
            label={stop.pinned ? 'Kept' : 'Keep'}
            active={stop.pinned}
            title={stop.pinned ? 'Let the planner move or drop it' : 'Keep it on this day'}
            disabled={busy}
            onClick={() => onPin(part, stop.place)}
          />
          <Action
            icon={<NoteIcon />}
            label="Note"
            title="Notes are saved on this device"
            onClick={() => setEditing(true)}
          />
          <Action
            icon={<CloseIcon />}
            label="Not for me"
            title="Never plan this place; re-plan the rest of the day"
            disabled={busy}
            onClick={() => onRemove(part, stop.place)}
          />
        </div>
      )}
    </article>
  );
}

const TAG_TONES = {
  plain: 'bg-steel text-ink',
  next: 'bg-ink text-white',
  fresh: 'bg-fresh text-ink',
  done: 'bg-[#d9f2e3] text-[#00653d]',
  star: 'bg-[#ffe27a] text-ink',
} as const;

function Tag({ tone = 'plain', children }: { tone?: keyof typeof TAG_TONES; children: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TAG_TONES[tone]}`}>
      {children}
    </span>
  );
}

function Action(props: {
  icon: ReactNode;
  label: string;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={props.title}
      disabled={props.disabled}
      aria-pressed={props.active}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition duration-200 ease-[var(--ease-spring)] active:scale-90 disabled:opacity-40 ${
        props.active ? 'bg-ink text-white' : 'bg-steel text-ink hover:bg-rail'
      }`}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

const ADJUSTS: readonly {
  readonly adjust: RestOfDayAdjust;
  readonly label: string;
  readonly detail: string;
}[] = [
  {
    adjust: 'late',
    label: 'Running late',
    detail: 'Push the rest back 30 min; drop what no longer fits',
  },
  { adjust: 'more', label: 'More time', detail: 'A faster pace today: keep every stop, add more' },
  { adjust: 'hungry', label: 'Hungry now', detail: 'The meal that’s due, or a snack, next' },
  { adjust: 'coffee', label: 'Coffee break', detail: 'A café a short walk away, next' },
  { adjust: 'tired', label: 'I’m tired', detail: 'Fewer stops and short walks; dinner stays' },
  { adjust: 'rain', label: 'It’s raining', detail: 'Indoor places only, short walks' },
  { adjust: 'here', label: 'From where I am', detail: 'Use your location as the starting point' },
];

/**
 * "Change today": re-plan what's left of today for how it's going (PRD US-022). Everything runs
 * on the device, so it works with no signal.
 */
function ChangeToday(props: { busy: boolean; onAdjust: (adjust: RestOfDayAdjust) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={props.busy}
        className="rounded-full bg-sheet px-3.5 py-2 text-sm font-extrabold whitespace-nowrap shadow-[0_3px_0_var(--color-rail)] transition active:translate-y-0.5 active:shadow-[0_1px_0_var(--color-rail)] disabled:opacity-50"
        onClick={() => setOpen(!open)}
      >
        Change today
      </button>
      {open &&
        // A sheet over the cards, not a dropdown: the day row sits low and the top bar high,
        // so there's no room between them on a phone. In a portal, because the animated row
        // around the button would otherwise contain a fixed element.
        createPortal(
          <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/25 p-3">
            <button
              type="button"
              aria-label="Close"
              className="absolute inset-0 cursor-default"
              onClick={() => setOpen(false)}
            />
            <div
              role="menu"
              aria-label="Change the rest of today"
              className="wl-rise-in relative w-full max-w-md rounded-[22px] bg-sheet p-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_4px_0_var(--color-rail),0_12px_30px_-14px_rgb(0_0_0/0.45)]"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
            >
              <p className="px-1 pb-2 text-sm font-extrabold">Change the rest of today</p>
              <div className="grid grid-cols-2 gap-2">
                {ADJUSTS.map((a) => (
                  <button
                    key={a.adjust}
                    type="button"
                    role="menuitem"
                    className="rounded-[14px] bg-steel px-3 py-2 text-left transition hover:bg-rail focus:bg-rail active:scale-95"
                    onClick={() => {
                      setOpen(false);
                      props.onAdjust(a.adjust);
                    }}
                  >
                    <span className="block text-sm font-extrabold">{a.label}</span>
                    <span className="block text-[11px] leading-tight font-semibold text-muted">
                      {a.detail}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}

/** What the last change to today did, with Undo. */
function ShiftNote(props: { text: string; onUndo: (() => void) | null; onClose: () => void }) {
  return (
    <div
      role="status"
      className="wl-rise-in pointer-events-auto mx-auto mb-2 flex max-w-[44rem] items-start gap-2 px-3"
    >
      <p className="flex-1 rounded-[14px] bg-ink px-3.5 py-2.5 text-xs leading-snug font-semibold text-white shadow-[0_3px_0_#000]">
        {props.text}
      </p>
      {props.onUndo && (
        <button
          type="button"
          className="shrink-0 rounded-full bg-sheet px-3.5 py-2 text-sm font-extrabold shadow-[0_3px_0_var(--color-rail)]"
          onClick={props.onUndo}
        >
          Undo
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sheet shadow-[0_3px_0_var(--color-rail)]"
        onClick={props.onClose}
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
