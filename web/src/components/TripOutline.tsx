import { Fragment, type ReactNode } from 'react';
import type { OfflineState } from '../offline/offline';
import {
  cityName,
  dateRange,
  nightsLabel,
  rideLength,
  routeName,
  tasteSummary,
} from '../plan/labels';
import { dayHeading, tripOutline } from '../plan/outline';
import { travelDay, type PackInfos } from '../plan/route';
import { tripDays, tripTitle, type Trip } from '../plan/trip';
import { dayColor } from './dayColors';
import {
  BackIcon,
  ChevronRightIcon,
  HomeIcon,
  RouteIcon,
  ShareIcon,
  SlidersIcon,
  StarIcon,
  TrainIcon,
} from './icons';
import { OfflineNote } from './Navigation';
import { DayBadge } from './ui';

interface Props {
  readonly trip: Trip;
  readonly packs: PackInfos;
  readonly day: number;
  readonly today: number | null;
  readonly canShare: boolean;
  readonly offline: OfflineState | null;
  readonly onDay: (day: number) => void;
  /** Pick the must-sees of one city. */
  readonly onMustSees: (leg: number) => void;
  /** Set where the traveler stays in one city. */
  readonly onLodging: (leg: number) => void;
  readonly onOverview: () => void;
  readonly onAdjust: () => void;
  readonly onShare: () => void;
  readonly onTrips: () => void;
}

/**
 * The whole trip at a glance: each city with its must-sees and days, and the rides between
 * them. The way to any day, and the home of the trip's own actions.
 */
