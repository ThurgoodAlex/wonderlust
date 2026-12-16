import { describe, expect, it } from 'vitest';
import type { RouteDay } from './board';
import { buildReplay, replayAt } from './replay';

function day(color: string, ...lats: number[]): RouteDay {
  return {
    label: color,
    scene: 'Prague',
    color,
    stops: lats.map((lat, i) => ({ name: `${color}${i + 1}`, lat, lng: 14, time: '10am' })),
  };
}

const route = [day('a', 50, 50.01, 50.02), day('empty'), day('b', 50.1)];

describe('replay', () => {
  const replay = buildReplay(route);

  it('skips days with no stops and gives busier days more time', () => {
    expect(replay.days.map((d) => d.day.color)).toEqual(['a', 'b']);
    const [a, b] = replay.days;
    expect(a && b && a.durationMs > b.durationMs).toBe(true);
    expect(replay.totalMs).toBe((a?.durationMs ?? 0) + (b?.durationMs ?? 0));
  });

  it('starts with nothing drawn except the first stop', () => {
    const frame = replayAt(replay, 0);
    expect(frame.lines.map((l) => l.coordinates.length)).toEqual([0, 0]);
    expect(frame.reached.map((s) => s.name)).toEqual(['a1']);
    expect(frame.done).toBe(false);
  });

  it('draws the line through stops as it reaches them', () => {
    const half = (replay.days[0]?.durationMs ?? 0) * 0.75;
    const frame = replayAt(replay, half);
    expect(frame.dayIndex).toBe(0);
    expect(frame.reached.map((s) => s.name)).toEqual(['a1', 'a2']);
    const line = frame.lines[0]?.coordinates ?? [];
    expect(line.slice(0, 2)).toEqual([
      [14, 50],
      [14, 50.01],
    ]);
    expect(line[2]?.[1]).toBeCloseTo(50.015, 3);
    expect(frame.head).toEqual(line[2]);
  });

  it('moves on to the next day and ends with every route drawn', () => {
    const next = replayAt(replay, (replay.days[1]?.startMs ?? 0) + 1);
    expect(next.dayIndex).toBe(1);
    expect(next.lines[0]?.coordinates).toHaveLength(3);
    expect(next.reached.map((s) => s.name)).toEqual(['b1']);

    const end = replayAt(replay, replay.totalMs + 1000);
    expect(end.done).toBe(true);
    expect(end.lines.map((l) => l.coordinates.length)).toEqual([3, 1]);
  });

  it('copes with a trip with no stops at all', () => {
    const empty = replayAt(buildReplay([day('x')]), 0);
    expect(empty).toMatchObject({ lines: [], head: null, done: true });
  });
});
