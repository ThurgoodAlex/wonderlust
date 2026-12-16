import {
  formatTime,
  TRANSFER_BUFFER_MINUTES,
  TRANSFER_MODES,
  type TransferMode,
} from '@wonderlust/engine';
import type { CSSProperties } from 'react';
import { cityName, rideLength } from '../plan/labels';
import type { PackInfos, TravelDay } from '../plan/route';
import type { Transfer, Trip } from '../plan/trip';
import { LABEL } from './styles';

const MODE_LABEL: Readonly<Record<TransferMode, string>> = {
  train: 'Train',
  bus: 'Bus',
  flight: 'Flight',
  ferry: 'Ferry',
  car: 'Car',
};

interface Props {
  readonly trip: Trip;
  readonly index: number;
  readonly travel: TravelDay | null;
  readonly packs: PackInfos;
  readonly on: boolean;
  readonly busy: boolean;
  readonly setRef: (el: HTMLElement | null) => void;
  readonly onCurrent: () => void;
  readonly onChange: (change: Partial<Transfer>) => void;
}

/**
 * The ride between two cities, in the middle of a travel day's cards (ADR-017). Shows the times
 * (typed in, or estimated and labelled so) and which halves of the day have stops; open, it lets
 * the traveler type their real times, pick stations and add or clear either half.
 */
export function TransferCard({ setRef, ...props }: Props) {
  const { trip, index, travel, on } = props;
  const transfer = trip.transfers[index];
  const fromLeg = trip.legs[index];
  const toLeg = trip.legs[index + 1];
  if (!transfer || !fromLeg || !toLeg) return null;
  const from = cityName(fromLeg.source);
  const to = cityName(toLeg.source);
  const times = travel?.times;

  return (
    <article
      ref={setRef}
      aria-label={`${MODE_LABEL[transfer.mode]} from ${from} to ${to}`}
      aria-current={on ? 'true' : undefined}
      tabIndex={on ? 0 : -1}
      className={`wl-card-in relative flex w-[min(340px,84vw)] shrink-0 snap-center flex-col rounded-[20px] bg-ink p-4 text-white transition-[transform,box-shadow] duration-300 ease-[var(--ease-spring)] ${
        on
          ? '-translate-y-1.5 shadow-[0_0_0_3px_var(--color-fresh),0_6px_0_#000,0_18px_34px_-14px_rgb(0_0_0/0.55)]'
          : 'cursor-pointer shadow-[0_4px_0_#000,0_14px_30px_-16px_rgb(0_0_0/0.45)]'
      }`}
      style={{ '--wl-delay': '0ms' } as CSSProperties}
      onClick={() => !on && props.onCurrent()}
    >
      <p className={`${LABEL} text-plate-text`}>Travel day · {MODE_LABEL[transfer.mode]}</p>
      <p className="mt-2 flex items-center gap-2 text-[20px] leading-none font-black [font-stretch:90%]">
        {from}
        <span
          aria-hidden="true"
          className="h-1 flex-1 [background:repeating-linear-gradient(90deg,#fff_0_7px,transparent_7px_12px)]"
        />
        {to}
      </p>
      {times && travel && (
        <>
          <p className="mt-2.5 text-sm font-bold tabular-nums">
            {formatTime(times.depart)} → {times.estimated ? 'about ' : ''}
            {formatTime(times.arrive)}
            <span className="font-semibold text-plate-text"> · {rideLength(times.ride)}</span>
          </p>
          <p className="mt-0.5 text-[13px] leading-snug text-plate-text">
            {travel.from.name} to {travel.to.name}
          </p>
          <p className="mt-2 text-[13px] leading-snug">
            {travel.halves.morning
              ? `Morning in ${from}, at the station by ${formatTime(times.depart - TRANSFER_BUFFER_MINUTES)}.`
              : `No stops in ${from} before the ${MODE_LABEL[transfer.mode].toLowerCase()}.`}{' '}
            {travel.halves.evening
              ? `${to} from ${formatTime(times.arrive + TRANSFER_BUFFER_MINUTES)}, after you drop your bags.`
              : `No stops in ${to}: it's a day for the journey.`}
          </p>
          {times.estimated && !on && (
            <p className="mt-2 inline-block self-start rounded-full bg-fresh px-2.5 py-1 text-xs font-black text-ink">
              Estimate · add your times
            </p>
          )}
        </>
      )}
      {transfer.note && !on && (
        <p className="mt-2 rounded-[10px] bg-ink-soft px-2.5 py-1.5 text-sm">{transfer.note}</p>
      )}
      {on && <TransferForm {...props} transfer={transfer} from={from} to={to} />}
    </article>
  );
}

