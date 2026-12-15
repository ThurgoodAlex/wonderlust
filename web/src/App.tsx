import { useMemo, useState } from 'react';
import { MapView, type Selection } from './components/MapView';
import { PlanList } from './components/PlanList';
import { PreferencesPanel } from './components/PreferencesPanel';
import { TripCardDialog } from './components/TripCardDialog';
import { buildCardModel } from './card/model';
import { setNote, tripTitle, type Trip } from './plan/trip';
import type { PackInfo } from './solver/protocol';
import { useTripPlanner } from './plan/useTripPlanner';

export function App() {
  const planner = useTripPlanner();
  const { trip, pack, status, notice } = planner;
  const [selected, setSelected] = useState<Selection | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const busy = status.kind === 'solving' || status.kind === 'loading';
  const city = pack?.city ?? '';

  return (
    <div className="flex h-dvh flex-col bg-stone-50 text-stone-800 lg:flex-row">
      <aside className="flex min-h-0 flex-1 flex-col border-stone-200 lg:w-[30rem] lg:flex-none lg:border-r">
        <header className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
          <h1 className="text-lg font-semibold tracking-tight text-teal-800">Wonderlust</h1>
          {trip && (
            <select
              aria-label="Saved trips"
              className="ml-auto max-w-48 truncate rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
              value={trip.id}
              onChange={(e) => {
                setSelected(null);
                if (e.target.value === 'new') planner.startTrip();
                else planner.openTrip(e.target.value);
              }}
            >
              {!planner.trips.some((t) => t.id === trip.id) && (
                <option value={trip.id}>{tripTitle(trip, city)}</option>
              )}
              {planner.trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id === trip.id
                    ? tripTitle(trip, city)
                    : tripTitle(t, t.source === 'demo' ? 'Demo city' : 'Prague')}
                </option>
              ))}
              <option value="new">+ New trip</option>
            </select>
          )}
          {trip && planner.trips.some((t) => t.id === trip.id) && (
            <button
              type="button"
              className="rounded px-2 py-1 text-xs text-stone-500 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                if (window.confirm(`Delete “${tripTitle(trip, city)}” from this device?`)) {
                  setSelected(null);
                  void planner.removeTrip(trip.id);
                }
              }}
            >
              Delete
            </button>
          )}
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {notice && (
            <div className="flex gap-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
              <p>
                The Prague pack hasn&apos;t been built yet, so this trip uses a fictional demo city.
                Pick Prague again once the pack is published.
              </p>
              <button
                type="button"
                className="self-start text-sky-700"
                onClick={planner.dismissNotice}
              >
                ✕
              </button>
            </div>
          )}
          {pack?.demo && (
            <p className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">
              <strong>Demo data.</strong> These places are made up, for trying the planner out. They
              sit in the open sea on the map so they can&apos;t be mistaken for real ones.
            </p>
          )}
          {trip && (
            <>
              <input
                aria-label="Trip title"
                className="w-full border-b border-transparent bg-transparent text-xl font-semibold text-stone-900 outline-none placeholder:text-stone-400 focus:border-stone-300"
                placeholder={tripTitle({ ...trip, title: '' }, city)}
                value={trip.title}
                onChange={(e) => planner.updateDetails((t) => ({ ...t, title: e.target.value }))}
              />
              <PreferencesPanel trip={trip} onChange={planner.updateInputs} />
              <div className="flex items-center gap-2">
                <StatusLine status={status} />
                {trip.plan && pack && (
                  <button
                    type="button"
                    className="ml-auto shrink-0 rounded-md border border-teal-700 px-3 py-1 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-40"
                    disabled={busy}
                    onClick={() => setCardOpen(true)}
                  >
                    Trip card
                  </button>
                )}
              </div>
              {trip.plan && (
                <PlanList
                  trip={trip}
                  plan={trip.plan}
                  places={trip.places}
                  changed={planner.changed}
                  selected={selected}
                  busy={busy}
                  onSelect={setSelected}
                  onPin={planner.togglePin}
                  onRemove={(place, dayIndex) => {
                    setSelected(null);
                    planner.removeStop(place, dayIndex);
                  }}
                  onNote={(osmId, note) => planner.updateDetails((t) => setNote(t, osmId, note))}
                />
              )}
            </>
          )}
        </div>
        {pack && (
          <footer className="border-t border-stone-200 px-4 py-2 text-[11px] text-stone-500">
            Places: {pack.attribution}
            {pack.osmTimestamp && `, data as of ${pack.osmTimestamp.slice(0, 10)}`}. Trips are saved
            only on this device.
          </footer>
        )}
      </aside>
      {cardOpen && trip && pack && (
        <CardDialog trip={trip} pack={pack} onClose={() => setCardOpen(false)} />
      )}
      <main className="h-[40dvh] shrink-0 lg:h-auto lg:flex-1">
        <MapView
          plan={trip?.plan ?? null}
          places={trip?.places ?? {}}
          center={pack?.center ?? null}
          selected={selected}
          onSelect={setSelected}
        />
      </main>
    </div>
  );
}

function CardDialog({ trip, pack, onClose }: { trip: Trip; pack: PackInfo; onClose: () => void }) {
  const model = useMemo(
    () => buildCardModel(trip, { city: pack.city, attribution: pack.attribution, demo: pack.demo }),
    [trip, pack],
  );
  return model ? <TripCardDialog model={model} onClose={onClose} /> : null;
}

function StatusLine({ status }: { status: ReturnType<typeof useTripPlanner>['status'] }) {
  switch (status.kind) {
    case 'loading':
      return <p className="text-sm text-stone-500">Loading the city…</p>;
    case 'solving':
      return <p className="text-sm text-stone-500">Planning…</p>;
    case 'error':
      return (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{status.message}</p>
      );
    case 'ready':
      return status.milliseconds === null ? null : (
        <p className="text-xs text-stone-400">
          Planned on this device in {Math.max(1, Math.round(status.milliseconds))} ms.
        </p>
      );
  }
}
