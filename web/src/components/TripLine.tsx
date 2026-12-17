import { CATEGORY_LABELS, formatTime } from '@wonderlust/engine';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { cityName, nightsLabel, rideLength } from '../plan/labels';
import { lineRowAt, tripLine, type LineRow } from '../plan/line';
import { dayHeading, daySummary } from '../plan/outline';
import type { PackInfos } from '../plan/route';
import type { Trip } from '../plan/trip';
import { dayColor } from './dayColors';
import { CheckIcon, HomeIcon, StarIcon, TrainIcon } from './icons';
import { DayBadge } from './ui';

interface Props {
  readonly trip: Trip;
  readonly packs: PackInfos;
  /** The day the map shows, and its open row. */
  readonly day: number;
  readonly current: string | null;
  readonly today: number | null;
  /**
   * The row at the top of the line changed as you scrolled: the map follows it. `riding` while
   * that row is a ride between cities, for the map to show the whole route.
   */
  readonly onFollow: (day: number, key: string | null, riding: boolean) => void;
  /** Open a day (and one of its rows) in the day view. */
  readonly onOpen: (day: number, key: string | null) => void;
}

/** Below the top of the scroller by this much, a row counts as the one being read. */
const READ_LINE = 24;
/** About how long a smooth scroll to a row takes. */
const STEER_MS = 700;

/**
 * The whole trip as one transit line, top to bottom: each city a big station, each day a stop
 * with its own colour, each place a small one, and the rides between cities as dashed track.
 * The map follows whatever is at the top as you scroll; tapping a row opens it in the day view.
 */
