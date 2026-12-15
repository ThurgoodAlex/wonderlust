import type { ReactNode } from 'react';
import type { Board, BoardTrip } from '../board/board';
import type { ReplayState } from '../board/useReplay';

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
    <div className="space-y-6">
      <dl className="grid grid-cols-3 gap-2">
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

      <TripList title="Where you've been" trips={been} onReplay={onReplay}>
        Nothing here yet. Mark stops as visited in a plan and they show up on this map.
      </TripList>
      {upcoming.length > 0 && (
        <TripList title="Coming up" trips={upcoming} onReplay={onReplay}>
          {null}
        </TripList>
      )}
      {board.demoTrips > 0 && (
        <p className="text-xs text-stone-500">
          Demo-city trips aren&apos;t shown: their places are made up.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-stone-200" title={hint}>
      <dd className="text-2xl font-semibold text-teal-800 tabular-nums">{value}</dd>
      <dt className="text-xs text-stone-500">{label}</dt>
    </div>
  );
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
      <h3 className="mb-2 font-semibold text-stone-800">{title}</h3>
      {trips.length === 0 ? (
        <p className="text-sm text-stone-500">{children}</p>
      ) : (
        <ul className="space-y-2">
          {trips.map((trip) => (
            <li
              key={trip.id}
              className="flex items-center gap-3 rounded-lg bg-white p-3 ring-1 ring-stone-200"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-stone-900">{trip.title}</p>
                <p className="text-xs text-stone-500">
                  {DATE.format(new Date(`${trip.startDate}T00:00:00Z`))} ·{' '}
                  {trip.upcoming
                    ? `${trip.route.length} days planned`
                    : `${trip.visitedCount} ${trip.visitedCount === 1 ? 'place' : 'places'} visited`}
                </p>
              </div>
              <button
                type="button"
                className="rounded-md border border-teal-700 px-3 py-1 text-sm font-medium text-teal-800 hover:bg-teal-50"
                onClick={() => onReplay(trip)}
              >
                ▶ Replay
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
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold text-stone-900">{trip.title}</h3>
        <button
          type="button"
          className="rounded-md bg-teal-700 px-3 py-1 text-sm font-medium text-white hover:bg-teal-800"
          onClick={onToggle}
        >
          {playing ? 'Pause' : frame.done ? 'Replay again' : 'Play'}
        </button>
        <button
          type="button"
          className="rounded-md px-3 py-1 text-sm font-medium text-stone-600 hover:bg-stone-100"
          onClick={onStop}
        >
          Back to board
        </button>
      </div>
      {trip.upcoming && (
        <p className="text-xs text-stone-500">Not visited yet: this replays the plan.</p>
      )}
      {day && (
        <section aria-live="polite">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-stone-800">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: day.color }}
            />
            {day.label}
          </h4>
          <ol className="space-y-2">
            {frame.reached.map((stop, i) => (
              <li
                key={`${frame.dayIndex}-${i}`}
                className="wl-replay-card flex gap-3 rounded-lg bg-white p-3 ring-1 ring-stone-200"
              >
                <span
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
                  style={{ background: day.color }}
                >
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-stone-900">{stop.name}</p>
                  <p className="text-xs text-stone-500">{stop.time}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
