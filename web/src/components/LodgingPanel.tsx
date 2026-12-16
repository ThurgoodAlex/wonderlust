import { useEffect, useRef, useState } from 'react';
import { cityName } from '../plan/labels';
import { inCity, parseLocation, type LodgingDraft } from '../plan/lodging';
import type { Lodging, Trip } from '../plan/trip';
import type { PackInfo, PackSource } from '../solver/protocol';
import type { SearchHit } from '../solver/search';
import { HomeIcon, LocateIcon, PinIcon } from './icons';
import { BUTTON, LABEL } from './styles';

interface Props {
  readonly trip: Trip;
  readonly draft: LodgingDraft;
  readonly info: PackInfo | null;
  readonly busy: boolean;
  readonly search: (source: PackSource, query: string) => Promise<readonly SearchHit[]>;
  readonly onDraft: (draft: LodgingDraft) => void;
  /** Move the map to place the pin, starting at `at`. */
  readonly onPick: (at: { lat: number; lng: number }) => void;
  readonly onSave: (lodging: Lodging | null) => void;
}

/**
 * Where the traveler sleeps in one city. Packs have no hotels or addresses, so it is placed by
 * hand: on the map, from the phone's location, or from a map app's share link; a landmark or
 * station by name moves the map close first. Stays on the traveler's devices; never shared.
 */
