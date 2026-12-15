import { formatTime, type DayPlan, type Plan, type PlannedStop } from '@wonderlust/engine';
import { useEffect, useRef, useState } from 'react';
import { dateOfDay, type Trip } from '../plan/trip';
import type { PlaceInfo } from '../solver/protocol';
import { dayColor } from './dayColors';
import type { Selection } from './MapView';

const DAY_LABEL = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

interface Props {
  readonly trip: Trip;
  readonly plan: Plan;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  readonly changed: ReadonlySet<number>;
  readonly selected: Selection | null;
  readonly busy: boolean;
  readonly onSelect: (selection: Selection) => void;
  readonly onPin: (place: number, dayIndex: number) => void;
  readonly onRemove: (place: number, dayIndex: number) => void;
  readonly onNote: (osmId: string, note: string) => void;
  readonly onVisited: (stop: PlannedStop, dayIndex: number) => void;
}

/** The day-by-day plan with each stop's why (PRD US-005, US-010 to US-012). */
export function PlanList(props: Props) {
  const { plan, trip } = props;
  const unplaced = plan.warnings.filter((w) => w.kind === 'pinUnplaced');
  return (
    <div className="space-y-6">
      {unplaced.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {unplaced.length === 1 ? 'A pinned place' : `${unplaced.length} pinned places`} couldn't
          fit {unplaced.length === 1 ? 'its day' : 'their days'} (closed that day, or the day is
          full). Unpin something or try another pace.
        </p>
      )}
      {plan.days.map((day) => (
        <Day
          key={day.dayIndex}
          day={day}
          date={dateOfDay(trip.startDate, day.dayIndex)}
          {...props}
        />
      ))}
    </div>
  );
}

function Day({ day, date, ...props }: Props & { day: DayPlan; date: Date }) {
  const busyMinutes = Math.round(day.walkMinutes + day.visitMinutes);
  return (
    <section aria-label={`Day ${day.dayIndex + 1}`}>
      <header className="mb-2 flex items-baseline gap-2 border-b border-stone-200 pb-1.5">
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: dayColor(day.dayIndex) }}
        />
        <h3 className="font-semibold text-stone-800">
          Day {day.dayIndex + 1}{' '}
          <span className="font-normal text-stone-500">· {DAY_LABEL.format(date)}</span>
        </h3>
        <span className="ml-auto text-xs whitespace-nowrap text-stone-500">
          {hours(busyMinutes)} busy · {Math.round(day.walkMinutes)} min walking
        </span>
      </header>
      {day.stops.length === 0 ? (
        <p className="text-sm text-stone-500">Nothing open fits this day with these preferences.</p>
      ) : (
        <ol className="space-y-1">
          {day.stops.map((stop, i) => (
            <li key={stop.place}>
              {i > 0 && (
                <p className="py-0.5 pl-9 text-xs text-stone-400">
                  {Math.max(1, Math.round(stop.walkMinutesFromPrevious))} min walk
                </p>
              )}
              <Stop stop={stop} index={i} dayIndex={day.dayIndex} {...props} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Stop({
  stop,
  index,
  dayIndex,
  trip,
  places,
  changed,
  selected,
  busy,
  onSelect,
  onPin,
  onRemove,
  onNote,
  onVisited,
}: Props & { stop: PlannedStop; index: number; dayIndex: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const isSelected = selected?.place === stop.place;
  const note = trip.notes[stop.osmId] ?? '';
  const visited = stop.osmId in trip.visited;
  const [editing, setEditing] = useState(false);
  const info = places[stop.place];

  useEffect(() => {
    if (isSelected) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [isSelected]);

  return (
    <div
      ref={ref}
      className={`flex gap-3 rounded-lg p-2 transition-colors ${
        isSelected ? 'bg-teal-50 ring-1 ring-teal-600' : 'hover:bg-stone-100'
      }`}
      onClick={() => onSelect({ dayIndex, place: stop.place })}
    >
      <span
        className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
        style={{ background: dayColor(dayIndex) }}
      >
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xs text-stone-500 tabular-nums">
            {formatTime(stop.start)}–{formatTime(stop.end)}
          </span>
          <h4 className="font-medium text-stone-900">{stop.name}</h4>
          {stop.role !== 'visit' && (
            <Badge tone="amber">{stop.role === 'lunch' ? 'Lunch' : 'Dinner'}</Badge>
          )}
          {stop.pinned && <Badge tone="teal">Pinned</Badge>}
          {changed.has(stop.place) && <Badge tone="violet">New</Badge>}
          {visited && <Badge tone="teal">✓ Visited</Badge>}
        </div>
        <p className="text-xs text-stone-500">
          {stop.category}
          {info?.neighborhood ? ` · ${info.neighborhood}` : ''}
          {info?.openingHours && info.openingHours !== 'demo' ? ` · ${info.openingHours}` : ''}
        </p>
        <p className="mt-1 text-sm text-stone-700">{stop.why}</p>

        {editing ? (
          <textarea
            autoFocus
            className="mt-2 block w-full rounded-md border border-stone-300 p-2 text-sm"
            rows={2}
            placeholder="Your note"
            defaultValue={note}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              onNote(stop.osmId, e.target.value);
              setEditing(false);
            }}
          />
        ) : (
          note && (
            <p className="mt-1.5 rounded bg-yellow-50 px-2 py-1 text-sm text-stone-800">{note}</p>
          )
        )}

        <div className="mt-1.5 flex gap-1">
          <Action
            label={visited ? 'Not visited' : 'Visited'}
            title={
              visited
                ? 'Take this stop off your travel board'
                : 'Add this stop to your travel board'
            }
            onClick={() => onVisited(stop, dayIndex)}
          />
          <Action
            label={stop.pinned ? 'Unpin' : 'Pin'}
            title={
              stop.pinned ? 'Let the planner move or drop this stop' : 'Keep this stop on this day'
            }
            disabled={busy}
            onClick={() => onPin(stop.place, dayIndex)}
          />
          <Action
            label={note ? 'Edit note' : 'Add note'}
            title="Notes are saved on this device"
            onClick={() => setEditing(true)}
          />
          <Action
            label="Remove"
            title="Never plan this place; re-plan the rest of the day"
            disabled={busy}
            onClick={() => onRemove(stop.place, dayIndex)}
          />
        </div>
      </div>
    </div>
  );
}

function Action(props: { label: string; title: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={props.title}
      disabled={props.disabled}
      className="rounded px-2 py-0.5 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-40"
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      {props.label}
    </button>
  );
}

const TONES = {
  amber: 'bg-amber-100 text-amber-900',
  teal: 'bg-teal-100 text-teal-900',
  violet: 'bg-violet-100 text-violet-900',
} as const;

function Badge({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return (
    <span className={`rounded px-1.5 text-[11px] font-medium ${TONES[tone]}`}>{children}</span>
  );
}

function hours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}
