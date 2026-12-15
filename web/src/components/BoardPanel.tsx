import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Board, BoardTrip } from '../board/board';
import type { ReplayState } from '../board/useReplay';
import { BackIcon, PlayIcon } from './icons';
import { BUTTON, LABEL } from './styles';

interface Props {
  readonly board: Board;
  readonly replay: ReplayState | null;
  readonly onReplay: (trip: BoardTrip) => void;
  readonly onToggleReplay: () => void;
  readonly onStopReplay: () => void;
}

const DATE = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Stats, trips and replay controls for the travel board (PRD US-024 to US-027). */
export function BoardPanel({ board, replay, onReplay, onToggleReplay, onStopReplay }: Props) {
  if (replay)
    return <ReplayPanel replay={replay} onToggle={onToggleReplay} onStop={onStopReplay} />;
  const { stats } = board;
  const been = board.trips.filter((t) => !t.upcoming);
  const upcoming = board.trips.filter((t) => t.upcoming);
  return (
    <div className="space-y-7 px-4 py-5">
      <div>
        <h2 className="mb-3 pr-12 text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
          Travel board
        </h2>
        <dl className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          <Stat label={stats.countries === 1 ? 'country' : 'countries'} value={stats.countries} />
          <Stat label={stats.cities === 1 ? 'city' : 'cities'} value={stats.cities} />
          <Stat label={stats.trips === 1 ? 'trip' : 'trips'} value={stats.trips} />
          <Stat label={stats.places === 1 ? 'place' : 'places'} value={stats.places} />
          <Stat
            label="km walked"
            value={stats.walkedKm}
            hint="Estimated from straight lines between visits"
          />
        </dl>
      </div>

      <TripList title="Where you've been" trips={been} onReplay={onReplay}>
        Nothing here yet. Open a plan, tap a stop and press <strong>Been here</strong>: it shows up
        on this map.
      </TripList>
      {upcoming.length > 0 && (
        <TripList title="Coming up" trips={upcoming} onReplay={onReplay}>
          {null}
        </TripList>
      )}
      {board.demoTrips > 0 && (
        <p className="text-xs text-muted">
          Demo-city trips aren&apos;t shown: their places are made up.
        </p>
      )}
    </div>
  );
}

/** A departure-board tile whose number counts up when the board opens. */
function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  const shown = useCountUp(value);
  return (
    <div className="rounded bg-plate px-3 py-2.5 text-white" title={hint}>
      <dd className="text-2xl leading-none font-extrabold tabular-nums">{shown}</dd>
      <dt className="mt-1 text-[11px] font-semibold text-plate-text">{label}</dt>
    </div>
  );
}

function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? target : 0,
  );
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min((now - start) / ms, 1);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

function TripList({
  title,
  trips,
  onReplay,
  children,
}: {
  title: string;
  trips: readonly BoardTrip[];
  onReplay: (trip: BoardTrip) => void;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className={`${LABEL} mb-2 text-muted`}>{title}</h3>
      {trips.length === 0 ? (
        <p className="rounded bg-sheet p-4 text-sm text-ink-soft">{children}</p>
      ) : (
        <ul className="space-y-2">
          {trips.map((trip, i) => (
            <li
              key={trip.id}
              className="wl-stop-in flex items-center gap-3 rounded-md bg-sheet p-3 ring-1 ring-rail"
              style={{ '--wl-delay': `${Math.min(i, 8) * 50}ms` } as CSSProperties}
            >
              <span className="flex h-9 shrink-0 flex-col justify-center gap-1" aria-hidden="true">
                {trip.route.slice(0, 4).map((d) => (
                  <span
                    key={d.label}
                    className="h-1.5 w-6 rounded-full"
                    style={{ background: d.color }}
                  />
                ))}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-extrabold tracking-tight">{trip.title}</p>
                <p className="text-xs font-medium text-muted">
                  {DATE.format(new Date(`${trip.startDate}T00:00:00Z`))} ·{' '}
                  {trip.upcoming
                    ? `${trip.route.length} days planned`
                    : `${trip.visitedCount} ${trip.visitedCount === 1 ? 'place' : 'places'} visited`}
                </p>
              </div>
              <button type="button" className={BUTTON.outline} onClick={() => onReplay(trip)}>
                <PlayIcon className="h-3.5 w-3.5" /> Replay
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReplayPanel({
  replay,
  onToggle,
  onStop,
}: {
  replay: ReplayState;
  onToggle: () => void;
  onStop: () => void;
}) {
  const { trip, frame, playing } = replay;
  const days = trip.route.filter((d) => d.stops.length > 0);
  const day = days[frame.dayIndex];
  return (
    <div className="space-y-4 px-4 py-5">
      <button type="button" className={`${BUTTON.quiet} -ml-2`} onClick={onStop}>
        <BackIcon /> Travel board
      </button>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-2xl font-extrabold tracking-tight">
          {trip.title}
        </h2>
        <button type="button" className={BUTTON.primary} onClick={onToggle}>
          {playing ? 'Pause' : frame.done ? 'Replay again' : 'Play'}
        </button>
      </div>
      {trip.upcoming && (
        <p className="text-xs text-muted">Not visited yet: this replays the plan.</p>
      )}
      {day && (
        <section aria-live="polite">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold">
            <span className="h-2 w-6 rounded-full" style={{ background: day.color }} />
            {day.label}
          </h3>
          <ol className="relative">
            <span
              aria-hidden="true"
              className="absolute top-3 bottom-3 left-[11px] w-1.5 rounded-full"
              style={{ background: day.color }}
            />
            {frame.reached.map((stop, i) => (
              <li
                key={`${frame.dayIndex}-${i}`}
                className="wl-replay-card relative flex items-center gap-3 py-1.5"
              >
                <span className="z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border-4 border-ink bg-sheet text-[11px] font-black">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{stop.name}</p>
                </div>
                <span className="text-sm font-extrabold tabular-nums">{stop.time}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
