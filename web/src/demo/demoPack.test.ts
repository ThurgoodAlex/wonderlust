import { checkPlan, DEFAULT_PREFERENCES, parsePack, solvePlan } from '@wonderlust/engine';
import { describe, expect, it } from 'vitest';
import { buildDemoPack } from './demoPack';

describe('demo pack', () => {
  const pack = buildDemoPack();

  it('is a valid pack format v1 and the same on every build', () => {
    expect(parsePack(JSON.parse(JSON.stringify(pack)))).toEqual(pack);
    expect(buildDemoPack()).toEqual(pack);
  });

  it('is labelled as fictional and kept away from real places', () => {
    expect(pack.city).toMatch(/fictional/i);
    for (const place of pack.places) {
      expect(place.osmId.startsWith('demo/')).toBe(true);
      expect(Math.abs(place.lat)).toBeLessThan(0.1);
      expect(Math.abs(place.lng)).toBeLessThan(0.1);
    }
  });

  it('gives feasible multi-day plans', () => {
    const request = { days: 4, firstWeekday: 0 as const, preferences: DEFAULT_PREFERENCES };
    const plan = solvePlan(pack, request);
    expect(checkPlan(pack, request, plan)).toEqual([]);
    for (const day of plan.days) expect(day.stops.length).toBeGreaterThan(3);
  });
});
