import { INTERESTS, type Interest, type Pace } from '@wonderlust/engine';
import { MAX_DAYS, withDays, type Trip } from '../plan/trip';
import { PACK_SOURCES } from '../solver/packs';
import type { PackSource } from '../solver/protocol';

const INTEREST_LABELS: Readonly<Record<Interest, string>> = {
  museums: 'Museums',
  art: 'Art',
  history: 'History',
  viewpoints: 'Viewpoints',
  parks: 'Parks',
  bookshops: 'Bookshops',
  vintage: 'Vintage & records',
  markets: 'Markets',
  cafes: 'Cafés',
  food: 'Food',
  nightlife: 'Nightlife',
};

const PACES: readonly { pace: Pace; label: string }[] = [
  { pace: 'relaxed', label: 'Relaxed' },
  { pace: 'normal', label: 'Normal' },
  { pace: 'packed', label: 'Packed' },
];

const MAX_WEIGHT = 3;
const WEIGHT_WORDS = ['', 'Like', 'Really like', 'Love'];

interface Props {
  readonly trip: Trip;
  readonly onChange: (change: (t: Trip) => Trip) => void;
}

/** Preference chips and trip basics (PRD US-001, US-002). Every change re-solves the plan. */
export function PreferencesPanel({ trip, onChange }: Props) {
  const prefs = trip.preferences;
  const setPrefs = (patch: Partial<Trip['preferences']>) =>
    onChange((t) => ({ ...t, preferences: { ...t.preferences, ...patch } }));

  return (
    <section className="space-y-4" aria-label="Trip preferences">
      <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
        <label className="text-xs font-medium text-stone-500">
          City
          <select
            className="mt-1 block w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-800"
            value={trip.source}
            onChange={(e) => onChange((t) => ({ ...t, source: e.target.value as PackSource }))}
          >
            {PACK_SOURCES.map((p) => (
              <option key={p.source} value={p.source}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-stone-500">
          Start
          <input
            type="date"
            className="mt-1 block rounded-md border border-stone-300 bg-white px-2 py-1 text-sm text-stone-800"
            value={trip.startDate}
            onChange={(e) =>
              e.target.value && onChange((t) => ({ ...t, startDate: e.target.value }))
            }
          />
        </label>
        <label className="text-xs font-medium text-stone-500">
          Days
          <input
            type="number"
            min={1}
            max={MAX_DAYS}
            className="mt-1 block w-16 rounded-md border border-stone-300 bg-white px-2 py-1 text-sm text-stone-800"
            value={trip.days}
            onChange={(e) => {
              const days = Number(e.target.value);
              if (days >= 1) onChange((t) => withDays(t, days));
            }}
          />
        </label>
      </div>

      <div>
        <h2 className="mb-1.5 text-xs font-medium text-stone-500">Pace</h2>
        <div className="inline-flex rounded-lg bg-stone-200 p-0.5" role="radiogroup">
          {PACES.map(({ pace, label }) => (
            <button
              key={pace}
              type="button"
              role="radio"
              aria-checked={prefs.pace === pace}
              className={`rounded-md px-3 py-1 text-sm ${
                prefs.pace === pace
                  ? 'bg-white font-medium text-teal-800 shadow-sm'
                  : 'text-stone-600'
              }`}
              onClick={() => setPrefs({ pace })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-1.5 text-xs font-medium text-stone-500">
          What are you into? <span className="font-normal">Tap again to like it more.</span>
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {INTERESTS.map((interest) => {
            const weight = prefs.interests[interest] ?? 0;
            const next = (weight + 1) % (MAX_WEIGHT + 1);
            return (
              <button
                key={interest}
                type="button"
                aria-pressed={weight > 0}
                title={weight ? WEIGHT_WORDS[weight] : 'Not a priority'}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
                  weight
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:border-teal-600'
                }`}
                onClick={() => setPrefs({ interests: { ...prefs.interests, [interest]: next } })}
              >
                {INTEREST_LABELS[interest]}
                {weight > 0 && (
                  <span aria-label={`${WEIGHT_WORDS[weight]}`} className="tracking-tighter">
                    {'●'.repeat(weight)}
                    <span className="opacity-40">{'●'.repeat(MAX_WEIGHT - weight)}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-700">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-teal-700"
            checked={prefs.noChains}
            onChange={(e) => setPrefs({ noChains: e.target.checked })}
          />
          No chains
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-teal-700"
            checked={prefs.offBeatenPath}
            onChange={(e) => setPrefs({ offBeatenPath: e.target.checked })}
          />
          Off the beaten path
        </label>
      </div>
    </section>
  );
}
