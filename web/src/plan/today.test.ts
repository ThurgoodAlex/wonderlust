import { describe, expect, it } from 'vitest';
import type { DayItem } from './dayView';
import { nowAndNext } from './today';

function stop(key: string, start: number, end: number, osmId = key): DayItem {
  return {
    kind: 'stop',
    key,
    part: { leg: 0, dayIndex: 0 },
    stop: { osmId, start, end } as never,
    info: undefined,
    number: 1,
  };
}

const day = [stop('a', 600, 660), stop('b', 700, 760), stop('c', 800, 860)];

describe('nowAndNext', () => {
  it('before the day starts, everything is next', () => {
    const r = nowAndNext(day, 500, {});
    expect(r.now).toBeNull();
    expect(r.next?.key).toBe('a');
    expect(r.later.map((i) => i.key)).toEqual(['b', 'c']);
    expect(r.done).toBe(false);
  });

  it('during a visit, that stop is now and the following one next', () => {
    const r = nowAndNext(day, 630, {});
    expect(r.now?.key).toBe('a');
    expect(r.next?.key).toBe('b');
    expect(r.later.map((i) => i.key)).toEqual(['c']);
  });

  it('between visits there is only a next', () => {
    const r = nowAndNext(day, 680, {});
    expect(r.now).toBeNull();
    expect(r.next?.key).toBe('b');
  });

  it('skips stops already visited, even early ones', () => {
    const r = nowAndNext(day, 630, { a: {}, b: {} });
    expect(r.now).toBeNull();
    expect(r.next?.key).toBe('c');
  });

  it('after the last stop ends, the day is done', () => {
    const r = nowAndNext(day, 900, {});
    expect(r.done).toBe(true);
    expect(r.next).toBeNull();
  });

  it('is done once every stop is visited', () => {
    expect(nowAndNext(day, 620, { a: {}, b: {}, c: {} }).done).toBe(true);
  });

  it('ignores travel items', () => {
    const items: DayItem[] = [
      { kind: 'transfer', key: 't', index: 0, travel: null },
      stop('a', 600, 660),
    ];
    expect(nowAndNext(items, 500, {}).next?.key).toBe('a');
  });
});
