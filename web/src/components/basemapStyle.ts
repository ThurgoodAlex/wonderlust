import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import positron from './positron.json';

/**
 * OpenFreeMap's Positron style (BSD-licensed, github.com/hyperknot/openfreemap-styles), kept in
 * the app so the map needs nothing from a style server. It reads OpenMapTiles-schema tiles, which
 * both OpenFreeMap and our own Planetiler-built city files provide
 * (docs/adr/0016-offline-map-tiles.md).
 */
const POSITRON = positron as unknown as StyleSpecification;

/** OpenFreeMap's online tiles: the whole world, for cities that have no tile file of their own. */
export const ONLINE_TILES = 'https://tiles.openfreemap.org/planet';

/** OpenMapTiles' licence asks for this credit on every map drawn from its tiles. */
const CREDIT =
  '<a href="https://openmaptiles.org/" target="_blank">© OpenMapTiles</a> ' +
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>';
const ONLINE_CREDIT = `<a href="https://openfreemap.org/" target="_blank">OpenFreeMap</a> ${CREDIT}`;

/** The glyph sets the app ships in web/public/map/fonts, standing in for Positron's. */
const FONTS: Readonly<Record<string, string>> = {
  'Noto Sans Regular': 'Noto Sans Regular',
  'Noto Sans Bold': 'Noto Sans Medium',
  'Noto Sans Italic': 'Noto Sans Italic',
};

/**
 * Positron pointed at `tiles` (a TileJSON or `pmtiles://` URL) and at the app's own glyphs under
 * `assetsBase`. The shaded-relief layer and the sprite are dropped: both are fetched from
 * OpenFreeMap and neither shows at city zoom, so the map draws the same online and offline.
 */
export function basemapStyle(tiles: string, assetsBase: string): StyleSpecification {
  const layers = POSITRON.layers.flatMap((layer): LayerSpecification[] => {
    if ('source' in layer && layer.source !== 'openmaptiles') return [];
    if (layer.type !== 'symbol') return [layer];
    // Road shields are text on a sprite badge; without the badge they're stray numbers.
    if (layer.id.includes('shield')) return [];
    const layout = { ...layer.layout };
    delete layout['icon-image'];
    const font = layout['text-font'];
    if (Array.isArray(font)) {
      layout['text-font'] = font.map((name: unknown) =>
        typeof name === 'string' ? (FONTS[name] ?? name) : name,
      ) as typeof font;
    }
    return [{ ...layer, layout }];
  });
  return {
    version: 8,
    glyphs: `${assetsBase}map/fonts/{fontstack}/{range}.pbf`,
    sources: {
      openmaptiles: {
        type: 'vector',
        url: tiles,
        attribution: tiles === ONLINE_TILES ? ONLINE_CREDIT : CREDIT,
      },
    },
    layers,
  };
}
