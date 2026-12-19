import {
  CATEGORY_LABELS,
  formatTime,
  openingTimes,
  travelerReasons,
  wikipediaUrl,
  type OpeningInterval,
  type PlannedStop,
  type RestOfDayAdjust,
  type Weekday,
} from '@wonderlust/engine';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { DayItem, DayView } from '../plan/dayView';
import type { Move } from '../plan/move';
import { freeTimeBefore } from '../plan/labels';
import type { PackInfos } from '../plan/route';
import { calendarIndex, type LegDay, type Transfer, type Trip } from '../plan/trip';
import { dayColor } from './dayColors';
import { homeLegLabel, UNNAMED_LODGING } from '../plan/lodging';
import { cityName } from '../plan/labels';
import {
  CheckIcon,
  CloseIcon,
  MoveIcon,
  HomeIcon,
  NoteIcon,
  PinIcon,
  PlayIcon,
  StarIcon,
  TrainIcon,
  WalkIcon,
} from './icons';
import { MoveChooser, MoveTray } from './MoveStop';
import { useStopDrag } from './useStopDrag';
import { Photo } from './Photo';
import { TransferCard } from './TransferCard';

interface Props {
  readonly trip: Trip;
  readonly view: DayView | null;
  readonly packs: PackInfos;
  /** Stops a re-solve added, by key. */
  readonly changed: ReadonlySet<string>;
  /** The key of the open row. */
  readonly current: string | null;
  /** The key of the stop to go to next, when the day shown is today. */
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
  readonly onPin: (part: LegDay, place: number) => void;
  readonly onRemove: (part: LegDay, place: number) => void;
  /** Move a stop to another day of its city: by dragging it, or with Move. */
  readonly onMove: (move: Move) => void;
  readonly onNote: (osmId: string, note: string) => void;
  readonly onVisited: (stop: PlannedStop, part: LegDay) => void;
  readonly onTransfer: (index: number, change: Partial<Transfer>) => void;
  /** Set where the traveler stays in a city (by leg). */
  readonly onLodging: (leg: number) => void;
}

/** Room for the time column, then the station on the day's line. */
const TIME_COLUMN = 'w-[3.6rem]';

/**
 * The day as a timeline you can read top to bottom (PRD US-005, US-010 to US-012): times, the
 * walks between stops, meals and must-sees side by side. The open row shows the place in full
 * with its actions; the map follows the open row, and tapping a station on the map opens its
 * row. A travel day runs from the morning's stops through the ride to the new city (ADR-017).
 */