export function TripOutline(props: Props) {
  const { trip, packs } = props;
  const cities = tripOutline(trip);
  const multi = trip.legs.length > 1;
  return (
    <div className="pb-8">
      <div className="flex items-center gap-2 px-4 pt-3">
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-sm font-extrabold text-muted transition hover:bg-steel hover:text-ink"
          onClick={props.onTrips}
        >
          <BackIcon /> All trips
        </button>
        <span className="flex-1" />
        <RoundButton label="Adjust the trip" onClick={props.onAdjust}>
          <SlidersIcon className="h-5 w-5" />
        </RoundButton>
        <RoundButton label="Share" disabled={!props.canShare} onClick={props.onShare}>
          <ShareIcon className="h-5 w-5" />
        </RoundButton>
        {multi && (
          <RoundButton label="The whole route on the map" onClick={props.onOverview}>
            <RouteIcon className="h-5 w-5" />
          </RoundButton>
        )}
        {/* Room for the panel's own close button. */}
        <span className="w-10 lg:hidden" />
      </div>
      <div className="px-5 pt-2">
        <h2 className="text-[30px] leading-[1.05] font-black tracking-tight [font-stretch:90%]">
          {tripTitle(trip, routeName(trip))}
        </h2>
        <p className="mt-1 text-[13px] font-semibold text-muted">
          {dateRange(trip)} · {tripDays(trip)} days · {tasteSummary(trip)}
          {props.offline && <OfflineNote state={props.offline} />}
        </p>
        {multi && (
          <div className="mt-3">
            <div aria-label="Route" className="flex items-center gap-1.5 text-xs font-extrabold">
              {trip.legs.map((leg, i) => {
                const ride = i > 0 ? travelDay(trip, i - 1, packs) : null;
                return (
                  <Fragment key={i}>
                    {i > 0 && (
                      <>
                        <Dots />
                        {ride && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 text-muted">
                            <TrainIcon className="h-3.5 w-3.5" />
                            <span className="sr-only">{rideLength(ride.times.ride)}</span>
                            <span aria-hidden="true">{shortRide(ride.times.ride)}</span>
                          </span>
                        )}
                        <Dots />
                      </>
                    )}
                    <span className="shrink-0">{cityName(leg.source)}</span>
                  </Fragment>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {cities.map((city) => {
        const leg = trip.legs[city.leg];
        if (!leg) return null;
        const picked = leg.mustSees.length;
        return (
          <section key={city.leg} aria-label={cityName(leg.source)} className="mt-4">
            <div className="flex items-center gap-2.5 px-5 pb-1">
              <span
                aria-hidden="true"
                className="h-4 w-4 shrink-0 rounded-full border-4 border-ink bg-sheet"
              />
              <h3 className="flex-1 text-[22px] font-black tracking-tight">
                {cityName(leg.source)}{' '}
                {multi && (
                  <span className="text-[13px] font-bold text-muted">{nightsLabel(leg.days)}</span>
                )}
              </h3>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full bg-[#fff1b8] px-3 py-1.5 text-xs font-extrabold transition hover:bg-[#ffe27a]"
                onClick={() => props.onMustSees(city.leg)}
              >
                <StarIcon className="h-3.5 w-3.5 fill-[#ffd34d]" />
                {picked === 0 ? 'Pick must-sees' : `${picked} must-see${picked === 1 ? '' : 's'}`}
              </button>
            </div>
            {leg.source !== 'demo' && (
              <button
                type="button"
                className="mx-5 mb-1 flex items-center gap-2 rounded-full py-1 pr-3 text-left text-[13px] font-bold text-ink-soft transition hover:text-ink"
                onClick={() => props.onLodging(city.leg)}
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-[7px] bg-ink text-fresh">
                  <HomeIcon className="h-3.5 w-3.5" />
                </span>
                {leg.lodging ? (
                  <span className="truncate">
                    Staying at {leg.lodging.name || 'your place'}{' '}
                    <span className="font-semibold text-muted underline">Change</span>
                  </span>
                ) : (
                  <span className="underline">Add where you’re staying</span>
                )}
              </button>
            )}
            <ol>
              {city.days.map((d) => {
                const on = d.index === props.day;
                const heading = dayHeading(trip, d.index);
                const to = d.travel ? trip.legs[d.travel.to] : null;
                return (
                  <li key={d.index}>
                    <button
                      type="button"
                      aria-current={on ? 'true' : undefined}
                      className={`flex w-full items-center gap-3 px-5 py-2.5 text-left transition hover:bg-steel/60 ${
                        on ? 'bg-sheet shadow-[inset_4px_0_0_var(--color-ink)]' : ''
                      } ${d.travel ? 'my-1' : ''}`}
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
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-extrabold">
                          {heading.short}
                          {props.today === d.index && ' · Today'}
                          {to ? ` · on to ${cityName(to.source)}` : ` · ${count(d.stops)}`}
                        </span>
                        <span className="flex items-center gap-1 truncate text-xs text-muted">
                          {d.travel && <TrainIcon className="h-3.5 w-3.5" />}
                          {d.travel
                            ? travelLine(trip, packs, d.travel.transfer, d.stops)
                            : d.highlights.slice(0, 3).join(' · ') || 'Free day'}
                        </span>
                      </span>
                      <ChevronRightIcon className="h-4 w-4 text-muted" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function count(stops: number): string {
  return `${stops} ${stops === 1 ? 'stop' : 'stops'}`;
}

function travelLine(trip: Trip, packs: PackInfos, transfer: number, stops: number): string {
  const ride = travelDay(trip, transfer, packs);
  const length = ride ? `${ride.times.estimated ? '~' : ''}${rideLength(ride.times.ride)}` : '';
  return [length && `Ride ${length}`, count(stops)].filter(Boolean).join(' · ');
}

/** A ride's length for the route line, e.g. `4h15` or `50m`. */
function shortRide(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

function Dots() {
  return (
    <span
      aria-hidden="true"
      className="h-1 min-w-2 flex-1 [background:repeating-linear-gradient(90deg,currentColor_0_3px,transparent_3px_6px)]"
    />
  );
}

function RoundButton(props: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      className="grid h-10 w-10 place-items-center rounded-full bg-steel transition hover:bg-rail active:scale-90 disabled:opacity-35"
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}
