import { describe, expect, it } from 'vitest';
import type { PlanMetrics } from './metrics';
import { passes, resultsMarkdown, type CaseSummary, type ResultsFile } from './report';

const metrics: PlanMetrics = {
  days: 2,
  visits: 10,
  meals: 2,
  totalScore: 40,
  scorePerStop: 40 / 12,
  variety: 0.5,
  offBeatenRatio: 0.25,
  paidEntryShare: 0.5,
  walkMinutesPerDay: 60,
  maxWalkMinutesDay: 80,
  homeMinutesPerDay: 0,
  emptyDays: 0,
  hoursAssumedShare: 0.5,
  warnings: 0,
};

const ok: CaseSummary = {
  id: 'a',
  about: 'A',
  packId: 'p@v1',
  solveMs: 100,
  failures: [],
  metrics,
};
const run = (cases: CaseSummary[]): ResultsFile => ({
  ranAt: '2026-12-15T00:00:00Z',
  commit: 'abc1234',
  packs: ['p@v1'],
  cases,
});

describe('passes', () => {
  it('fails on a hard-check failure or a slow solve', () => {
    expect(passes(ok)).toBe(true);
    expect(passes({ ...ok, failures: ['day 1: closed: x'] })).toBe(false);
    expect(passes({ ...ok, solveMs: 1001 })).toBe(false);
  });
});

describe('resultsMarkdown', () => {
  it('shows the pass count, each case and the score change from the previous run', () => {
    const before = run([{ ...ok, metrics: { ...metrics, totalScore: 37.5 } }]);
    const md = resultsMarkdown(run([ok]), before);
    expect(md).toContain('Hard checks: 1/1 cases pass.');
    expect(md).toMatch(/\| a \| 2 \| pass \| 100 \| 40\.0 \| \+2\.5 \|/);
    expect(md).not.toContain('## Failures');
  });

  it('lists failures', () => {
    const md = resultsMarkdown(run([{ ...ok, solveMs: 2000, failures: ['day 1: closed: x'] }]));
    expect(md).toContain('**FAIL**');
    expect(md).toContain('- a: solve took 2000 ms');
    expect(md).toContain('- a: day 1: closed: x');
  });
});
