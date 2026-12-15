import { parsePack, type CityPack } from '@wonderlust/engine';
import { buildDemoPack } from '../demo/demoPack';
import type { PackSource } from './protocol';

export const PACK_SOURCES: readonly { readonly source: PackSource; readonly label: string }[] = [
  { source: 'prague', label: 'Prague' },
  { source: 'demo', label: 'Demo city (fictional)' },
];

/** The pack file isn't deployed yet (e.g. Prague before its first build). */
export class PackMissingError extends Error {
  override name = 'PackMissingError';
}

const PACK_FILES: Readonly<Record<Exclude<PackSource, 'demo'>, string>> = {
  prague: 'packs/prague.v1.json',
};

export async function loadPack(source: PackSource, baseUrl: string): Promise<CityPack> {
  if (source === 'demo') return buildDemoPack();
  const response = await fetch(`${baseUrl}${PACK_FILES[source]}`);
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  // Vite's dev server answers a missing file with index.html, so check the type too.
  if (response.status === 404 || (response.ok && !isJson)) {
    throw new PackMissingError(`The ${source} pack hasn't been built yet.`);
  }
  if (!response.ok) throw new Error(`Couldn't load the ${source} pack (HTTP ${response.status}).`);
  return parsePack(await response.json());
}
