import { CATEGORY_LABELS, type CityPack } from '@wonderlust/engine';

/** A place or station matching what the traveler typed, to find their lodging near it. */
export interface SearchHit {
  readonly name: string;
  /** What and where it is, e.g. `Museum · Old Town`. */
  readonly detail: string;
  readonly lat: number;
  readonly lng: number;
}

/** Lower case, without accents, so `namesti` finds `náměstí`. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Places and stations in the pack whose names hold every word typed, at the start of one of
 * their words. Names that start with what was typed come first, then famous ones. Packs have no
 * hotels or street addresses, so this finds a landmark to move the map to, not the lodging itself.
 */
export function searchPack(pack: CityPack, query: string, limit = 8): SearchHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0 || query.trim().length < 2) return [];
  const matches = (name: string) => {
    const nameWords = fold(name).split(/[^\p{L}\p{N}]+/u);
    return words.every((w) => nameWords.some((n) => n.startsWith(w)));
  };
  const starts = (name: string) => fold(name).startsWith(words.join(' '));

  const stations = pack.stations
    .filter((s) => matches(s.name))
    .map((s) => ({ hit: { ...s, detail: 'Station' }, rank: starts(s.name) ? 3 : 2 }));
  const places = pack.places
    .filter((p) => matches(p.name))
    .map((p) => ({
      hit: {
        name: p.name,
        detail: [CATEGORY_LABELS[p.category], pack.neighborhoods[p.neighborhood]?.name]
          .filter(Boolean)
          .join(' · '),
        lat: p.lat,
        lng: p.lng,
      },
      rank: (starts(p.name) ? 2 : 0) + (p.mustSee ? 1 : 0) + (p.signals.wikipedia ? 0.5 : 0),
    }));
  const seen = new Set<string>();
  return [...stations, ...places]
    .sort((a, b) => b.rank - a.rank || a.hit.name.length - b.hit.name.length)
    .map((m) => m.hit)
    .filter((hit) => {
      // One row per name: OSM maps some places more than once.
      const key = fold(hit.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}
