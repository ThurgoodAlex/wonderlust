import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  cityName,
  dateRange,
  nightsLabel,
  rideLength,
  routeName,
  tasteSummary,
} from '../plan/labels';
import type { PackInfos } from '../plan/route';
import { travelDay } from '../plan/route';
import {
  calendarDays,
  dateOfDay,
  tripDays,
  tripTitle,
  type CalendarDay,
  type Trip,
} from '../plan/trip';
import { offlineLabel, type OfflineState } from '../offline/offline';
import { GlobeIcon, MoreIcon, PlusIcon, ShareIcon, SlidersIcon, StarIcon } from './icons';
import { dayColor } from './dayColors';
import { DayBadge } from './ui';

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

export type Panel = 'trips' | 'new' | 'adjust' | 'mustSees' | 'board' | null;

interface Props {
  readonly trip: Trip | null;
  readonly packs: PackInfos;
  readonly panel: Panel;
  /** The calendar day on screen. */
  readonly activeDay: number;
  /** The city of the card in the middle: on a travel day, the morning's or the arrival's. */
  readonly activeLeg: number;
  readonly today: number | null;
  readonly canShare: boolean;
  /** Whether the trip's cities are saved for use with no signal. */
  readonly offline: OfflineState | null;
  readonly onDay: (calendarDay: number) => void;
  /** Jump to a city: its first full day. */
  readonly onCity: (leg: number) => void;
  /** Open the ride between two cities, on its travel day. */
  readonly onTransfer: (index: number) => void;
  /** The whole route on the map at country zoom. */
  readonly overview: boolean;
  readonly onOverview: () => void;
  readonly onPanel: (panel: Panel) => void;
  readonly onShare: () => void;
  /** Where the bar ends, from the top of the screen: it grows with the route and days rows. */
  readonly onBottom: (pixels: number) => void;
}

/**
 * The floating bar over the map, always showing where you are: the trip (tap to switch trips),
 * its route of cities (tap one to go there) and that city's days (ADR-017, M7.6 navigation).
 */
