import { describe, expect, it } from 'vitest';
import { buildDemoPack } from '../demo/demoPack';
import { fold, searchPack } from './search';

const pack = buildDemoPack();

describe('searchPack', () => {
  it('folds accents and case so plain typing finds names', () => {
    expect(fold('Náměstí Míru')).toBe('namesti miru');
  });

  it('finds places whose words start with every word typed', () => {
    const museum = pack.places.find((p) => p.category === 'museum');
    if (!museum) throw new Error('demo pack has a museum');
    const first = museum.name.split(' ')[0] ?? '';
    const hits = searchPack(pack, `${first.slice(0, 3).toLowerCase()} mus`);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => /mus/i.test(h.name))).toBe(true);
    expect(hits.length).toBeLessThanOrEqual(8);
  });

  it('needs at least two letters', () => {
    expect(searchPack(pack, 'a')).toEqual([]);
    expect(searchPack(pack, '  ')).toEqual([]);
  });

  it('lists each name once', () => {
    const hits = searchPack(pack, 'cafe', 50);
    expect(new Set(hits.map((h) => fold(h.name))).size).toBe(hits.length);
  });
});
