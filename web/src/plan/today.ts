import type { DayItem } from './dayView';

type StopItem = Extract<DayItem, { kind: 'stop' }>;

export interface NowAndNext {
  /** The stop you should be at right now, if a visit is under way. */
  readonly now: StopItem | null;
  /** The next stop to head for. */
  readonly next: StopItem | null;
  /** The rest of today after `next`. */
  readonly later: readonly StopItem[];
  /** Nothing left today: every stop visited or over. */
  readonly done: boolean;
}

/**
 * Where today stands at `minutes` past midnight: the visit under way, the next stop and what
 * comes after. Stops already marked visited drop out, so ticking one moves the day on.
 */
export function nowAndNext(
  items: readonly DayItem[],
  minutes: number,
  visited: Readonly<Record<string, unknown>>,
): NowAndNext {
  const left = items.filter(
    (i): i is StopItem => i.kind === 'stop' && !(i.stop.osmId in visited) && i.stop.end > minutes,
  );
  const first = left[0];
  const now = first && first.stop.start <= minutes ? first : null;
  const rest = now ? left.slice(1) : left;
  return { now, next: rest[0] ?? null, later: rest.slice(1), done: left.length === 0 };
}