export function TopBar(props: Props) {
  const { trip, panel, activeDay, activeLeg, today } = props;
  const toggle = (p: Exclude<Panel, null>) => props.onPanel(panel === p ? null : p);
  const days = trip ? calendarDays(trip) : [];
  const legDays = days.filter((d) => d.parts.some((p) => p.leg === activeLeg));
  const multi = (trip?.legs.length ?? 0) > 1;
  // Keep the city on screen in view on a phone, where the route line scrolls.
  const activeCity = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Scroll only the route line: scrollIntoView would also scroll the app's own containers
    // and shift the map out from under the screen.
    const button = activeCity.current;
    const line = button?.parentElement?.closest('nav');
    if (!button || !line) return;
    const left = button.offsetLeft - (line.clientWidth - button.offsetWidth) / 2;
    line.scrollTo({ left, behavior: 'smooth' });
  }, [activeLeg, trip?.id]);
  // The map fits its stops below the bar, so tell it how tall the bar is now.
  const header = useRef<HTMLElement>(null);
  const { onBottom } = props;
  useEffect(() => {
    const element = header.current;
    if (!element) return;
    const report = () => onBottom(Math.ceil(element.getBoundingClientRect().bottom));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [onBottom]);
  const choose = (run: () => void) => {
    run();
    if (panel !== 'adjust') props.onPanel(null);
  };
  return (
    <header
      ref={header}
      className="wl-drop-in pointer-events-auto absolute inset-x-2.5 top-2.5 z-20 rounded-[20px] bg-sheet px-3 py-2.5 shadow-[0_4px_0_var(--color-rail),0_12px_30px_-14px_rgb(0_0_0/0.45)] sm:inset-x-4 sm:top-4 sm:px-4"
    >
      <div className="flex items-center gap-2 sm:gap-3">
        <span
          aria-hidden="true"
          className="hidden h-9 w-9 sm:grid shrink-0 place-items-center rounded-full bg-ink text-lg font-black text-white"
        >
          W
        </span>
        <h1 className="sr-only">Wonderlust</h1>
        <button
          type="button"
          aria-expanded={panel === 'trips'}
          aria-label={trip ? `${tripTitle(trip, routeName(trip))}: your trips` : 'Your trips'}
          className="group min-w-0 flex-1 rounded-[12px] px-1 py-0.5 text-left transition hover:bg-steel/70 sm:flex-none sm:max-w-[28rem]"
          onClick={() => toggle('trips')}
        >
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[17px] leading-tight font-extrabold tracking-tight">
              {trip ? tripTitle(trip, routeName(trip)) : 'Wonderlust'}
            </span>
            <span
              aria-hidden="true"
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] bg-steel text-[9px] transition-transform duration-300 ${
                panel === 'trips' ? 'rotate-180' : ''
              }`}
            >
              ▼
            </span>
          </span>
          {trip && (
            <span className="block truncate text-xs font-semibold text-muted">
              {dateRange(trip)} ·{' '}
              {multi
                ? `${trip.legs.length} cities · ${tripDays(trip) - 1} nights`
                : tasteSummary(trip)}
              {props.offline && <OfflineNote state={props.offline} />}
            </span>
          )}
        </button>

        <nav aria-label="Open" className="ml-auto flex shrink-0 gap-1.5">
          {/* Starting a trip is the main thing to do here, so it gets words, not just an icon.
              On a phone with a trip open it moves into the More menu to leave room for the name. */}
          <button
            type="button"
            aria-pressed={panel === 'new'}
            title="New trip"
            className={`${trip ? 'hidden sm:flex' : 'flex'} h-10 min-w-10 items-center justify-center gap-1.5 rounded-[12px] px-3 text-sm font-extrabold shadow-[0_3px_0_var(--color-rail)] transition active:translate-y-[2px] active:shadow-none ${
              panel === 'new' ? 'bg-steel text-ink' : 'bg-ink text-white hover:bg-ink-soft'
            }`}
            onClick={() => toggle('new')}
          >
            <PlusIcon className="h-4 w-4" />
            <span className="sr-only sm:not-sr-only">New trip</span>
          </button>
          {trip && (
            <>
              <IconButton
                label="Must-sees"
                on={panel === 'mustSees'}
                onClick={() => toggle('mustSees')}
              >
                <StarIcon className="h-5 w-5" />
              </IconButton>
              <IconButton label="Adjust" on={panel === 'adjust'} onClick={() => toggle('adjust')}>
                <SlidersIcon className="h-5 w-5" />
              </IconButton>
              <IconButton
                label="Share card"
                on={false}
                disabled={!props.canShare}
                wideOnly
                onClick={props.onShare}
              >
                <ShareIcon className="h-5 w-5" />
              </IconButton>
              <MoreMenu
                items={[
                  {
                    label: 'New trip',
                    icon: <PlusIcon className="h-5 w-5" />,
                    onClick: () => toggle('new'),
                  },
                  {
                    label: 'Share card',
                    icon: <ShareIcon className="h-5 w-5" />,
                    disabled: !props.canShare,
                    onClick: props.onShare,
                  },
                  {
                    label: 'Travel board',
                    icon: <GlobeIcon className="h-5 w-5" />,
                    onClick: () => toggle('board'),
                  },
                ]}
              />
            </>
          )}
          <IconButton
            label="Travel board"
            on={panel === 'board'}
            wideOnly={trip !== null}
            onClick={() => toggle('board')}
          >
            <GlobeIcon className="h-5 w-5" />
          </IconButton>
        </nav>
      </div>

      {trip && multi && (
        <nav
          aria-label="Cities"
          className="relative mt-2.5 flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            aria-pressed={props.overview}
            title="See the whole route on the map"
            className={`mr-1.5 flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold whitespace-nowrap transition active:scale-95 ${
              props.overview ? 'bg-ink text-white' : 'bg-steel text-ink hover:bg-rail'
            }`}
            onClick={() => choose(props.onOverview)}
          >
            Route
          </button>
          {trip.legs.map((leg, i) => {
            const on = i === activeLeg && !props.overview;
            const ride = i > 0 ? travelDay(trip, i - 1, props.packs) : null;
            return (
              <Fragment key={i}>
                {i > 0 && (
                  <button
                    type="button"
                    title="The ride between them"
                    className="flex shrink-0 items-center gap-1 px-1 text-[11px] font-extrabold whitespace-nowrap text-muted hover:text-ink"
                    onClick={() => choose(() => props.onTransfer(i - 1))}
                  >
                    <span
                      aria-hidden="true"
                      className="h-1 w-2.5 [background:repeating-linear-gradient(90deg,currentColor_0_4px,transparent_4px_7px)]"
                    />
                    {ride && (
                      <span aria-label={rideLength(ride.times.ride)}>
                        {ride.times.estimated ? '~' : ''}
                        {shortRide(ride.times.ride)}
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className="h-1 w-2.5 [background:repeating-linear-gradient(90deg,currentColor_0_4px,transparent_4px_7px)]"
                    />
                  </button>
                )}
                <button
                  ref={on ? activeCity : undefined}
                  type="button"
                  aria-current={on ? 'true' : undefined}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-extrabold whitespace-nowrap transition duration-300 ease-[var(--ease-spring)] active:scale-95 ${
                    on ? 'bg-ink text-white' : 'text-muted hover:bg-steel/70 hover:text-ink'
                  }`}
                  onClick={() => choose(() => props.onCity(i))}
                >
                  <span
                    aria-hidden="true"
                    className={`h-5 w-5 rounded-full border-4 ${
                      on ? 'border-white bg-ink' : 'border-current bg-sheet'
                    }`}
                  />
                  {cityName(leg.source)}
                  {on && (
                    <span className="text-[11px] font-bold opacity-70">
                      {nightsLabel(leg.days)}
                    </span>
                  )}
                </button>
              </Fragment>
            );
          })}
        </nav>
      )}

      {trip && (
        <nav
          aria-label="Days"
          className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {legDays.map((d) => (
            <DayButton
              key={d.index}
              trip={trip}
              day={d}
              activeLeg={activeLeg}
              on={
                !props.overview && d.index === activeDay && (panel === null || panel === 'adjust')
              }
              today={today === d.index}
              onClick={() => choose(() => props.onDay(d.index))}
            />
          ))}
        </nav>
      )}
    </header>
  );
}