export function TripLine(props: Props) {
  const { trip, packs, day, current, onFollow } = props;
  const rows = useMemo(() => tripLine(trip, packs), [trip, packs]);
  const list = useRef<HTMLOListElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  /** What the line last told the map, so the map's own changes can be told apart. */
  const followed = useRef<string | null>(null);
  /** While the line scrolls itself to a row, the rows it passes don't move the map. */
  const steering = useRef(0);

  const followKey = (row: LineRow, i: number): string | null => {
    if (row.kind === 'stop' || row.kind === 'ride') return row.key;
    // A new city's station mid travel day: show its first stop, so the map is in that city.
    const next = rows[i + 1];
    return row.kind === 'city' && next?.kind === 'stop' && next.day === row.day ? next.key : null;
  };

  const scrollTo = (key: string, smooth: boolean) => {
    const element = elements.current.get(key);
    const scroller = list.current?.closest<HTMLElement>('[data-scroll]');
    if (!element || !scroller) return;
    const top = element.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    steering.current = performance.now() + STEER_MS;
    scroller.scrollBy({ top: top - 8, behavior: smooth && !reduced ? 'smooth' : 'auto' });
  };

  // Open on the day being looked at.
  useLayoutEffect(() => {
    const row = lineRowAt(rows, day, current);
    if (!row) return;
    followed.current = `${row.day}|${current}`;
    scrollTo(row.key, false);
    // Only when the line first opens; after that it scrolls itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A day or stop picked elsewhere (the map, the days rail): bring it up the line.
  useEffect(() => {
    if (followed.current === `${day}|${current}`) return;
    followed.current = `${day}|${current}`;
    const row = lineRowAt(rows, day, current);
    if (row) scrollTo(row.key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, current]);

  // Scrolling: the row at the top is the one the map shows.
  useEffect(() => {
    const scroller = list.current?.closest<HTMLElement>('[data-scroll]');
    if (!scroller) return;
    let frame = 0;
    let later = 0;
    const read = () => {
      frame = 0;
      const wait = steering.current - performance.now();
      if (wait > 0) {
        // Read once it has arrived, in case the traveler took over the scroll on the way.
        clearTimeout(later);
        later = window.setTimeout(read, wait + 50);
        return;
      }
      const top = scroller.getBoundingClientRect().top + READ_LINE;
      const index = rows.findIndex((r) => {
        const element = elements.current.get(r.key);
        return element ? element.getBoundingClientRect().bottom > top : false;
      });
      const row = rows[index];
      if (!row) return;
      const key = followKey(row, index);
      const id = `${row.day}|${key}`;
      if (followed.current === id) return;
      followed.current = id;
      onFollow(row.day, key, row.kind === 'ride');
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, onFollow]);

  const setRef = (key: string) => (element: HTMLElement | null) => {
    if (element) elements.current.set(key, element);
    else elements.current.delete(key);
  };
  const multi = trip.legs.length > 1;

  return (
    // Room at the end, so the last day can scroll up to the top too.
    <ol ref={list} aria-label="The whole trip, in order" className="px-2 pt-1 pb-[45dvh]">
      {rows.map((row, i) => {
        const color = dayColor(row.day);
        const on = row.day === day && (row.key === current || (row.kind === 'day' && !current));
        const isFirst = i === 0;
        const isLast = i === rows.length - 1;
        if (row.kind === 'city') {
          const leg = trip.legs[row.leg];
          if (!leg) return null;
          const staying = leg.lodging ? `Staying at ${leg.lodging.name || 'your place'}` : null;
          return (
            <li key={row.key} ref={setRef(row.key)}>
              <Row color={color} first={isFirst} last={isLast} dashedAbove={row.leg > 0}>
                <span className="relative h-6 w-6 rounded-full border-[5px] border-ink bg-sheet" />
                <span className="min-w-0 flex-1 py-2 pr-3">
                  <span className="block text-[22px] leading-tight font-black tracking-tight">
                    {cityName(leg.source)}
                  </span>
                  <span className="flex items-center gap-1 truncate text-xs font-semibold text-muted">
                    {multi && nightsLabel(leg.days)}
                    {multi && staying && ' · '}
                    {staying && (
                      <>
                        <HomeIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{staying}</span>
                      </>
                    )}
                  </span>
                </span>
              </Row>
            </li>
          );
        }
        if (row.kind === 'day') {
          const heading = dayHeading(trip, row.day);
          return (
            <li key={row.key} ref={setRef(row.key)} className="pt-1">
              <button
                type="button"
                aria-current={on ? 'true' : undefined}
                className={`w-full rounded-[14px] text-left transition ${on ? 'bg-steel' : 'hover:bg-steel/60'}`}
                onClick={() => props.onOpen(row.day, null)}
              >
                <Row color={color} first={isFirst} last={isLast}>
                  <DayBadge dayIndex={row.day} size="lg" />
                  <span className="min-w-0 flex-1 py-2 pr-3">
                    <span className="block text-[17px] leading-tight font-black tracking-tight">
                      {heading.short} · Day {row.day + 1}
                      {props.today === row.day && ' · Today'}
                    </span>
                    <span className="block truncate text-xs font-semibold text-muted">
                      {daySummary(trip, row.day)}
                    </span>
                  </span>
                </Row>
              </button>
            </li>
          );
        }
        if (row.kind === 'ride') {
          const transfer = trip.transfers[row.item.index];
          const to = trip.legs[row.item.index + 1];
          const times = row.item.travel?.times;
          return (
            <li key={row.key} ref={setRef(row.key)} className="py-1">
              <button
                type="button"
                aria-current={on ? 'true' : undefined}
                className="w-full text-left"
                onClick={() => props.onOpen(row.day, row.key)}
              >
                <Row color={color} dashed>
                  <span className="relative grid h-8 w-8 place-items-center rounded-full bg-ink text-white">
                    <TrainIcon className="h-4 w-4" />
                  </span>
                  <span
                    className={`my-1 mr-2 min-w-0 flex-1 rounded-[14px] bg-ink px-3 py-2 text-white transition ${
                      on ? 'shadow-[0_0_0_3px_var(--color-fresh)]' : ''
                    }`}
                  >
                    <span className="block text-sm font-extrabold">
                      {transfer ? capitalize(transfer.mode) : 'Ride'} to{' '}
                      {to ? cityName(to.source) : 'the next city'}
                    </span>
                    {times && (
                      <span className="block text-xs font-semibold text-white/75">
                        {times.estimated && '~'}
                        {formatTime(times.depart)} → {formatTime(times.arrive % 1440)} ·{' '}
                        {rideLength(times.ride)}
                        {times.estimated && ' (estimate)'}
                      </span>
                    )}
                  </span>
                </Row>
              </button>
            </li>
          );
        }
        const { stop, info } = row.item;
        const meal = stop.role === 'visit' ? null : stop.role;
        const visited = stop.osmId in trip.visited;
        return (
          <li key={row.key} ref={setRef(row.key)}>
            <button
              type="button"
              aria-current={on ? 'true' : undefined}
              aria-label={`${formatTime(stop.start)}, ${stop.name}`}
              className={`w-full rounded-[14px] text-left transition ${on ? 'bg-sheet shadow-[0_0_0_2.5px_var(--color-ink)]' : 'hover:bg-steel/50'}`}
              onClick={() => props.onOpen(row.day, row.key)}
            >
              <Row color={color} first={isFirst} last={isLast} time={formatTime(stop.start)}>
                <span
                  className={`relative grid h-4 w-4 place-items-center rounded-full border-[3px] border-ink ${on ? 'bg-ink' : 'bg-sheet'}`}
                  style={meal && !on ? { background: color } : undefined}
                >
                  {visited && <CheckIcon className="h-2.5 w-2.5" />}
                </span>
                <span className="min-w-0 flex-1 py-1.5 pr-3">
                  <span className="flex items-center gap-1 text-[14px] leading-tight font-bold">
                    <span className="truncate">{stop.name}</span>
                    {info?.mustSee && <StarIcon className="h-3.5 w-3.5 shrink-0 fill-[#ffd34d]" />}
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    {meal && (
                      <span className="font-extrabold tracking-wide uppercase">{meal} · </span>
                    )}
                    {info?.description?.kind ?? CATEGORY_LABELS[stop.category]}
                  </span>
                </span>
              </Row>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One row on the line: a time column, the track with this row's marker on it, then the words.
 * The track runs through every row, in the day's colour, and dashes where it rides between cities.
 */
function Row(props: {
  color: string;
  first?: boolean;
  last?: boolean;
  dashed?: boolean;
  /** The track above this row is the end of a ride (a city reached by train). */
  dashedAbove?: boolean;
  time?: string;
  children: [ReactNode, ReactNode];
}) {
  const [marker, words] = props.children;
  const track = props.dashed
    ? {
        background:
          'repeating-linear-gradient(180deg, var(--color-ink) 0 5px, transparent 5px 9px)',
      }
    : { background: props.color };
  return (
    <span className="flex items-stretch gap-2">
      <span className="w-11 shrink-0 self-center text-right text-[11px] font-extrabold text-muted tabular-nums">
        {props.time}
      </span>
      <span className="relative flex w-9 shrink-0 items-center justify-center">
        <span
          aria-hidden="true"
          className={`absolute left-1/2 w-1.5 -translate-x-1/2 ${props.first ? 'top-1/2' : 'top-0'} ${props.last ? 'bottom-1/2' : 'bottom-0'}`}
          style={track}
        />
        {props.dashedAbove && (
          <span
            aria-hidden="true"
            className="absolute top-0 bottom-1/2 left-1/2 w-1.5 -translate-x-1/2"
            style={{
              background:
                'repeating-linear-gradient(180deg, var(--color-ink) 0 5px, var(--color-sheet) 5px 9px)',
            }}
          />
        )}
        <span className="relative grid place-items-center">{marker}</span>
      </span>
      {words}
    </span>
  );
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
