import { createPortal } from 'react-dom';
import { dayHeading } from '../plan/outline';
import { calendarIndex, moveTargets, type LegDay, type Trip } from '../plan/trip';
import { DayBadge } from './ui';
import type { Dragging } from './useStopDrag';

/** The other days of the stop's city, as drop targets, over the top of the screen while dragging. */
export function MoveTray({ trip, dragging }: { trip: Trip; dragging: Dragging }) {
  const days = moveTargets(trip, dragging.part);
  return createPortal(
    <>
      <div
        role="dialog"
        aria-label={`Move ${dragging.name} to another day`}
        className="wl-drop-in fixed inset-x-2.5 top-2.5 z-50 mx-auto max-w-xl rounded-[18px] bg-ink p-2.5 text-white shadow-[0_12px_30px_-10px_rgb(0_0_0/0.6)] select-none"
      >
        <p className="px-1 pb-2 text-xs font-extrabold">
          {days.length > 0 ? 'Drop on a day to move it there' : 'This city has no other day'}
        </p>
        <div className="flex gap-2 overflow-x-auto">
          {days.map((day) => (
            <DayTile
              key={day}
              trip={trip}
              part={{ ...dragging.part, dayIndex: day }}
              on={dragging.over === day}
              drop
            />
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-50 max-w-56 -translate-x-1/2 -translate-y-[130%] truncate rounded-full bg-sheet px-3 py-1.5 text-sm font-extrabold text-ink shadow-[0_6px_20px_-6px_rgb(0_0_0/0.5)]"
        style={{ left: dragging.x, top: dragging.y }}
      >
        {dragging.name}
      </div>
    </>,
    document.body,
  );
}

/** "Move to": the same days as buttons, for a tap instead of a drag (and for keyboards). */
export function MoveChooser(props: {
  trip: Trip;
  part: LegDay;
  busy: boolean;
  onMove: (toDay: number) => void;
}) {
  const days = moveTargets(props.trip, props.part);
  if (days.length === 0) return null;
  return (
    <div className="wl-rise-in mt-2 rounded-[14px] bg-steel p-2">
      <p className="px-1 pb-1.5 text-xs font-extrabold">Move to another day</p>
      <div className="flex flex-wrap gap-1.5">
        {days.map((day) => (
          <DayTile
            key={day}
            trip={props.trip}
            part={{ ...props.part, dayIndex: day }}
            on={false}
            disabled={props.busy}
            onClick={() => props.onMove(day)}
          />
        ))}
      </div>
    </div>
  );
}

function DayTile(props: {
  trip: Trip;
  part: LegDay;
  on: boolean;
  drop?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const index = calendarIndex(props.trip, props.part);
  const heading = dayHeading(props.trip, index);
  const stops = props.trip.legs[props.part.leg]?.plan?.days[props.part.dayIndex]?.stops.length ?? 0;
  const tone = props.drop
    ? props.on
      ? 'bg-fresh text-ink scale-105'
      : 'bg-white/12 text-white'
    : 'bg-sheet text-ink hover:bg-rail';
  return (
    <button
      type="button"
      data-drop-day={props.drop ? props.part.dayIndex : undefined}
      disabled={props.disabled}
      className={`flex min-h-12 shrink-0 items-center gap-2 rounded-[12px] px-3 py-1.5 text-left transition duration-150 disabled:opacity-40 ${tone}`}
      onClick={props.onClick}
    >
      <DayBadge dayIndex={index} />
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-extrabold whitespace-nowrap">{heading.short}</span>
        <span className="text-[11px] font-semibold whitespace-nowrap opacity-75">
          {stops} {stops === 1 ? 'stop' : 'stops'}
        </span>
      </span>
    </button>
  );
}
