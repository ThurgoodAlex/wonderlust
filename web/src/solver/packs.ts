import { parsePack, type CityPack } from '@wonderlust/engine';
import { buildDemoPack } from '../demo/demoPack';
import { fetchCityInfo, PackMissingError } from './cityInfo';
import { cityFiles } from './files';
import { isOnDemand, type PackSource } from './protocol';

export { PackMissingError };

export const PACK_SOURCES: readonly { readonly source: PackSource; readonly label: string }[] = [
  { source: 'prague', label: 'Prague' },
  { source: 'vienna', label: 'Vienna' },
  { source: 'salzburg', label: 'Salzburg' },
  { source: 'munich', label: 'Munich' },
  { source: 'new-york', label: 'New York (Manhattan and Brooklyn)' },
  { source: 'demo', label: 'Demo city (fictional)' },
];

export async function loadPack(source: PackSource, baseUrl: string): Promise<CityPack> {
  const files = cityFiles(source, baseUrl);
  if (!files && !isOnDemand(source)) return buildDemoPack();
  const url = files?.pack ?? `${baseUrl}${(await fetchCityInfo(source, baseUrl)).pack}`;
  const response = await fetch(url);
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  // Vite's dev server answers a missing file with index.html, so check the type too.
  if (response.status === 404 || (response.ok && !isJson)) {
    throw new PackMissingError(`The ${source} pack hasn't been built yet.`);
  }
  if (!response.ok) throw new Error(`Couldn't load the ${source} pack (HTTP ${response.status}).`);
  return parsePack(await response.json());
}
