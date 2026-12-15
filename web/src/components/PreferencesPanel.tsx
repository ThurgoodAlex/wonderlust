import { INTERESTS, type Interest } from '@wonderlust/engine';
import { useState } from 'react';
import { BUDGET_OPTIONS, INTEREST_LABELS, PACES } from '../plan/labels';
import { MAX_DAYS, withDays, type Trip } from '../plan/trip';
import { PACK_SOURCES } from '../solver/packs';
import { CheckIcon } from './icons';
import { LABEL } from './styles';

const MAX_WEIGHT = 3;
const WEIGHT_WORDS = ['Not a priority', 'Like', 'Really like', 'Love'];

interface Props {
  readonly trip: Trip;
  readonly onChange: (change: (t: Trip) => Trip) => void;
}

/** Where the trip goes: one big choice per city pack. */
export function CityPicker({ trip, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="City" className="grid gap-2">
      {PACK_SOURCES.map((p) => {
        const on = trip.source === p.source;
        return (
          <button
            key={p.source}
            type="button"
            role="radio"
            aria-checked={on}
            className={`flex items-center gap-3 rounded-md border-2 px-4 py-3 text-left transition active:scale-[0.99] ${
              on ? 'border-ink bg-sheet' : 'border-transparent bg-sheet/60 hover:border-rail'
            }`}
            onClick={() => onChange((t) => ({ ...t, source: p.source }))}
          >
            <span
              className={`grid h-6 w-6 place-items-center rounded-full border-4 border-ink transition ${
                on ? 'bg-ink text-white' : 'bg-sheet'
              }`}
            >
              {on && <CheckIcon className="h-3 w-3" />}
            </span>
            <span className="font-extrabold">{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** When: the first day and how many days. */
export function DatesPicker({ trip, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <label className={`${LABEL} text-muted`}>
        First day
        <input
          type="date"
          className="mt-1.5 block rounded border-2 border-ink bg-sheet px-3 py-2 text-base font-semibold tracking-normal text-ink normal-case"
          value={trip.startDate}
          onChange={(e) => e.target.value && onChange((t) => ({ ...t, startDate: e.target.value }))}
        />
      </label>
      <div>
        <span className={`${LABEL} text-muted`}>Days</span>
        <div className="mt-1.5 flex items-center rounded border-2 border-ink bg-sheet">
          <Stepper
            label="One day fewer"
            disabled={trip.days <= 1}
            onClick={() => onChange((t) => withDays(t, t.days - 1))}
          >
            −
          </Stepper>
          <span className="w-10 text-center text-lg font-extrabold tabular-nums" aria-live="polite">
            {trip.days}
          </span>
          <Stepper
            label="One day more"
            disabled={trip.days >= MAX_DAYS}
            onClick={() => onChange((t) => withDays(t, t.days + 1))}
          >
            +
          </Stepper>
        </div>
      </div>
    </div>
  );
}

function Stepper(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      className="h-10 w-10 text-xl font-bold transition hover:bg-steel active:scale-90 disabled:opacity-30"
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

/** What the planner optimises for: pace, budget, interests and the two filters (PRD US-001, US-002). */
export function TastePicker({ trip, onChange }: Props) {
  const prefs = trip.preferences;
  const [bounced, setBounced] = useState<Interest | null>(null);
  const setPrefs = (patch: Partial<Trip['preferences']>) =>
    onChange((t) => ({ ...t, preferences: { ...t.preferences, ...patch } }));

  return (
    <div className="space-y-5">
      <Choice
        title="Pace"
        options={PACES.map((p) => ({ key: p.pace, label: p.label, hint: p.hint }))}
        value={prefs.pace}
        onChange={(pace) => setPrefs({ pace })}
      />

      <Choice
        title="Budget"
        options={BUDGET_OPTIONS.map((b) => ({ key: b.budget, label: b.label, hint: b.hint }))}
        value={prefs.budget ?? 'mid'}
        onChange={(budget) => setPrefs({ budget })}
      />

      <div>
        <h3 className={`${LABEL} mb-2 text-muted`}>
          What are you into?{' '}
          <span className="font-medium tracking-normal normal-case">
            Tap again to like it more.
          </span>
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {INTERESTS.map((interest) => {
            const weight = prefs.interests[interest] ?? 0;
            const next = (weight + 1) % (MAX_WEIGHT + 1);
            return (
              <button
                key={interest}
                type="button"
                aria-pressed={weight > 0}
                aria-label={`${INTEREST_LABELS[interest]}: ${WEIGHT_WORDS[weight]}`}
                className={`flex items-center gap-2 rounded-full border-2 px-3 py-1.5 text-sm font-bold transition active:scale-95 ${
                  weight ? 'border-ink bg-ink text-white' : 'border-rail bg-sheet hover:border-ink'
                }`}
                onClick={() => {
                  setPrefs({ interests: { ...prefs.interests, [interest]: next } });
                  setBounced(interest);
                }}
              >
                {INTEREST_LABELS[interest]}
                {weight > 0 && (
                  <span
                    key={`${interest}-${weight}`}
                    aria-hidden="true"
                    className={`flex gap-0.5 ${bounced === interest ? 'wl-bounce' : ''}`}
                  >
                    {Array.from({ length: MAX_WEIGHT }, (_, i) => (
                      <span
                        key={i}
                        className={`h-1.5 w-1.5 rounded-full ${i < weight ? 'bg-fresh' : 'bg-white/30'}`}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
        <Toggle
          label="No chains"
          on={prefs.noChains}
          onChange={(noChains) => setPrefs({ noChains })}
        />
        <Toggle
          label="Off the beaten path"
          on={prefs.offBeatenPath}
          onChange={(offBeatenPath) => setPrefs({ offBeatenPath })}
        />
      </div>
    </div>
  );
}

/** A row of three big radio buttons with a hint under each label. */
function Choice<K extends string>(props: {
  title: string;
  options: readonly { key: K; label: string; hint: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div>
      <h3 className={`${LABEL} mb-2 text-muted`}>{props.title}</h3>
      <div role="radiogroup" aria-label={props.title} className="grid grid-cols-3 gap-1.5">
        {props.options.map(({ key, label, hint }) => {
          const on = props.value === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              className={`rounded border-2 px-2 py-2 text-left transition active:scale-[0.97] ${
                on ? 'border-ink bg-ink text-white' : 'border-rail bg-sheet hover:border-ink'
              }`}
              onClick={() => props.onChange(key)}
            >
              <span className="block text-sm font-extrabold">{label}</span>
              <span
                className={`block text-[11px] leading-tight ${on ? 'text-rail' : 'text-muted'}`}
              >
                {hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Toggle(props: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2">
      <input
        type="checkbox"
        className="peer sr-only"
        checked={props.on}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative h-6 w-10 rounded-full bg-rail transition peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-ink after:absolute after:top-1 after:left-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform after:duration-300 after:ease-[var(--ease-spring)] peer-checked:after:translate-x-4"
      />
      {props.label}
    </label>
  );
}
