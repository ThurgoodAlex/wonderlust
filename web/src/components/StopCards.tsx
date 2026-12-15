import {
  formatTime,
  type DayPlan,
  type PlannedStop,
  type RestOfDayAdjust,
} from '@wonderlust/engine';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Trip } from '../plan/trip';
import type { PlaceInfo } from '../solver/protocol';
import { dayColor } from './dayColors';
import { CheckIcon, CloseIcon, NoteIcon, PinIcon, PlayIcon } from './icons';
import { LABEL } from './styles';

interface Props {
  readonly trip: Trip;
  readonly day: DayPlan | null;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  readonly changed: ReadonlySet<number>;
  /** The stop whose card is in the middle. */
  readonly current: number | null;
  /** The stop to go to next, when the trip is on today. */
  readonly next: number | null;
  readonly busy: boolean;
  readonly playing: boolean;
  readonly onPlay: () => void;
  /** Set when the day shown is today: re-plan the rest of it. */
  readonly onRestOfToday: ((adjust: RestOfDayAdjust) => void) | null;
  readonly onCurrent: (place: number) => void;
  /** Room taken on the left by an open panel, in pixels. */
  readonly left: number;
  /** Reports how tall the card tray is, so the map keeps the route above it. */
  readonly onHeight: (height: number) => void;
  readonly onPin: (place: number, dayIndex: number) => void;
  readonly onRemove: (place: number, dayIndex: number) => void;
  readonly onNote: (osmId: string, note: string) => void;
  readonly onVisited: (stop: PlannedStop, dayIndex: number) => void;
}

/**
 * The day as a row of stop cards over the map (PRD US-005, US-010 to US-012). Swipe or scroll
 * through them and the map follows; tap a station on the map and its card slides in.
 */
