import { Fragment, type CSSProperties } from 'react';
import { cityName, dateRange, routeName } from '../plan/labels';
import { isoDate, tripDays, tripTiming, tripTitle, type Trip } from '../plan/trip';
import { dayColor } from './dayColors';
import { PlusIcon, TrashIcon } from './icons';
import { BUTTON, LABEL } from './styles';

interface Props {
  readonly trips: readonly Trip[];
  readonly openId: string | null;
  readonly onOpen: (id: string) => void;
  readonly onNew: () => void;
  readonly onDelete: (trip: Trip) => void;
}

const TIMING = {
  now: { label: 'On now', className: 'bg-ink text-white' },
  upcoming: { label: 'Coming up', className: 'bg-fresh text-ink' },
  past: { label: 'Been', className: 'bg-steel text-muted' },
} as const;

/** Every trip on this device, newest first, and the way to start another. */
export function TripsView({ trips, openId, onOpen, onNew, onDelete }: Props) {
  const today = isoDate(new Date());
  return (
    <section aria-label="Your trips" className="px-4 py-5">
      <div className="mb-4 flex items-end justify-between gap-3 pr-12">
        <h2 className="text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
          Your trips
        </h2>
        <button type="button" className={`${BUTTON.primary} px-4`} onClick={onNew}>
          <PlusIcon /> New trip
        </button>
      </div>
      {trips.length === 0 ? (
        <p className="text-sm text-muted">No trips yet.</p>
      ) : (
        <ul className="space-y-2">
          {trips.map((trip, i) => {
            const timing = TIMING[tripTiming(trip, today)];
            const city = routeName(trip);
            const stops = trip.legs.reduce(
              (n, leg) => n + (leg.plan?.days.reduce((m, d) => m + d.stops.length, 0) ?? 0),
              0,
            );
            const visited = Object.keys(trip.visited).length;
            return (
              <li
                key={trip.id}
                className="wl-stop-in"
                style={{ '--wl-delay': `${Math.min(i, 8) * 50}ms` } as CSSProperties}
              >
                <div
                  className={`group flex items-stretch overflow-hidden rounded-md bg-sheet transition hover:-translate-y-px hover:shadow-[0_6px_16px_-10px_rgb(0_0_0/0.4)] ${
                    trip.id === openId ? 'ring-2 ring-ink' : 'ring-1 ring-rail'
                  }`}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 px-4 py-3 text-left"
                    onClick={() => onOpen(trip.id)}
                  >
                    <span className="flex items-center gap-2">
                      <span className="truncate text-lg font-extrabold tracking-tight">
                        {tripTitle(trip, city)}
                      </span>
                      <span
                        className={`shrink-0 rounded-[3px] px-1.5 py-px text-[11px] font-bold ${timing.className}`}
                      >
                        {timing.label}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-sm font-medium text-muted">
                      {trip.legs.length > 1 ? `${trip.legs.length} cities` : city} ·{' '}
                      {dateRange(trip)}
                    </span>
                    {trip.legs.length > 1 && <MiniRoute trip={trip} />}
                    <span className="mt-2.5 flex items-center gap-1.5">
                      <span className="flex flex-1 gap-1" aria-hidden="true">
                        {Array.from({ length: tripDays(trip) }, (_, d) => (
                          <span
                            key={d}
                            className="h-1.5 flex-1 rounded-full"
                            style={{ background: dayColor(d) }}
                          />
                        ))}
                      </span>
                      <span className={`${LABEL} shrink-0 text-muted`}>
                        {stops} stops{visited ? ` · ${visited} been` : ''}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${tripTitle(trip, city)}`}
                    title="Delete from this device"
                    className="px-3 text-muted opacity-60 transition group-hover:opacity-100 hover:bg-alert-soft hover:text-alert"
                    onClick={() => onDelete(trip)}
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** A multi-city trip drawn as its route: a stop per city on a dashed line. */
function MiniRoute({ trip }: { trip: Trip }) {
  return (
    <span className="mt-2.5 block" aria-label={routeName(trip)}>
      <span className="flex items-center" aria-hidden="true">
        {trip.legs.map((_, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <span className="h-[3px] flex-1 [background:repeating-linear-gradient(90deg,var(--color-muted)_0_4px,transparent_4px_7px)]" />
            )}
            <span className="h-3 w-3 shrink-0 rounded-full border-[3px] border-ink bg-sheet" />
          </Fragment>
        ))}
      </span>
      <span className="mt-1 flex justify-between text-xs font-bold text-muted" aria-hidden="true">
        {trip.legs.map((leg, i) => (
          <span key={i}>{cityName(leg.source)}</span>
        ))}
      </span>
    </span>
  );
}