export function LodgingPanel(props: Props) {
  const { trip, draft, info } = props;
  const leg = trip.legs[draft.leg];
  const city = leg ? cityName(leg.source) : 'this city';
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; hits: readonly SearchHit[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const pasted = parseLocation(query);
  const source = leg?.source ?? null;
  // The latest search function, so a new one each render doesn't restart the lookup.
  const search = useRef(props.search);
  useEffect(() => {
    search.current = props.search;
  }, [props.search]);

  useEffect(() => {
    if (!source || pasted || query.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      void search.current(source, query).then((found) => {
        if (live) setFound({ query, hits: found });
      });
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [source, query, pasted]);

  const place = (point: { lat: number; lng: number }, how: 'pasted' | 'located') => {
    if (info && !inCity(point, info.center)) {
      setError(
        how === 'pasted'
          ? `That spot is far from ${city}. Check the link is for your stay in ${city}.`
          : `You’re not in ${city} right now, so place your stay on the map instead.`,
      );
      return;
    }
    setError(null);
    setQuery('');
    props.onDraft({ ...draft, point });
  };
  const locate = () => {
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        place({ lat: coords.latitude, lng: coords.longitude }, 'located');
      },
      () => {
        setLocating(false);
        setError('Couldn’t find where you are. Place your stay on the map instead.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };
  const hits = found?.query === query ? found.hits : null;
  const start = draft.point ?? (info ? { lat: info.center[1], lng: info.center[0] } : null);

  return (
    <div className="space-y-5 px-5 pt-5 pb-8">
      <div className="pr-12">
        <h2 className="text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
          Your stay in {city}
        </h2>
        <p className="mt-2 text-sm text-muted">
          Each day starts and ends there, and the plan leans toward good places nearby. It stays on
          your devices and is never in a share link.
        </p>
      </div>

      <label className={`${LABEL} block text-muted`}>
        Name
        <input
          className="mt-1.5 block w-full rounded border-2 border-ink bg-sheet px-3 py-2 text-base font-semibold tracking-normal text-ink normal-case"
          placeholder="Hotel, apartment or hostel"
          value={draft.name}
          maxLength={80}
          onChange={(e) => props.onDraft({ ...draft, name: e.target.value })}
        />
      </label>

      <section>
        <h3 className={`${LABEL} mb-2 text-muted`}>Where it is</h3>
        <div className="flex items-center gap-3 rounded-[14px] bg-sheet p-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-ink text-fresh">
            <HomeIcon className="h-5 w-5" />
          </span>
          <p className="flex-1 text-sm font-semibold">
            {draft.point ? 'Placed on the map' : 'Not placed yet'}
            {draft.point && (
              <span className="block text-xs font-medium text-muted tabular-nums">
                {draft.point.lat.toFixed(5)}, {draft.point.lng.toFixed(5)}
              </span>
            )}
          </p>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {start && (
            <button type="button" className={BUTTON.outline} onClick={() => props.onPick(start)}>
              <PinIcon className="h-4 w-4" />
              {draft.point ? 'Move it on the map' : 'Place it on the map'}
            </button>
          )}
          {'geolocation' in navigator && (
            <button type="button" className={BUTTON.quiet} disabled={locating} onClick={locate}>
              <LocateIcon className="h-4 w-4" />
              {locating ? 'Finding you…' : 'I’m there now'}
            </button>
          )}
        </div>

        <label className={`${LABEL} mt-4 block text-muted`}>
          Find it
          <input
            className="mt-1.5 block w-full rounded border-2 border-ink bg-sheet px-3 py-2 text-base font-medium tracking-normal text-ink normal-case"
            placeholder="A nearby landmark or station, or paste a map link"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError(null);
            }}
          />
        </label>
        {pasted ? (
          <button
            type="button"
            className={`${BUTTON.primary} mt-2`}
            onClick={() => place(pasted, 'pasted')}
          >
            Use this spot ({pasted.lat.toFixed(4)}, {pasted.lng.toFixed(4)})
          </button>
        ) : (
          query.trim().length >= 2 && (
            <ul className="mt-2 overflow-hidden rounded-[12px] bg-sheet">
              {hits?.length === 0 && (
                <li className="px-3 py-2.5 text-sm text-muted">
                  Nothing by that name. Try a landmark near your stay, or paste a link from your
                  maps app.
                </li>
              )}
              {hits?.map((hit) => (
                <li key={`${hit.name}:${hit.lat}`}>
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left transition hover:bg-steel"
                    onClick={() => {
                      setQuery('');
                      props.onPick({ lat: hit.lat, lng: hit.lng });
                    }}
                  >
                    <span className="block text-sm font-bold">{hit.name}</span>
                    <span className="block text-xs text-muted">
                      {hit.detail} · then move the pin to your door
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
        {error && (
          <p
            role="alert"
            className="mt-2 rounded-[12px] bg-alert-soft px-3 py-2 text-sm text-alert"
          >
            {error}
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={BUTTON.primary}
          disabled={!draft.point || props.busy}
          onClick={() =>
            draft.point &&
            props.onSave({
              name: draft.name.trim(),
              lat: draft.point.lat,
              lng: draft.point.lng,
            })
          }
        >
          Plan around it
        </button>
        {leg?.lodging && (
          <button type="button" className={BUTTON.quiet} onClick={() => props.onSave(null)}>
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

/** Over the map while placing the lodging: a pin held in the middle, and the way back. */
export function PickBar(props: {
  readonly city: string;
  readonly onCancel: () => void;
  readonly onDone: () => void;
}) {
  return (
    <>
      <svg className="wl-pick-pin" viewBox="0 0 34 46" aria-hidden="true">
        <path
          d="M17 45C17 45 2 27.5 2 17a15 15 0 0 1 30 0C32 27.5 17 45 17 45z"
          fill="#1d1f21"
          stroke="white"
          strokeWidth="3"
        />
        <path d="M10 18.5l7-6 7 6M12 17v7h10v-7" fill="none" stroke="#f5a800" strokeWidth="2.4" />
      </svg>
      <div className="pointer-events-auto absolute inset-x-3 bottom-4 z-40 mx-auto flex max-w-md items-center gap-2 rounded-[18px] bg-sheet p-3 shadow-[0_10px_30px_-10px_rgb(0_0_0/0.5)]">
        <p className="flex-1 text-sm font-semibold">
          Move the map until the pin sits on your stay in {props.city}.
        </p>
        <button type="button" className={BUTTON.quiet} onClick={props.onCancel}>
          Cancel
        </button>
        <button type="button" className={BUTTON.primary} onClick={props.onDone}>
          Use this spot
        </button>
      </div>
    </>
  );
}
