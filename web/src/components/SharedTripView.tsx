import { formatTime } from '@wonderlust/engine';
import { cityName, dateRange, routeName } from '../plan/labels';
import { calendarDays, isPlanned, tripTitle } from '../plan/trip';
import type { SharedTrip } from '../sync/share';
import { BUTTON } from './styles';
import { DayBadge } from './ui';

interface Props {
  readonly shared: SharedTrip;
  readonly onMakeMine: () => void;
}

/** A trip someone shared, read-only, with the way to copy it into this device's trips. */
export function SharedTripView({ shared, onMakeMine }: Props) {
  const { trip } = shared;
  const city = routeName(trip);
  const days = calendarDays(trip);
  return (
    <section aria-label="Shared trip" className="space-y-4 px-5 pt-5 pb-8">
      <div className="pr-12">
        <p className="text-sm font-bold text-muted">Shared with you</p>
        <h2 className="text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
          {tripTitle(trip, city)}
        </h2>
        <p className="mt-1 text-sm font-medium text-muted">
          {city} · {dateRange(trip)}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className={`${BUTTON.primary} shrink-0 whitespace-nowrap`}
          onClick={onMakeMine}
        >
          Make it mine
        </button>
        <p className="text-xs text-muted">
          Copies it into your trips, where you can change anything.
        </p>
      </div>
      {isPlanned(trip) ? (
        <ol className="space-y-4">
          {days.map((day) => (
            <li key={day.index}>
              <h3 className="mb-1.5 flex items-center gap-2 font-extrabold">
                <DayBadge dayIndex={day.index} size="sm" /> Day {day.index + 1} ·{' '}
                {day.parts.map((p) => cityName(trip.legs[p.leg]?.source ?? 'demo')).join(' → ')}
              </h3>
              <ul className="space-y-1.5">
                {day.parts.flatMap(({ leg, dayIndex }) =>
                  (trip.legs[leg]?.plan?.days[dayIndex]?.stops ?? []).map((stop) => {
                    const about = trip.legs[leg]?.places[stop.place]?.description?.text;
                    return (
                      <li
                        key={`${leg}:${stop.place}`}
                        className="rounded-md bg-sheet px-3 py-2 ring-1 ring-rail"
                      >
                        <p className="flex gap-2">
                          <span className="w-16 shrink-0 text-sm font-bold tabular-nums">
                            {formatTime(stop.start)}
                          </span>
                          <span className="font-bold">{stop.name}</span>
                        </p>
                        {trip.notes[stop.osmId] && (
                          <p className="mt-1 pl-[4.5rem] text-sm italic">
                            {trip.notes[stop.osmId]}
                          </p>
                        )}
                        {about && <p className="mt-0.5 pl-[4.5rem] text-sm">{about}</p>}
                        <p className="mt-0.5 pl-[4.5rem] text-xs text-muted">{stop.why}</p>
                      </li>
                    );
                  }),
                )}
              </ul>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">This trip has no plan yet.</p>
      )}
    </section>
  );
}
