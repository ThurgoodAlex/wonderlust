import { LATE_MINUTES, type RestOfDayOptions } from '../solver/restOfDay';
import type { DayPlan } from '../solver/solve';
import { formatTime } from './why';

const BECAUSE: Readonly<Record<RestOfDayOptions['adjust'], string>> = {
  tired: "because you're tired",
  rain: "because it's raining",
  late: `because you were running late: the rest of today moves ${LATE_MINUTES} min later`,
  more: 'with more time',
  hungry: 'because you were hungry',
  coffee: 'for a coffee break',
  here: 'from where you were',
};

/**
 * One plain sentence or three on how re-planning the rest of a day changed it: why, what comes
 * next when food was asked for, and which stops were dropped and added. Each stop's own `why`
 * still says why it was picked.
 */
export function describeShift(before: DayPlan, after: DayPlan, options: RestOfDayOptions): string {
  const was = new Set(before.stops.map((s) => s.place));
  const now = new Set(after.stops.map((s) => s.place));
  const dropped = before.stops.filter((s) => !now.has(s.place)).map((s) => s.name);
  const added = after.stops.filter((s) => !was.has(s.place)).map((s) => s.name);
  const parts = [`Re-planned at ${formatTime(options.now)} ${BECAUSE[options.adjust]}`];
  const next = after.stops.find((s) => s.start >= options.now);
  if ((options.adjust === 'hungry' || options.adjust === 'coffee') && next) {
    parts[0] += `: ${next.name} is next`;
  }
  if (dropped.length) parts.push(`Dropped ${list(dropped)}`);
  if (added.length) parts.push(`Added ${list(added)}`);
  if (!dropped.length && !added.length) {
    parts.push(
      options.adjust === 'more'
        ? 'Nothing else fits today, so the plan stays as it was'
        : 'Same stops, new times',
    );
  }
  // Place names can end in a full stop themselves ("Karel IV.").
  return parts.map((p) => (p.endsWith('.') ? p : `${p}.`)).join(' ');
}

function list(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}