export function StopCards(props: Props) {
  const { day, current, playing } = props;
  const row = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<number, HTMLElement>());
  /** Until when scrolling is ours (bringing a card in), not the user's. */
  const ownScroll = useRef(0);
  const stops = day?.stops ?? [];
  const index = Math.max(
    stops.findIndex((s) => s.place === current),
    0,
  );
  const stop = stops[index];
  const tray = useRef<HTMLDivElement>(null);
  const { onHeight } = props;
  useEffect(() => {
    const el = tray.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeight, day]);

  // Bring the current card to the middle when it changes from elsewhere (map, play, day).
  useEffect(() => {
    if (current === null) return;
    const card = cards.current.get(current);
    if (!card || !row.current) return;
    ownScroll.current = performance.now() + 700;
    const target = card.offsetLeft - (row.current.clientWidth - card.clientWidth) / 2;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.current.scrollTo({ left: target, behavior: reduced ? 'auto' : 'smooth' });
  }, [current, day]);

  // When the user stops swiping, the card nearest the middle becomes current.
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScroll = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = row.current;
      if (!el || performance.now() < ownScroll.current) return;
      const middle = el.scrollLeft + el.clientWidth / 2;
      let best: number | null = null;
      let distance = Infinity;
      for (const [place, card] of cards.current) {
        const d = Math.abs(card.offsetLeft + card.clientWidth / 2 - middle);
        if (d < distance) [best, distance] = [place, d];
      }
      if (best !== null && best !== current) props.onCurrent(best);
    }, 120);
  };

  if (!day) return null;
  return (
    <div
      ref={tray}
      className="pointer-events-none absolute right-0 bottom-0 z-10 pb-[max(14px,env(safe-area-inset-bottom))] transition-[left] duration-300 ease-[var(--ease-spring)]"
      style={{ left: props.left }}
    >
      {stops.length > 0 && stop && (
        <div className="wl-rise-in pointer-events-auto mx-auto mb-2.5 flex max-w-[44rem] items-center gap-2 px-3">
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
          {props.onRestOfToday && <RestOfToday busy={props.busy} onAdjust={props.onRestOfToday} />}
          <span className="truncate rounded-full bg-sheet px-3 py-2 text-xs font-bold shadow-[0_3px_0_var(--color-rail)]">
            {index + 1} of {stops.length}
            {index > 0 &&
              ` · ${Math.max(1, Math.round(stop.walkMinutesFromPrevious))} min walk from ${index}`}
          </span>
          <span className="ml-auto hidden items-center gap-1 rounded-full bg-sheet px-3 py-2.5 shadow-[0_3px_0_var(--color-rail)] sm:flex">
            {stops.map((s, i) => (
              <button
                key={s.place}
                type="button"
                aria-label={`Stop ${i + 1}`}
                className={`h-2 rounded-full transition-all duration-300 ease-[var(--ease-spring)] ${
                  i === index ? 'w-5 bg-ink' : 'w-2 bg-rail hover:bg-muted'
                }`}
                onClick={() => props.onCurrent(s.place)}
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
          const target = stops[index + step];
          if (step && target) {
            e.preventDefault();
            props.onCurrent(target.place);
          }
        }}
      >
        {stops.length === 0 ? (
          <Card>
            <p className="text-sm font-semibold">
              Nothing open fits this day with these preferences. Try another pace or more interests.
            </p>
          </Card>
        ) : (
          stops.map((s, i) => (
            <StopCard
              key={s.place}
              {...props}
              day={day}
              stop={s}
              number={i + 1}
              on={i === index}
              delay={Math.min(i, 6) * 60}
              setRef={(el) => {
                if (el) cards.current.set(s.place, el);
                else cards.current.delete(s.place);
              }}
            />
          ))
        )}
      </div>
    </div>
  );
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
  day,
  stop,
  number,
  on,
  delay,
  places,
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
  day: DayPlan;
  stop: PlannedStop;
  number: number;
  on: boolean;
  delay: number;
  setRef: (el: HTMLElement | null) => void;
}) {
  const note = trip.notes[stop.osmId] ?? '';
  const visited = stop.osmId in trip.visited;
  const [editing, setEditing] = useState(false);
  const info = places[stop.place];
  const color = dayColor(day.dayIndex);
  const hours = info?.openingHours && info.openingHours !== 'demo' ? info.openingHours : null;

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
      } ${changed.has(stop.place) ? 'wl-fresh' : ''}`}
      style={{ '--wl-delay': `${delay}ms` } as CSSProperties}
      onClick={() => !on && onCurrent(stop.place)}
    >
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
          {stop.role === 'visit' ? stop.category : stop.role}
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
        {next === stop.place && <Tag tone="next">Next up</Tag>}
        {stop.pinned && <Tag>Kept</Tag>}
        {changed.has(stop.place) && <Tag tone="fresh">New</Tag>}
        {visited && <Tag tone="done">Been here</Tag>}
      </div>
      <p className={`mt-1.5 text-[13px] leading-snug text-ink-soft ${on ? '' : 'line-clamp-3'}`}>
        {stop.why.replace(/^Picked because: /, '')}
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
            onClick={() => onVisited(stop, day.dayIndex)}
          />
          <Action
            icon={<PinIcon />}
            label={stop.pinned ? 'Kept' : 'Keep'}
            active={stop.pinned}
            title={stop.pinned ? 'Let the planner move or drop it' : 'Keep it on this day'}
            disabled={busy}
            onClick={() => onPin(stop.place, day.dayIndex)}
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
            onClick={() => onRemove(stop.place, day.dayIndex)}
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
  readonly short: string;
  readonly label: string;
  readonly title: string;
}[] = [
  {
    adjust: 'tired',
    short: 'Tired',
    label: "I'm tired",
    title: 'Re-plan the rest of today: fewer stops, short walks',
  },
  {
    adjust: 'rain',
    short: 'Rain',
    label: "It's raining",
    title: 'Re-plan the rest of today: indoor places, short walks',
  },
];

/** "I'm tired" and "It's raining": re-plan what's left of today, on the device (PRD US-022). */
function RestOfToday(props: { busy: boolean; onAdjust: (adjust: RestOfDayAdjust) => void }) {
  return (
    <span role="group" aria-label="Re-plan the rest of today" className="flex shrink-0 gap-1.5">
      {ADJUSTS.map((a) => (
        <button
          key={a.adjust}
          type="button"
          title={a.title}
          aria-label={a.label}
          disabled={props.busy}
          className="rounded-full bg-sheet px-3 py-2 text-xs font-extrabold shadow-[0_3px_0_var(--color-rail)] transition active:translate-y-0.5 active:shadow-[0_1px_0_var(--color-rail)] disabled:opacity-50"
          onClick={() => props.onAdjust(a.adjust)}
        >
          <span className="sm:hidden">{a.short}</span>
          <span className="hidden sm:inline">{a.label}</span>
        </button>
      ))}
    </span>
  );
}
