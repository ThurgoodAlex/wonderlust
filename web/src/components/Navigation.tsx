import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { offlineLabel, type OfflineState } from '../offline/offline';
import { cityName, dateRange, routeName } from '../plan/labels';
import { dayHeading, tripOutline } from '../plan/outline';
import { tripDays, tripTitle, type Trip } from '../plan/trip';
import { dayColor } from './dayColors';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GlobeIcon,
  ListIcon,
  RouteIcon,
  ShareIcon,
  SlidersIcon,
  SunIcon,
  TripsIcon,
} from './icons';
import { DayBadge } from './ui';

/** What's open beside (desktop) or over (phone) the day. */
export type Panel =
  'outline' | 'trips' | 'new' | 'adjust' | 'mustSees' | 'board' | 'lodging' | null;

/** The three places in the app: the trip, today while it's on, and the travel board. */
export type Tab = 'trip' | 'today' | 'board';

/**
 * Which day this is, with the days either side one tap away. Tapping the title opens the
 * trip outline: every city and day at once.
 */
export function DayHeader(props: {
  trip: Trip;
  day: number;
  today: number | null;
  outlineOpen: boolean;
  onDay: (day: number) => void;
  onOutline: () => void;
  /** Floating over the map on a phone, rather than heading the day column. */
  floating: boolean;
  /** Where the header ends, for the map to fit below it. */
  onBottom?: (pixels: number) => void;
}) {
  const { trip, day } = props;
  const count = tripDays(trip);
  const heading = dayHeading(trip, day);
  const header = useRef<HTMLElement>(null);
  const { onBottom } = props;
  useEffect(() => {
    const element = header.current;
    if (!element || !onBottom) return;
    const report = () => onBottom(Math.ceil(element.getBoundingClientRect().bottom));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [onBottom]);
  const which =
    props.today === day ? `Today · day ${day + 1} of ${count}` : `Day ${day + 1} of ${count}`;
  return (
    <header
      ref={header}
      className={
        props.floating
          ? 'wl-drop-in pointer-events-auto absolute inset-x-2.5 top-2.5 z-20 flex items-center gap-1.5 rounded-[18px] bg-sheet p-1.5 shadow-[0_4px_0_var(--color-rail),0_12px_30px_-14px_rgb(0_0_0/0.45)]'
          : 'flex items-center gap-1.5 px-2 pt-3'
      }
    >
      <StepButton label="Previous day" disabled={day === 0} onClick={() => props.onDay(day - 1)}>
        <ChevronLeftIcon className="h-5 w-5" />
      </StepButton>
      <button
        type="button"
        aria-expanded={props.outlineOpen}
        aria-label={`${heading.short}, ${heading.city}. ${which}. Show the whole trip`}
        className="flex min-w-0 flex-1 flex-col items-center rounded-[12px] px-1 py-0.5 transition hover:bg-steel/70"
        onClick={props.onOutline}
      >
        <span className="flex max-w-full items-center gap-1.5 text-[17px] leading-tight font-black tracking-tight">
          <DayBadge dayIndex={day} size="sm" />
          <span className="truncate">
            {heading.short} · {heading.city}
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 transition-transform duration-300 ${props.outlineOpen ? 'rotate-180' : ''}`}
          />
        </span>
        <span className="max-w-full truncate text-[11px] font-semibold text-muted">
          {which}
          {props.floating && ` · ${tripTitle(trip, routeName(trip))}`}
        </span>
      </button>
      <StepButton label="Next day" disabled={day >= count - 1} onClick={() => props.onDay(day + 1)}>
        <ChevronRightIcon className="h-5 w-5" />
      </StepButton>
    </header>
  );
}

function StepButton(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-steel transition hover:bg-rail active:scale-90 disabled:opacity-30"
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

/** The phone's bottom bar: the app's three places. */
export function TabBar(props: { tab: Tab; todayOn: boolean; onTab: (tab: Tab) => void }) {
  const tabs: { tab: Tab; label: string; icon: ReactNode }[] = [
    { tab: 'trip', label: 'Trip', icon: <ListIcon className="h-6 w-6" /> },
    ...(props.todayOn
      ? [{ tab: 'today' as const, label: 'Today', icon: <SunIcon className="h-6 w-6" /> }]
      : []),
    { tab: 'board', label: 'Board', icon: <GlobeIcon className="h-6 w-6" /> },
  ];
  return (
    <nav
      aria-label="Main"
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex h-16 justify-around border-t border-rail bg-sheet pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {tabs.map((t) => (
        <button
          key={t.tab}
          type="button"
          aria-current={props.tab === t.tab ? 'page' : undefined}
          className={`flex min-w-20 flex-col items-center justify-center gap-0.5 text-[11px] transition active:scale-95 ${
            props.tab === t.tab ? 'font-extrabold text-ink' : 'font-semibold text-muted'
          }`}
          onClick={() => props.onTab(t.tab)}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </nav>
  );
}

/** The desktop's top bar: the trip, the app's places, and the trip's own actions. */
export function AppBar(props: {
  trip: Trip | null;
  tab: Tab;
  todayOn: boolean;
  panel: Panel;
  canShare: boolean;
  testCopy: boolean;
  offline: OfflineState | null;
  onTab: (tab: Tab) => void;
  onPanel: (panel: Panel) => void;
  onShare: () => void;
}) {
  const { trip, panel } = props;
  const toggle = (p: Exclude<Panel, null>) => props.onPanel(panel === p ? null : p);
  const tabs: { tab: Tab; label: string }[] = [
    { tab: 'trip', label: 'Trip' },
    ...(props.todayOn ? [{ tab: 'today' as const, label: 'Today' }] : []),
    { tab: 'board', label: 'Board' },
  ];
  return (
    <header className="pointer-events-auto absolute inset-x-0 top-0 z-30 hidden h-16 items-center gap-3 border-b border-rail bg-sheet px-4 lg:flex">
      <span
        aria-hidden="true"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-lg font-black text-white"
      >
        W
      </span>
      <h1 className="sr-only">Wonderlust</h1>
      {trip ? (
        <button
          type="button"
          aria-expanded={panel === 'outline'}
          className="flex min-w-0 flex-col rounded-[12px] px-2 py-1 text-left transition hover:bg-steel/70"
          onClick={() => toggle('outline')}
        >
          <span className="flex items-center gap-1 truncate text-[17px] leading-tight font-extrabold tracking-tight">
            {tripTitle(trip, routeName(trip))}
            <ChevronDownIcon
              className={`h-4 w-4 transition-transform ${panel === 'outline' ? 'rotate-180' : ''}`}
            />
          </span>
          <span className="truncate text-xs font-semibold text-muted">
            {dateRange(trip)} · {tripDays(trip)} days
            {props.offline && <OfflineNote state={props.offline} />}
          </span>
        </button>
      ) : (
        <span className="text-[17px] font-extrabold tracking-tight">Wonderlust</span>
      )}
      {props.testCopy && (
        <span className="shrink-0 rounded bg-fresh px-2 py-1 text-xs font-extrabold">
          Test copy
        </span>
      )}
      {trip && (
        <nav aria-label="Main" className="ml-4 flex gap-1 rounded-full bg-steel p-1">
          {tabs.map((t) => (
            <button
              key={t.tab}
              type="button"
              aria-current={props.tab === t.tab ? 'page' : undefined}
              className={`rounded-full px-4 py-1.5 text-sm transition ${
                props.tab === t.tab
                  ? 'bg-sheet font-extrabold shadow-[0_1px_0_var(--color-rail)]'
                  : 'font-bold text-ink-soft hover:text-ink'
              }`}
              onClick={() => props.onTab(t.tab)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      )}
      <span className="flex-1" />
      {trip && (
        <>
          <BarButton
            label="Adjust"
            on={panel === 'adjust'}
            icon={<SlidersIcon />}
            onClick={() => toggle('adjust')}
          />
          <BarButton
            label="Share"
            on={false}
            disabled={!props.canShare}
            icon={<ShareIcon />}
            onClick={props.onShare}
          />
        </>
      )}
      <BarButton
        label="Your trips"
        on={panel === 'trips' || panel === 'new'}
        icon={<TripsIcon />}
        onClick={() => toggle('trips')}
      />
    </header>
  );
}

function BarButton(props: {
  label: string;
  on: boolean;
  disabled?: boolean;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.on}
      disabled={props.disabled}
      className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-extrabold transition active:scale-95 disabled:opacity-35 ${
        props.on ? 'bg-ink text-white' : 'bg-steel text-ink hover:bg-rail'
      }`}
      onClick={props.onClick}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

/** Every day of the trip down the left edge on desktop, grouped by city. */
export function DaysRail(props: {
  trip: Trip;
  day: number | null;
  today: number | null;
  overview: boolean;
  onDay: (day: number) => void;
  onOverview: () => void;
}) {
  const { trip } = props;
  const cities = tripOutline(trip);
  const multi = trip.legs.length > 1;
  return (
    <nav
      aria-label="Days"
      className="pointer-events-auto absolute top-16 bottom-0 left-0 z-20 hidden w-[72px] flex-col items-center gap-1 overflow-y-auto border-r border-rail bg-sheet py-2 [scrollbar-width:none] lg:flex"
    >
      {multi && (
        <button
          type="button"
          aria-pressed={props.overview}
          title="The whole route on the map"
          aria-label="The whole route on the map"
          className={`mb-1 grid h-10 w-10 place-items-center rounded-[12px] transition ${
            props.overview ? 'bg-ink text-white' : 'hover:bg-steel'
          }`}
          onClick={props.onOverview}
        >
          <RouteIcon className="h-5 w-5" />
        </button>
      )}
      {cities.map((city) => (
        <Fragment key={city.leg}>
          {multi && (
            <span className="w-full truncate px-1 pt-1.5 text-center text-[10px] font-black tracking-wide text-muted uppercase">
              {cityName(trip.legs[city.leg]?.source ?? 'demo')}
            </span>
          )}
          {city.days.map((d) => {
            const on = d.index === props.day && !props.overview;
            const heading = dayHeading(trip, d.index);
            return (
              <button
                key={d.index}
                type="button"
                aria-current={on ? 'true' : undefined}
                aria-label={`Day ${d.index + 1}, ${heading.short}, ${heading.city}`}
                title={`${heading.short} · ${heading.city}`}
                className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-[12px] transition ${
                  on ? 'bg-steel' : 'hover:bg-steel/60'
                }`}
                onClick={() => props.onDay(d.index)}
              >
                <DayBadge
                  dayIndex={d.index}
                  {...(d.travel && {
                    style: {
                      background: `linear-gradient(90deg, ${dayColor(d.index)} 50%, var(--color-muted) 50%)`,
                    },
                  })}
                />
                {props.today === d.index && (
                  <span className="absolute -bottom-0.5 text-[8px] font-black uppercase">
                    today
                  </span>
                )}
              </button>
            );
          })}
        </Fragment>
      ))}
    </nav>
  );
}

export function OfflineNote({ state }: { state: OfflineState }) {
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
