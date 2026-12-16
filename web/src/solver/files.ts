import type { PackSource } from './protocol';

const PACK_FILES: Readonly<Record<Exclude<PackSource, 'demo'>, string>> = {
  prague: 'packs/prague.v1.json',
  vienna: 'packs/vienna.v1.json',
  salzburg: 'packs/salzburg.v1.json',
  munich: 'packs/munich.v1.json',
  'new-york': 'packs/new-york.v1.json',
};

/** Each city's own street map: vector tiles in one PMTiles file, built by `packs/`. */
const TILE_FILES: Readonly<Record<Exclude<PackSource, 'demo'>, string>> = {
  prague: 'packs/prague.v1.pmtiles',
  vienna: 'packs/vienna.v1.pmtiles',
  salzburg: 'packs/salzburg.v1.pmtiles',
  munich: 'packs/munich.v1.pmtiles',
  'new-york': 'packs/new-york.v1.pmtiles',
};

/** The static files a city needs, to plan and to draw its map: what saving it offline keeps. */
export function cityFiles(
  source: PackSource,
  baseUrl: string,
): { readonly pack: string; readonly tiles: string } | null {
  if (source === 'demo') return null;
  return { pack: `${baseUrl}${PACK_FILES[source]}`, tiles: `${baseUrl}${TILE_FILES[source]}` };
}