export function DayTimeline(props: Props) {
  const { view, current, playing } = props;
  const list = useRef<HTMLOListElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const items = view?.items ?? [];
  const stopCount = items.filter((i) => i.kind === 'stop').length;
  const { onMove } = props;
  const drag = useStopDrag(
    ({ part, place, name }, toDay) =>
      onMove({ leg: part.leg, place, name, fromDay: part.dayIndex, toDay }),
    !props.busy,
  );

  // Keep the open row in view when it changes from elsewhere (map, Play the day, a new day).
  useEffect(() => {
    if (current === null) return;
    const row = rows.current.get(current);
    const scroller = list.current?.closest<HTMLElement>('[data-scroll]');
    if (!row || !scroller) return;
    const top = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const bottom = top + row.offsetHeight;
    if (top >= 0 && bottom <= scroller.clientHeight) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollBy({ top: top - 72, behavior: reduced ? 'auto' : 'smooth' });
  }, [current, view]);

  if (!view) return null;
  const setRef = (key: string) => (el: HTMLElement | null) => {
    if (el) rows.current.set(key, el);
    else rows.current.delete(key);
  };

  return (
    <div className="pb-6">
      {drag.dragging && <MoveTray trip={props.trip} dragging={drag.dragging} />}
      {props.shift && <ShiftNote {...props.shift} />}
      {stopCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2">
          <button
            type="button"
            aria-pressed={playing}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-extrabold whitespace-nowrap transition active:scale-95 ${
              playing ? 'bg-fresh text-ink' : 'bg-ink text-white hover:bg-ink-soft'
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
          {props.onRestOfToday && <ChangeToday busy={props.busy} onAdjust={props.onRestOfToday} />}
        </div>
      )}

      <LodgingPrompt trip={props.trip} view={view} onLodging={props.onLodging} />
      {items.length === 0 ? (
        <p className="mx-4 rounded-[14px] bg-steel p-4 text-sm font-semibold">
          Nothing open fits this day with these preferences. Try another pace or more interests.
        </p>
      ) : (
        <ol ref={list} className="relative px-2" aria-label="The day, in order">
          {items.map((item, i) => {
            const previous = items[i - 1];
            const on = item.key === current;
            if (item.kind === 'transfer') {
              return (
                <li key={item.key} className="px-2 py-2">
                  <TransferCard
                    trip={props.trip}
                    index={item.index}
                    travel={item.travel}
                    packs={props.packs}
                    on={on}
                    busy={props.busy}
                    setRef={setRef(item.key)}
                    onCurrent={() => props.onCurrent(item.key)}
                    onChange={(change) => props.onTransfer(item.index, change)}
                  />
                </li>
              );
            }
            const color = dayColor(calendarIndex(props.trip, item.part));
            const walk =
              previous?.kind === 'stop' && previous.part.leg === item.part.leg
                ? Math.max(1, Math.round(item.stop.walkMinutesFromPrevious))
                : null;
            const following = items[i + 1];
            const leg = props.trip.legs[item.part.leg];
            const lodging = leg?.lodging ?? null;
            const plan = leg?.plan?.days[item.part.dayIndex];
            const home = lodging?.name || UNNAMED_LODGING;
            const firstHere = previous?.kind !== 'stop' || previous.part.leg !== item.part.leg;
            const lastHere = following?.kind !== 'stop' || following.part.leg !== item.part.leg;
            const out = lodging && firstHere ? plan?.fromHome : undefined;
            const back = lodging && lastHere ? plan?.toHome : undefined;
            // After a train, the way out starts once the bags are dropped at the new place.
            const arrived = item.part.dayIndex === 0 && item.part.leg > 0;
            return (
              <li
                key={item.key}
                className="wl-stop-in"
                style={{ '--wl-delay': `${Math.min(i, 8) * 40}ms` } as CSSProperties}
              >
                {out && (
                  <>
                    <HomeRow
                      time={out.leave}
                      text={arrived ? `Bags dropped at ${home}` : `Set off from ${home}`}
                      color={color}
                      first
                    />
                    <Walk text={homeLegLabel(out)} transit={out.mode === 'transit'} color={color} />
                  </>
                )}
                {walk !== null && (
                  <Walk
                    text={`${walk} min ${item.stop.byBoat ? 'by boat' : 'walk'}`}
                    color={color}
                  />
                )}
                <StopRow
                  {...props}
                  item={item}
                  color={color}
                  on={on}
                  first={firstHere && !out}
                  last={lastHere && !back}
                  setRef={setRef(item.key)}
                  held={
                    drag.dragging?.part === item.part && drag.dragging.place === item.stop.place
                  }
                  onPress={(event) =>
                    drag.press(event, {
                      part: item.part,
                      place: item.stop.place,
                      name: item.stop.name,
                    })
                  }
                  wasDrag={drag.wasDrag}
                />
                {back && (
                  <>
                    <Walk
                      text={homeLegLabel(back)}
                      transit={back.mode === 'transit'}
                      color={color}
                    />
                    <HomeRow time={back.arrive} text={`Back at ${home}`} color={color} />
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** The way between two stops, or to and from the lodging, drawn on the day's line. */
function Walk({
  text,
  color,
  transit = false,
}: {
  text: string;
  color: string;
  transit?: boolean;
}) {
  return (
    <div className="flex h-6 items-stretch gap-2 text-xs font-semibold text-muted">
      <span className={`${TIME_COLUMN} shrink-0`} />
      <span className="relative w-8 shrink-0">
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2"
          style={{ background: color }}
        />
      </span>
      <span className="flex items-center gap-1.5">
        {transit ? <TrainIcon className="h-3.5 w-3.5" /> : <WalkIcon className="h-3.5 w-3.5" />}
        {text}
      </span>
    </div>
  );
}

/** Leaving the lodging in the morning, or back at it at night: an end of the day's line. */
function HomeRow(props: { time: number; text: string; color: string; first?: boolean }) {
  return (
    <div className="flex items-stretch gap-2 py-1.5">
      <span
        className={`${TIME_COLUMN} shrink-0 pt-1 text-right text-xs font-extrabold text-muted tabular-nums`}
      >
        {formatTime(Math.round(props.time))}
      </span>
      <span className="relative flex w-8 shrink-0 justify-center">
        <span
          aria-hidden="true"
          className={`absolute left-1/2 w-1.5 -translate-x-1/2 ${props.first ? 'top-3 -bottom-1.5' : '-top-1.5 bottom-[calc(100%-0.75rem)]'}`}
          style={{ background: props.color }}
        />
        <span className="relative grid h-6 w-6 place-items-center rounded-[7px] bg-ink text-fresh">
          <HomeIcon className="h-3.5 w-3.5" />
        </span>
      </span>
      <span className="flex-1 truncate pt-0.5 pr-3 text-sm font-bold">{props.text}</span>
    </div>
  );
}

/** A nudge to say where the traveler stays, for a city of this day that has no lodging yet. */
function LodgingPrompt(props: { trip: Trip; view: DayView; onLodging: (leg: number) => void }) {
  const part = props.view.day.parts.find((p) => {
    const leg = props.trip.legs[p.leg];
    return leg && !leg.lodging && leg.source !== 'demo';
  });
  if (!part) return null;
  const leg = props.trip.legs[part.leg];
  if (!leg) return null;
  return (
    <button
      type="button"
      className="mx-4 mb-2 flex w-[calc(100%-2rem)] items-center gap-2.5 rounded-[14px] bg-notice px-3 py-2.5 text-left transition hover:bg-[#ffecb0]"
      onClick={() => props.onLodging(part.leg)}
    >
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[7px] bg-ink text-fresh">
        <HomeIcon className="h-4 w-4" />
      </span>
      <span className="text-[13px] leading-snug">
        <span className="font-extrabold">Where are you staying in {cityName(leg.source)}?</span> Add
        it and each day starts and ends there.
      </span>
    </button>
  );
}

function StopRow({
  trip,
  item,
  color,
  on,
  first,
  last,
  changed,
  next,
  busy,
  setRef,
  onCurrent,
  onPin,
  onRemove,
  onNote,
  onVisited,
  onMove,
  held,
  onPress,
  wasDrag,
}: Props & {
  item: Extract<DayItem, { kind: 'stop' }>;
  color: string;
  on: boolean;
  first: boolean;
  last: boolean;
  setRef: (el: HTMLElement | null) => void;
  /** This stop is being dragged to another day. */
  held: boolean;
  onPress: (event: PointerEvent<HTMLButtonElement>) => void;
  wasDrag: () => boolean;
}) {
  const { stop, info, part, number, key } = item;
  const note = trip.notes[stop.osmId] ?? '';
  const visited = stop.osmId in trip.visited;
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const fresh = changed.has(key);
  const description = info?.description;
  const kind = description?.kind ?? CATEGORY_LABELS[stop.category];
  const meal = stop.role === 'visit' ? null : stop.role;
  const freeTime = freeTimeBefore(stop);
  const mine = trip.legs[part.leg]?.mustSees.includes(stop.place) ?? false;
  const why = travelerReasons(stop.factors, { picked: mine });
  const weekday = trip.legs[part.leg]?.plan?.days[part.dayIndex]?.weekday ?? null;

  return (
    <article
      ref={setRef}
      aria-label={`Stop ${number}: ${stop.name}`}
      aria-current={on ? 'true' : undefined}
      className={`relative rounded-[16px] transition-[background-color,box-shadow] duration-200 ${
        on ? 'bg-sheet shadow-[0_0_0_2.5px_var(--color-ink)]' : 'hover:bg-steel/50'
      } ${fresh ? 'wl-fresh' : ''} ${held ? 'opacity-40' : ''}`}
    >
      <button
        type="button"
        aria-expanded={on}
        title="Drag to another day to move it"
        className="flex w-full items-stretch gap-2 rounded-[16px] px-0 py-2 text-left select-none [-webkit-touch-callout:none]"
        onPointerDown={onPress}
        onContextMenu={(e) => {
          // A long press picks the stop up to drag; it shouldn't also open the phone's menu.
          if (
            e.nativeEvent instanceof globalThis.PointerEvent &&
            e.nativeEvent.pointerType === 'touch'
          ) {
            e.preventDefault();
          }
        }}
        onClick={() => {
          if (!wasDrag()) onCurrent(key);
        }}
      >
        <span
          className={`${TIME_COLUMN} shrink-0 pt-1.5 text-right text-xs font-extrabold tabular-nums`}
        >
          {formatTime(stop.start)}
        </span>
        <span className="relative flex w-8 shrink-0 justify-center">
          <span
            aria-hidden="true"
            className={`absolute left-1/2 w-1.5 -translate-x-1/2 ${first ? 'top-4' : '-top-2'} ${
              last && !on ? 'bottom-[calc(100%-1rem)]' : '-bottom-2'
            }`}
            style={{ background: color }}
          />
          <span
            aria-hidden="true"
            className={`relative grid h-7 w-7 place-items-center rounded-full border-[3px] border-ink text-[11px] font-black transition-colors ${
              on ? 'bg-ink text-white' : 'bg-sheet'
            }`}
            style={meal && !on ? { background: color } : undefined}
          >
            {visited ? <CheckIcon className="h-3.5 w-3.5" /> : number}
          </span>
        </span>
        <span className="min-w-0 flex-1 pr-3">
          <span className="flex items-center gap-1.5 text-[16px] leading-tight font-extrabold tracking-tight">
            <span className={on ? '' : 'truncate'}>{stop.name}</span>
            {info?.mustSee && <StarIcon className="h-4 w-4 fill-[#ffd34d] text-ink" />}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {meal && <span className="font-extrabold tracking-wide uppercase">{meal} · </span>}
            {kind}
            {info?.neighborhood ? ` · ${info.neighborhood}` : ''}
          </span>
          <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
            {next === key && <Tag tone="next">Next up</Tag>}
            {stop.pinned && <Tag>Kept</Tag>}
            {fresh && <Tag tone="fresh">New</Tag>}
            {visited && <Tag tone="done">Been here</Tag>}
            {freeTime && on && <Tag>{freeTime}</Tag>}
          </span>
        </span>
      </button>

      {on && (
        <div className="wl-rise-in pr-3 pb-3 pl-[calc(3.6rem+2.5rem+0.5rem)]">
          {info?.photo && (
            <Photo photo={info.photo} alt={stop.name} className="mb-2.5 h-32 rounded-[12px]" />
          )}
          {description?.text && (
            <p className="text-[13.5px] leading-snug">
              {description.text}{' '}
              {description.wikipediaTitle && (
                <a
                  className="text-xs font-semibold text-muted underline"
                  href={wikipediaUrl(description.wikipediaTitle)}
                  target="_blank"
                  rel="noreferrer"
                  title="Text from Wikipedia, CC BY-SA 4.0"
                >
                  Wikipedia
                </a>
              )}
            </p>
          )}
          {why.length > 0 && (
            <p className="mt-2 text-[13px] leading-snug">
              <span className="font-bold">Why it&apos;s here: </span>
              {why.join(' · ')}
            </p>
          )}
          <p className="mt-1 text-xs font-medium text-muted">
            {formatTime(stop.start)} – {formatTime(stop.end)} ·{' '}
            {hoursLine(stop, info?.hours, weekday)}
          </p>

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
              <p className="mt-2 rounded-[10px] bg-notice px-2.5 py-1.5 text-sm font-medium">
                {note}
              </p>
            )
          )}

          <div className="mt-3 flex flex-wrap gap-1.5">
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
              icon={<MoveIcon />}
              label="Move"
              active={moving}
              title="Move it to another day; you can also drag it onto one"
              disabled={busy}
              onClick={() => setMoving(!moving)}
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
          {moving && (
            <MoveChooser
              trip={trip}
              part={part}
              busy={busy}
              onMove={(toDay) => {
                setMoving(false);
                onMove({
                  leg: part.leg,
                  place: stop.place,
                  name: stop.name,
                  fromDay: part.dayIndex,
                  toDay,
                });
              }}
            />
          )}
        </div>
      )}
      {!on && note && (
        <p className="-mt-1 mb-2 ml-[calc(3.6rem+2.5rem+0.5rem)] mr-3 truncate rounded-[8px] bg-notice px-2 py-1 text-xs font-medium">
          {note}
        </p>
      )}
    </article>
  );
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** e.g. `open Saturday 10am – 6pm`, from the place's real hours where the trip has them. */
function hoursLine(
  stop: PlannedStop,
  hours: readonly OpeningInterval[] | null | undefined,
  weekday: Weekday | null,
): string {
  if (stop.hoursAssumed) return 'opening hours not listed, check before going';
  const times = hours !== undefined && weekday !== null ? openingTimes(hours, weekday) : null;
  const day = weekday === null ? '' : ` ${WEEKDAYS[weekday]}`;
  if (times === 'open all day') return `open all day${day}`;
  if (times) return `open${day} ${times}`;
  return stop.closes < 24 * 60 ? `open until ${formatTime(stop.closes)}` : 'open all day';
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
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition duration-200 ease-[var(--ease-spring)] active:scale-90 disabled:opacity-40 ${
        props.active ? 'bg-ink text-white' : 'bg-steel text-ink hover:bg-rail'
      }`}
      onClick={props.onClick}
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
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={props.busy}
        className="rounded-full bg-steel px-3.5 py-2 text-sm font-extrabold whitespace-nowrap transition hover:bg-rail active:scale-95 disabled:opacity-50"
        onClick={() => setOpen(!open)}
      >
        Change today
      </button>
      {open &&
        // A sheet over everything, in a portal so the scrolling list around it can't clip it.
        createPortal(
          <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/25 p-3 sm:items-center">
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
    </>
  );
}

/** What the last change to today did, with Undo. */
function ShiftNote(props: { text: string; onUndo: (() => void) | null; onClose: () => void }) {
  const note = useRef<HTMLDivElement>(null);
  // A change made further down the day (a moved stop) shouldn't leave its Undo out of sight.
  useEffect(() => {
    note.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [props.text]);
  return (
    <div
      ref={note}
      role="status"
      className="wl-rise-in mx-4 mb-2 flex scroll-mt-2 items-start gap-2"
    >
      <p className="flex-1 rounded-[14px] bg-ink px-3.5 py-2.5 text-xs leading-snug font-semibold text-white">
        {props.text}
      </p>
      {props.onUndo && (
        <button
          type="button"
          className="shrink-0 rounded-full bg-steel px-3.5 py-2 text-sm font-extrabold"
          onClick={props.onUndo}
        >
          Undo
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-steel"
        onClick={props.onClose}
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
