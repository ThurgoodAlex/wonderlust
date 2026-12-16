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

  // PRD §6 asks for 20–30 cases; that full set runs on Prague, the reference pack. Each newer
  // city adds a few of the same trips rather than another 20.
  it('number 20–30 on Prague (PRD §6), and at least 4 on every other pack', () => {
    const perPack = new Map<string, number>();
    for (const c of CASES) perPack.set(c.pack, (perPack.get(c.pack) ?? 0) + 1);
    const prague = perPack.get('prague.v1') ?? 0;
    expect(prague).toBeGreaterThanOrEqual(20);
    expect(prague).toBeLessThanOrEqual(30);
    for (const [pack, count] of perPack) {
      if (pack !== 'prague.v1') expect(count, pack).toBeGreaterThanOrEqual(4);
    }
  });

  it.each(CASES.map((c) => [c.id, c] as const))('%s passes the hard checks', (_, c) => {
    const result = runCase(loadPack(c.pack), c);
    expect(result.failures).toEqual([]);
    expect(result.plan.days).toHaveLength(c.days);
  });

  it('reports a pin on an always-closed place as a warning, not a silent drop', () => {
    const c = CASES.find((x) => x.id === 'pin-closed-church');
    if (!c) throw new Error('case missing');
    expect(runCase(loadPack(c.pack), c).plan.warnings).toHaveLength(1);
  });
});

describe('city packs', () => {
  // A tagged place whose hours don't parse gets an assumed window, so plans can book it while
  // it's shut. New York's comma-separated rules once left 1 in 5 tagged places unparsed.
  const packs = [...new Set(CASES.map((c) => c.pack))];
  it.each(packs)('%s parses at least 90%% of tagged opening hours', (name) => {
    const tagged = loadPack(name).places.filter((p) => p.openingHours !== null);
    const parsed = tagged.filter((p) => p.hours !== null);
    expect(parsed.length / tagged.length).toBeGreaterThanOrEqual(0.9);
  });
});
