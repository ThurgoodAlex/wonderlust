import { INTERESTS, type Interest } from '@wonderlust/engine';
import { useRef, useState, type PointerEvent } from 'react';
import { BUDGET_OPTIONS, cityName, INTEREST_LABELS, nightsLabel, PACES } from '../plan/labels';
import {
  dateOfDay,
  MAX_DAYS,
  MAX_LEGS,
  minLegDays,
  newLeg,
  reorderLeg,
  toggleCity,
  tripDays,
  withLegDays,
  withLegs,
  type Trip,
} from '../plan/trip';
import { PACK_SOURCES } from '../solver/packs';
import type { PackSource } from '../solver/protocol';
import { CheckIcon, GripIcon } from './icons';
import { LABEL } from './styles';

const MAX_WEIGHT = 3;
const WEIGHT_WORDS = ['Not a priority', 'Like', 'Really like', 'Love'];

interface Props {
  readonly trip: Trip;
  readonly onChange: (change: (t: Trip) => Trip) => void;
}

/**
 * Where the trip goes: every city as a tile. Tap cities in the order you'll visit them (tap
 * again to drop one); with more than one, the route below sets nights and drags into order.
 */
export function CityPicker({ trip, onChange }: Props) {
  const order = new Map(trip.legs.map((leg, i) => [leg.source, i]));
  const demo = order.has('demo');
  const tap = (source: PackSource) =>
    onChange((t) =>
      // The fictional demo city is a trip on its own, never a stop on a real route.
      source === 'demo' || t.legs.some((leg) => leg.source === 'demo')
        ? withLegs(t, [newLeg(source, t.legs[0]?.days ?? 1)])
        : toggleCity(t, source),
    );
  const full = trip.legs.length >= MAX_LEGS;
  return (
    <div className="space-y-4">
      <div>
        <p className={`${LABEL} mb-2 text-muted`}>
          {trip.legs.length > 1
            ? 'Tap a city to add or drop it'
            : 'Tap more cities to visit them in that order'}
        </p>
        <div
          role="group"
          aria-label="Cities"
          className="grid grid-cols-3 gap-1.5 sm:grid-cols-2 sm:gap-2"
        >
          {PACK_SOURCES.map((p) => {
            const at = order.get(p.source);
            const on = at !== undefined;
            const multi = trip.legs.length > 1;
            return (
              <button
                key={p.source}
                type="button"
                aria-pressed={on}
                disabled={!on && full && !demo && p.source !== 'demo'}
                className={`flex min-h-11 items-center gap-1.5 rounded-md border-2 px-1.5 py-1.5 text-left sm:min-h-14 sm:gap-2.5 sm:px-3 sm:py-2.5 transition duration-200 ease-[var(--ease-spring)] active:scale-95 disabled:opacity-40 ${
                  on ? 'border-ink bg-ink text-white' : 'border-rail bg-sheet hover:border-ink'
                } ${p.source === 'demo' ? 'border-dashed sm:col-span-2' : ''}`}
                onClick={() => tap(p.source)}
              >
                <span
                  aria-hidden="true"
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-black sm:h-7 sm:w-7 sm:text-sm ${
                    on ? 'bg-sheet text-ink' : 'border-2 border-dashed border-muted text-muted'
                  }`}
                >
                  {on ? multi ? at + 1 : <CheckIcon className="h-3.5 w-3.5" /> : '+'}
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[13px] font-extrabold sm:text-base">
                    {cityName(p.source)}
                  </span>
                  {p.label !== cityName(p.source) && (
                    <span
                      className={`hidden truncate text-xs sm:block ${on ? 'text-white/70' : 'text-muted'}`}
                    >
                      {p.label.replace(/^.*\((.*)\)$/, '$1')}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {trip.legs.length > 1 && <RouteList trip={trip} onChange={onChange} />}
    </div>
  );
}

/**
 * The route in order: drag a city by its handle (or use the arrow keys on it) to reorder,
 * and set nights in each. The order only changes on drop, so the plan re-solves once.
 */
export function RouteList({ trip, onChange }: Props) {
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; y0: number } | null>(
    null,
  );
  // Where each city shows while dragging: the dragged one in its new slot.
  const shown = trip.legs.map((_, i) => i);
  if (drag) {
    shown.splice(drag.from, 1);
    shown.splice(drag.to, 0, drag.from);
  }
  const slotAt = (y: number) => {
    const rects = items.current.map((el) => el?.getBoundingClientRect());
    let slot = 0;
    rects.forEach((r, i) => {
      if (r && i !== drag?.from && y > r.top + r.height / 2) slot += 1;
    });
    return Math.min(slot, trip.legs.length - 1);
  };

  return (
    <div>
      <p className={`${LABEL} mb-2 text-muted`}>Route · drag to reorder</p>
      <ol aria-label="Route" className="space-y-1.5">
        {shown.map((legIndex, slot) => {
          const leg = trip.legs[legIndex];
          if (!leg) return null;
          const name = cityName(leg.source);
          const lifted = drag?.from === legIndex;
          const next = shown[slot + 1];
          return (
            <li
              key={leg.source}
              ref={(el) => {
                items.current[legIndex] = el;
              }}
              className={`relative flex items-center gap-2 rounded-md bg-sheet py-1.5 pr-2 pl-1 ring-1 ring-rail transition-shadow ${
                lifted ? 'z-10 shadow-[0_10px_24px_-10px_rgb(0_0_0/0.5)] ring-2 ring-ink' : ''
              }`}
            >
              <button
                type="button"
                aria-label={`Reorder ${name}: drag, or press the up and down arrow keys`}
                className="grid h-10 w-8 shrink-0 cursor-grab touch-none place-items-center rounded text-muted hover:bg-steel hover:text-ink active:cursor-grabbing"
                onPointerDown={(e: PointerEvent) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ from: legIndex, to: legIndex, dy: 0, y0: e.clientY });
                }}
                onPointerMove={(e: PointerEvent) =>
                  drag && setDrag({ ...drag, dy: e.clientY - drag.y0, to: slotAt(e.clientY) })
                }
                onPointerUp={() => {
                  if (drag && drag.to !== drag.from) {
                    const { from, to } = drag;
                    onChange((t) => reorderLeg(t, from, to));
                  }
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  onChange((t) => reorderLeg(t, legIndex, legIndex + step));
                }}
              >
                <GripIcon className="h-5 w-5" />
              </button>
              <span
                aria-hidden="true"
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-black text-white"
              >
                {slot + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-base font-extrabold">{name}</span>
              <div className="flex shrink-0 items-center rounded border-2 border-ink bg-sheet">
                <Stepper
                  label={`One night fewer in ${name}`}
                  disabled={leg.days <= minLegDays(trip)}
                  onClick={() => onChange((t) => withLegDays(t, legIndex, leg.days - 1))}
                >
                  −
                </Stepper>
                <span
                  className="w-16 text-center text-sm font-extrabold tabular-nums"
                  aria-live="polite"
                >
                  {nightsLabel(leg.days)}
                </span>
                <Stepper
                  label={`One night more in ${name}`}
                  disabled={leg.days >= MAX_DAYS}
                  onClick={() => onChange((t) => withLegDays(t, legIndex, leg.days + 1))}
                >
                  +
                </Stepper>
              </div>
              {next !== undefined && !drag && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-[9px] left-[46px] z-[1] rounded-full bg-steel px-1.5 text-[10px] leading-4 font-bold text-muted"
                >
                  {MODE_WORD[trip.transfers[slot]?.mode ?? 'train']}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-muted">
        Set train times on each travel day once the trip is planned.
      </p>
    </div>
  );
}

const MODE_WORD = { train: 'Train', bus: 'Bus', flight: 'Flight', ferry: 'Ferry', car: 'Car' };

/** When: the first day, and for a one-city trip how many days. */
export function DatesPicker({ trip, onChange }: Props) {
  const single = trip.legs.length === 1;
  const days = single ? (trip.legs[0]?.days ?? 1) : tripDays(trip);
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
      {single ? (
        <div>
          <span className={`${LABEL} text-muted`}>Days</span>
          <div className="mt-1.5 flex items-center rounded border-2 border-ink bg-sheet">
            <Stepper
              label="One day fewer"
              disabled={days <= 1}
              onClick={() => onChange((t) => withLegDays(t, 0, days - 1))}
            >
              −
            </Stepper>
            <span
              className="w-10 text-center text-lg font-extrabold tabular-nums"
              aria-live="polite"
            >
              {days}
            </span>
            <Stepper
              label="One day more"
              disabled={days >= MAX_DAYS}
              onClick={() => onChange((t) => withLegDays(t, 0, days + 1))}
            >
              +
            </Stepper>
          </div>
        </div>
      ) : (
        <p className="pb-2 text-sm font-bold text-muted">
          {days} days, until {LONG_DATE.format(dateOfDay(trip.startDate, days - 1))}. Set nights per
          city under Where.
        </p>
      )}
    </div>
  );
}

const LONG_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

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
