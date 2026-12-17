import { PACK_SOURCES } from '../solver/packs';
import type { PackSource } from '../solver/protocol';
import { cityName } from './labels';

/**
 * A city someone can pick for a trip. Today they are the packs shipped with the app; city
 * search will add more, so the picker only knows this shape, not where an entry comes from.
 */
export interface CityEntry {
  readonly source: PackSource;
  readonly name: string;
  /** Where it is, or what the pack covers. */
  readonly detail: string;
  /** Its pack can be planned with right now. */
  readonly ready: boolean;
}

/** The cities that ship with the app. */
export function bundledCities(): readonly CityEntry[] {
  return PACK_SOURCES.map((p) => ({
    source: p.source,
    name: cityName(p.source),
    detail: p.source === 'demo' ? 'fictional' : p.label.replace(/^.*\((.*)\)$/, '$1'),
    ready: true,
  })).map((c) => (c.detail === c.name ? { ...c, detail: '' } : c));
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Cities whose name or detail contains the query, names that start with it first. */
export function matchCities(cities: readonly CityEntry[], query: string): readonly CityEntry[] {
  const q = plain(query);
  if (!q) return cities;
  const starts = cities.filter((c) => plain(c.name).startsWith(q));
  const rest = cities.filter(
    (c) => !starts.includes(c) && `${plain(c.name)} ${plain(c.detail)}`.includes(q),
  );
  return [...starts, ...rest];
}