function TransferForm(
  props: Omit<Props, 'setRef'> & { transfer: Transfer; from: string; to: string },
) {
  const { transfer, travel, from, to, onChange, busy } = props;
  const fromStations = props.packs[props.trip.legs[props.index]?.source ?? 'demo']?.stations ?? [];
  const toStations =
    props.packs[props.trip.legs[props.index + 1]?.source ?? 'demo']?.stations ?? [];
  const field =
    'mt-1 block w-full rounded-[10px] bg-sheet px-2 py-1.5 text-sm font-semibold text-ink';
  return (
    <div className="wl-rise-in mt-3 space-y-2.5" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="How you travel">
        {TRANSFER_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={transfer.mode === mode}
            disabled={busy}
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              transfer.mode === mode ? 'bg-fresh text-ink' : 'bg-ink-soft text-white'
            }`}
            onClick={() => onChange({ mode })}
          >
            {MODE_LABEL[mode]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <TimeField
          label="Leaves"
          value={transfer.depart}
          disabled={busy}
          onChange={(depart) => onChange({ depart })}
        />
        <TimeField
          label="Arrives"
          value={transfer.arrive}
          disabled={busy}
          onChange={(arrive) => onChange({ arrive })}
        />
      </div>
      {(fromStations.length > 1 || toStations.length > 1) && (
        <div className="grid grid-cols-2 gap-2">
          <StationField
            label={`From (${from})`}
            stations={fromStations}
            value={travel?.from.osmId ?? null}
            className={field}
            onChange={(fromStation) => onChange({ fromStation })}
          />
          <StationField
            label={`To (${to})`}
            stations={toStations}
            value={travel?.to.osmId ?? null}
            className={field}
            onChange={(toStation) => onChange({ toStation })}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <HalfToggle
          label={`Morning in ${from}`}
          planned={travel?.halves.morning ?? false}
          chosen={transfer.morning}
          disabled={busy}
          onChange={(morning) => onChange({ morning })}
        />
        <HalfToggle
          label={`Afternoon in ${to}`}
          planned={travel?.halves.evening ?? false}
          chosen={transfer.evening}
          disabled={busy}
          onChange={(evening) => onChange({ evening })}
        />
      </div>
      <label className={`${LABEL} block text-plate-text`}>
        Booking note
        <input
          className={`${field} tracking-normal normal-case`}
          placeholder="e.g. RJ 73, coach 5, seat 45"
          defaultValue={transfer.note}
          onBlur={(e) => e.target.value !== transfer.note && onChange({ note: e.target.value })}
        />
      </label>
    </div>
  );
}

function TimeField(props: {
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (minutes: number | null) => void;
}) {
  return (
    <label className={`${LABEL} block text-plate-text`}>
      {props.label}
      <input
        type="time"
        disabled={props.disabled}
        className="mt-1 block w-full rounded-[10px] bg-sheet px-2 py-1.5 text-sm font-semibold tracking-normal text-ink"
        value={props.value === null ? '' : clock(props.value)}
        onChange={(e) => props.onChange(minutes(e.target.value))}
      />
    </label>
  );
}

function StationField(props: {
  label: string;
  stations: readonly { osmId: string; name: string }[];
  value: string | null;
  className: string;
  onChange: (osmId: string) => void;
}) {
  return (
    <label className={`${LABEL} block text-plate-text`}>
      {props.label}
      <select
        className={`${props.className} tracking-normal normal-case`}
        value={props.value ?? ''}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.stations.map((s) => (
          <option key={s.osmId} value={s.osmId}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Add or clear one half of the travel day; tapping a chosen half again goes back to auto. */
function HalfToggle(props: {
  label: string;
  planned: boolean;
  chosen: boolean | null;
  disabled: boolean;
  onChange: (value: boolean | null) => void;
}) {
  const next = props.chosen === null ? !props.planned : null;
  return (
    <button
      type="button"
      aria-pressed={props.planned}
      disabled={props.disabled}
      title={
        props.chosen === null
          ? 'Set by how long the ride is'
          : 'Your choice; tap to go back to auto'
      }
      className={`rounded-full px-2.5 py-1 text-xs font-bold ${
        props.planned ? 'bg-sheet text-ink' : 'bg-ink-soft text-plate-text line-through'
      }`}
      onClick={() => props.onChange(next)}
    >
      {props.label}
      {props.chosen === null ? ' · auto' : ''}
    </button>
  );
}

function clock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function minutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}
