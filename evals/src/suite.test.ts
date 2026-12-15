/**
 * The eval cases as a CI gate: every case must pass the hard checks on the real packs. Solver
 * time is left to `npm run eval`, since CI machine speed varies.
 */
import { describe, expect, it } from 'vitest';
import { CASES } from './cases';
import { loadPack } from './packs';
import { runCase } from './run';

describe('eval cases', () => {
  it('have unique ids', () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
  });

  it('number 20–30 (PRD §6)', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(20);
    expect(CASES.length).toBeLessThanOrEqual(30);
  });

  it.each(CASES.map((c) => [c.id, c] as const))('%s passes the hard checks', (_, c) => {
    const result = runCase(loadPack(c.pack), c);
    expect(result.failures).toEqual([]);
    expect(result.plan.days).toHaveLength(c.days);
  });

  it('reports a pin on an always-closed place as a warning, not a silent drop', () => {
    const c = CASES.find((x) => x.id === 'pin-always-closed');
    if (!c) throw new Error('case missing');
    expect(runCase(loadPack(c.pack), c).plan.warnings).toHaveLength(1);
  });
});
