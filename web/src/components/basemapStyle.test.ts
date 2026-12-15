import type { SymbolLayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { basemapStyle, ONLINE_TILES } from './basemapStyle';

describe('basemapStyle', () => {
  const style = basemapStyle('pmtiles://https://x.test/packs/prague.v1.pmtiles', 'https://x.test/');

  it('reads tiles from the given source and glyphs from the app', () => {
    expect(style.sources['openmaptiles']).toMatchObject({
      type: 'vector',
      url: 'pmtiles://https://x.test/packs/prague.v1.pmtiles',
    });
    expect(style.glyphs).toBe('https://x.test/map/fonts/{fontstack}/{range}.pbf');
  });

  it('credits OpenMapTiles and OpenStreetMap, and OpenFreeMap when its tiles are used', () => {
    const credit = (s: typeof style) =>
      (s.sources['openmaptiles'] as { attribution?: string }).attribution ?? '';
    expect(credit(style)).toMatch(/OpenMapTiles.*OpenStreetMap contributors/);
    expect(credit(style)).not.toContain('OpenFreeMap');
    expect(credit(basemapStyle(ONLINE_TILES, 'https://x.test/'))).toContain('OpenFreeMap');
  });

  it('needs nothing from OpenFreeMap: no sprite, no icons, no relief layer', () => {
    expect(style.sprite).toBeUndefined();
    expect(JSON.stringify(style)).not.toContain('__TILEJSON_DOMAIN__');
    for (const layer of style.layers) {
      if ('source' in layer) expect(layer.source).toBe('openmaptiles');
      if (layer.type === 'symbol') expect(layer.layout?.['icon-image']).toBeUndefined();
    }
    expect(style.layers.some((l) => l.id.includes('shield'))).toBe(false);
  });

  it('only asks for fonts the app ships', () => {
    const fonts = new Set(
      style.layers
        .filter((l): l is SymbolLayerSpecification => l.type === 'symbol')
        .flatMap((l) => l.layout?.['text-font'] as string[]),
    );
    expect([...fonts].sort()).toEqual([
      'Noto Sans Italic',
      'Noto Sans Medium',
      'Noto Sans Regular',
    ]);
  });

  it('keeps the street map: water, roads, buildings and place names', () => {
    const ids = style.layers.map((l) => l.id);
    expect(ids).toEqual(expect.arrayContaining(['water', 'building', 'label_city']));
    expect(ids.filter((id) => id.startsWith('highway')).length).toBeGreaterThan(5);
  });
});
