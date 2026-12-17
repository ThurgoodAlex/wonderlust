import { useId, useRef, useState } from 'react';
import { bundledCities, matchCities, type CityEntry } from '../plan/cities';
import { cityName } from '../plan/labels';
import { MAX_LEGS, newLeg, toggleCity, withLegs, type Trip } from '../plan/trip';
import { CloseIcon, SearchIcon } from './icons';
import { RouteList } from './PreferencesPanel';
import { LABEL } from './styles';

interface Props {
  readonly trip: Trip;
  readonly onChange: (change: (t: Trip) => Trip) => void;
  /** Cities that can be picked; searched by name. */
  readonly cities?: readonly CityEntry[];
}

const BUNDLED = bundledCities();

/**
 * Where the trip goes: search for a city and tap it. Cities already picked sit above the
 * search in visiting order (with nights and drag-to-reorder below once there are two).
 */
export function CitySearch({ trip, onChange, cities = BUNDLED }: Props) {
  const [query, setQuery] = useState('');
  const listId = useId();
  // The trip starts on a default city; the first city searched for replaces it instead of adding.
  const untouched = useRef(true);
  const picked = new Set(trip.legs.map((leg) => leg.source));
  const demoTrip = picked.has('demo');
  const full = trip.legs.length >= MAX_LEGS;
  const searching = query.trim() !== '';
  // The fictional demo city only turns up when asked for.
  const matches = matchCities(
    cities.filter((c) => !picked.has(c.source) && (c.source !== 'demo' || searching)),
    query,
  );

  const add = (city: CityEntry) => {
    const replace = untouched.current && trip.legs.length === 1;
    untouched.current = false;
    onChange((t) =>
      // The demo city is a trip on its own, never a stop on a real route.
      replace || city.source === 'demo' || t.legs.some((leg) => leg.source === 'demo')
        ? withLegs(t, [newLeg(city.source, t.legs[0]?.days ?? 1)])
        : toggleCity(t, city.source),
    );
    setQuery('');
  };

  return (
    <div className="space-y-3">
      <div>
        <p className={`${LABEL} mb-2 text-muted`}>
          {trip.legs.length > 1 ? 'Your route' : 'Visiting'}
        </p>
        <ul aria-label="Chosen cities" className="flex flex-wrap gap-1.5">
          {trip.legs.map((leg, i) => (
            <li
              key={leg.source}
              className="flex items-center gap-1.5 rounded-full bg-ink py-1 pr-1 pl-1.5 text-[13px] font-extrabold text-white"
            >
              {trip.legs.length > 1 && (
                <span
                  aria-hidden="true"
                  className="grid h-5 w-5 place-items-center rounded-full bg-sheet text-[11px] font-black text-ink"
                >
                  {i + 1}
                </span>
              )}
              {cityName(leg.source)}
              <button
                type="button"
                aria-label={`Remove ${cityName(leg.source)}`}
                disabled={trip.legs.length < 2}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/20 disabled:opacity-30"
                onClick={() => {
                  untouched.current = false;
                  onChange((t) => toggleCity(t, leg.source));
                }}
              >
                <CloseIcon className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <label className="relative block">
          <span className="sr-only">Search for a city</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-controls={listId}
            placeholder="Search for a city"
            className="block w-full rounded border-2 border-ink bg-sheet py-2.5 pr-3 pl-9 text-base font-semibold text-ink placeholder:font-medium placeholder:text-muted"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              const first = matches[0];
              if (e.key === 'Enter' && first && !(full && !demoTrip)) add(first);
            }}
          />
        </label>
        <div id={listId} className="mt-2">
          {!searching && matches.length > 0 && (
            <p className={`${LABEL} mb-1 text-muted`}>Ready to plan</p>
          )}
          {matches.length === 0 ? (
            <p className="py-2 text-sm text-muted" role="status">
              {searching ? `No city called “${query.trim()}” yet.` : 'That’s every city for now.'}
            </p>
          ) : (
            <ul className="divide-y divide-rail overflow-hidden rounded-md bg-sheet ring-1 ring-rail">
              {matches.map((city) => (
                <li key={city.source}>
                  <button
                    type="button"
                    disabled={full && city.source !== 'demo'}
                    className="flex min-h-11 w-full items-baseline gap-2 px-3 py-2 text-left transition hover:bg-steel active:bg-steel disabled:opacity-40"
                    onClick={() => add(city)}
                  >
                    <span className="font-extrabold">{city.name}</span>
                    {city.detail && (
                      <span className="min-w-0 truncate text-xs text-muted">{city.detail}</span>
                    )}
                    <span aria-hidden="true" className="ml-auto text-lg leading-none font-black">
                      +
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {trip.legs.length > 1 && <RouteList trip={trip} onChange={onChange} />}
    </div>
  );
}
