import { parsePack, type CityPack } from '@wonderlust/engine';
import { buildDemoPack } from '../demo/demoPack';
import { cityFiles } from './files';
import { isOnDemand, type PackSource } from './protocol';

export const PACK_SOURCES: readonly { readonly source: PackSource; readonly label: string }[] = [
  { source: 'prague', label: 'Prague' },
  { source: 'vienna', label: 'Vienna' },
  { source: 'salzburg', label: 'Salzburg' },
  { source: 'munich', label: 'Munich' },
  { source: 'new-york', label: 'New York (Manhattan and Brooklyn)' },
  { source: 'demo', label: 'Demo city (fictional)' },
];

/** The pack file isn't deployed yet (e.g. Prague before its first build). */
export class PackMissingError extends Error {
  override name = 'PackMissingError';
}

/** What `cities/{id}/city.json` says about a city built on demand. */
interface CityInfo {
  /** The pack's path under the site, e.g. `cities/r5400890/20261217050000.v1.json`. */
  readonly pack: string;
}

async function onDemandPackUrl(source: PackSource, baseUrl: string): Promise<string> {
  const response = await fetch(`${baseUrl}cities/${source}/city.json`);
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  if (response.status === 404 || response.status === 403 || (response.ok && !isJson)) {
    throw new PackMissingError(`The ${source} pack hasn't been built yet.`);
  }
  if (!response.ok) throw new Error(`Couldn't find the ${source} pack (HTTP ${response.status}).`);
  const info = (await response.json()) as Partial<CityInfo>;
  if (typeof info.pack !== 'string') throw new Error(`The ${source} pack's details are damaged.`);
  return `${baseUrl}${info.pack}`;
}

export async function loadPack(source: PackSource, baseUrl: string): Promise<CityPack> {
  const files = cityFiles(source, baseUrl);
  if (!files && !isOnDemand(source)) return buildDemoPack();
  const url = files?.pack ?? (await onDemandPackUrl(source, baseUrl));
  const response = await fetch(url);
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  // Vite's dev server answers a missing file with index.html, so check the type too.
  if (response.status === 404 || (response.ok && !isJson)) {
    throw new PackMissingError(`The ${source} pack hasn't been built yet.`);
  }
  if (!response.ok) throw new Error(`Couldn't load the ${source} pack (HTTP ${response.status}).`);
  return parsePack(await response.json());
}