/** A ride's length for the route line, e.g. `4h15` or `50m`. */
function shortRide(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** A day of the city: its line badge and weekday; a travel day also says where it goes. */
function DayButton(props: {
  trip: Trip;
  day: CalendarDay;
  activeLeg: number;
  on: boolean;
  today: boolean;
  onClick: () => void;
}) {
  const { trip, day, on } = props;
  const weekday = props.today ? 'Today' : WEEKDAY.format(dateOfDay(trip.startDate, day.index));
  const [first, second] = day.parts;
  const travel = first && second;
  const label = !travel
    ? weekday
    : on
      ? `${weekday} · ${cityName(trip.legs[first.leg]?.source ?? 'demo')} → ${cityName(trip.legs[second.leg]?.source ?? 'demo')}`
      : first.leg === props.activeLeg
        ? `${weekday} → ${cityName(trip.legs[second.leg]?.source ?? 'demo')}`
        : `${weekday} · arrive`;
  return (
    <button
      type="button"
      aria-current={on ? 'true' : undefined}
      className={`flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-bold whitespace-nowrap transition duration-300 ease-[var(--ease-spring)] active:scale-95 ${
        on ? 'scale-105 bg-steel text-ink' : 'text-muted hover:bg-steel/60'
      }`}
      onClick={props.onClick}
    >
      <DayBadge
        dayIndex={day.index}
        {...(travel && {
          style: {
            background: `linear-gradient(90deg, ${dayColor(day.index)} 50%, var(--color-muted) 50%)`,
          },
        })}
      />
      {label}
    </button>
  );
}

function OfflineNote({ state }: { state: OfflineState }) {
  return (
    <span role="status" className={state.kind === 'failed' ? 'text-alert' : undefined}>
      {' · '}
      {state.kind === 'saved' && state.map && (
        <span aria-hidden="true" className="text-ink">
          ✓{' '}
        </span>
      )}
      {offlineLabel(state)}
    </span>
  );
}

function IconButton(props: {
  label: string;
  on: boolean;
  disabled?: boolean;
  /** Shown on wide screens only: on a phone it lives in the More menu. */
  wideOnly?: boolean;
  /** For a button that opens a menu: whether it is open. */
  expanded?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      {...(props.expanded === undefined
        ? { 'aria-pressed': props.on }
        : { 'aria-expanded': props.expanded, 'aria-haspopup': 'menu' as const })}
      disabled={props.disabled}
      className={`${props.wideOnly ? 'hidden sm:grid' : 'grid'} h-10 w-10 place-items-center rounded-[12px] transition duration-200 ease-[var(--ease-spring)] active:scale-90 disabled:opacity-35 ${
        props.on
          ? 'bg-ink text-white shadow-[0_3px_0_#000]'
          : 'bg-steel text-ink shadow-[0_3px_0_var(--color-rail)] hover:-translate-y-0.5'
      }`}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

interface MenuItem {
  readonly label: string;
  readonly icon: ReactNode;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

/** On a phone, the less used buttons fold into one, so the trip's name has room to show. */
function MoreMenu({ items }: { items: readonly MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div ref={root} className="relative sm:hidden">
      <IconButton label="More" on={open} expanded={open} onClick={() => setOpen(!open)}>
        <MoreIcon className="h-5 w-5" />
      </IconButton>
      {open && (
        <div
          role="menu"
          className="wl-drop-in absolute top-12 right-0 z-30 w-48 rounded-[16px] bg-sheet p-1.5 shadow-[0_4px_0_var(--color-rail),0_12px_30px_-14px_rgb(0_0_0/0.45)]"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-sm font-extrabold hover:bg-steel/70 disabled:opacity-35"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
