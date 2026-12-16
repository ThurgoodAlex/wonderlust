import { describe, expect, it } from 'vitest';
import { daily, fixturePlace, h } from '../testing/fixtures';
import { openWindows } from './rules';

const place = (category: Parameters<typeof fixturePlace>[0]['category'], hours?: unknown) =>
  fixturePlace(
    { name: 'P', category, x: 0, y: 0, ...(hours === undefined ? {} : { hours: hours as never }) },
    0,
  );

describe('openWindows', () => {
  it('returns the listed intervals for that weekday', () => {
    const p = place('museum', [
      [0, h(10), h(12)],
      [0, h(14), h(18)],
      [1, h(9), h(17)],
    ]);
    expect(openWindows(p, 0)).toEqual({
      windows: [
        [h(10), h(12)],
        [h(14), h(18)],
      ],
      assumed: false,
    });
    expect(openWindows(p, 1).windows).toEqual([[h(9), h(17)]]);
  });

  it('is closed on a day with no listed interval', () => {
    expect(openWindows(place('museum', [[1, h(9), h(17)]]), 0).windows).toEqual([]);
  });

  it('treats [] as always closed', () => {
    expect(openWindows(place('museum', []), 3)).toEqual({ windows: [], assumed: false });
  });

  it('assumes outdoor places with unknown hours are always open', () => {
    expect(openWindows(place('viewpoint'), 2)).toEqual({
      windows: [[0, h(24)]],
      assumed: true,
    });
  });

  it('assumes a conservative window for indoor places with unknown hours', () => {
    const { windows, assumed } = openWindows(place('museum'), 2);
    expect(assumed).toBe(true);
    expect(windows).toEqual([[h(10), h(17)]]);
  });

  it('never schedules a nightclub with unknown hours', () => {
    expect(openWindows(place('nightclub'), 5).windows).toEqual([]);
  });

  it('keeps hours that run past midnight', () => {
    expect(openWindows(place('bar', daily(h(18), h(26))), 4).windows).toEqual([[h(18), h(26)]]);
  });

  it('plans bars and nightclubs for the evening even when they open at lunch', () => {
    expect(openWindows(place('bar', daily(h(11), h(24))), 2).windows).toEqual([[h(17), h(24)]]);
    expect(openWindows(place('nightclub', daily(h(12), h(29))), 5).windows).toEqual([
      [h(17), h(29)],
    ]);
  });

  it('plans theatres for the evening, not their box office hours', () => {
    expect(openWindows(place('theatre', daily(h(10), h(22))), 3).windows).toEqual([[h(17), h(22)]]);
  });

  it('assumes an evening for a theatre with unknown hours', () => {
    expect(openWindows(place('theatre'), 3)).toEqual({ windows: [[h(18), h(22)]], assumed: true });
  });

  it('plans night-only events like stargazing for the evening, whatever their category', () => {
    const stargazing = fixturePlace(
      { name: 'Free Public Stargazing', category: 'attraction', x: 0, y: 0 },
      0,
    );
    expect(openWindows(stargazing, 2)).toEqual({ windows: [[h(17), h(24)]], assumed: true });
  });

  it('drops a bar window that ends before the evening', () => {
    expect(openWindows(place('bar', daily(h(8), h(15))), 1).windows).toEqual([]);
  });
});
