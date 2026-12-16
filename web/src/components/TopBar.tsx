import type { ReactNode } from 'react';
import { dateRange, tasteSummary } from '../plan/labels';
import { dateOfDay, tripTitle, type Trip } from '../plan/trip';
import { cityName } from '../plan/labels';
import type { OfflineState } from '../offline/offline';
import { GlobeIcon, PlusIcon, ShareIcon, SlidersIcon, StarIcon, TripsIcon } from './icons';
import { DayBadge } from './ui';

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

export type Panel = 'trips' | 'new' | 'adjust' | 'mustSees' | 'board' | null;

interface Props {
  readonly trip: Trip | null;
  readonly panel: Panel;
  readonly activeDay: number;
  readonly today: number | null;
  readonly canShare: boolean;
  /** Whether the trip's city is saved for use with no signal. */
  readonly offline: OfflineState | null;
  readonly onDay: (dayIndex: number) => void;
  readonly onPanel: (panel: Panel) => void;
  readonly onShare: () => void;
  readonly onTitle: (title: string) => void;
}

/** The floating bar over the map: the trip, its day lines, and the four things you can open. */
export function TopBar(props: Props) {
  const { trip, panel, activeDay, today } = props;
  const toggle = (p: Exclude<Panel, null>) => props.onPanel(panel === p ? null : p);
  const days = trip?.plan?.days ?? [];
  return (
    <header className="wl-drop-in pointer-events-auto absolute inset-x-2.5 top-2.5 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-sheet px-3 py-2.5 shadow-[0_4px_0_var(--color-rail),0_12px_30px_-14px_rgb(0_0_0/0.45)] sm:inset-x-4 sm:top-4 sm:flex-nowrap sm:px-4">
      <span
        aria-hidden="true"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-lg font-black text-white"
      >
        W
      </span>
      <h1 className="sr-only">Wonderlust</h1>
      {trip ? (
        <div className="min-w-0 flex-1 sm:flex-none sm:max-w-[22rem]">
          <input
            aria-label="Trip name"
            className="w-full truncate rounded bg-transparent text-[17px] leading-tight font-extrabold tracking-tight outline-none placeholder:text-ink hover:bg-steel/70 focus:bg-steel/70"
            placeholder={tripTitle({ ...trip, title: '' }, cityName(trip))}
            value={trip.title}
            onChange={(e) => props.onTitle(e.target.value)}
          />
          <p className="truncate text-xs font-semibold text-muted">
            {dateRange(trip)} · {tasteSummary(trip)}
            {props.offline && <OfflineNote state={props.offline} />}
          </p>
        </div>
      ) : (
        <p className="flex-1 text-[17px] font-extrabold tracking-tight">Wonderlust</p>
      )}

      <div className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:ml-auto sm:w-auto">
        {days.map((d) => {
          const on = d.dayIndex === activeDay && (panel === null || panel === 'adjust');
          return (
            <button
              key={d.dayIndex}
              type="button"
              aria-current={on ? 'true' : undefined}
              className={`flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-bold transition duration-300 ease-[var(--ease-spring)] active:scale-95 ${
                on ? 'scale-105 bg-steel text-ink' : 'text-muted hover:bg-steel/60'
              }`}
              onClick={() => {
                props.onDay(d.dayIndex);
                if (panel !== 'adjust') props.onPanel(null);
              }}
            >
              <DayBadge dayIndex={d.dayIndex} />
              {today === d.dayIndex
                ? 'Today'
                : WEEKDAY.format(dateOfDay(trip?.startDate ?? '1970-01-01', d.dayIndex))}
            </button>
          );
        })}
      </div>

      <nav aria-label="Open" className="flex shrink-0 gap-1.5">
        {/* Starting a trip is the main thing to do here, so it gets words, not just an icon. */}
        <button
          type="button"
          aria-pressed={panel === 'new'}
          title="New trip"
          className={`flex h-10 min-w-10 justify-center items-center gap-1.5 rounded-[12px] px-3 text-sm font-extrabold shadow-[0_3px_0_var(--color-rail)] transition active:translate-y-[2px] active:shadow-none ${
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
              onClick={props.onShare}
            >
              <ShareIcon className="h-5 w-5" />
            </IconButton>
          </>
        )}
        <IconButton label="Trips" on={panel === 'trips'} onClick={() => toggle('trips')}>
          <TripsIcon className="h-5 w-5" />
        </IconButton>
        <IconButton label="Travel board" on={panel === 'board'} onClick={() => toggle('board')}>
          <GlobeIcon className="h-5 w-5" />
        </IconButton>
      </nav>
    </header>
  );
}

const OFFLINE_LABEL = {
  saving: 'Saving for offline…',
  saved: 'Works offline',
  savedNoMap: 'Plans offline, map needs signal',
  failed: "Couldn't save for offline",
} as const;

function OfflineNote({ state }: { state: OfflineState }) {
  const key = state.kind === 'saved' && !state.map ? 'savedNoMap' : state.kind;
  return (
    <span role="status" className={state.kind === 'failed' ? 'text-alert' : undefined}>
      {' · '}
      {state.kind === 'saved' && state.map && (
        <span aria-hidden="true" className="text-ink">
          ✓{' '}
        </span>
      )}
      {OFFLINE_LABEL[key]}
    </span>
  );
}

function IconButton(props: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.on}
      disabled={props.disabled}
      className={`grid h-10 w-10 place-items-center rounded-[12px] transition duration-200 ease-[var(--ease-spring)] active:scale-90 disabled:opacity-35 ${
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
