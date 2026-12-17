import { isOnDemand, type PackSource } from '../solver/protocol';

// Cities built on demand (ADR-019) have no label in the app's own list, so what we learn about
// one when its pack loads is kept on this device, for names and the travel board.

const KEY = 'wonderlust.cities';

export interface KnownCity {
  readonly name: string;
  /** ISO 3166-1 alpha-2, or null when the pack has none. */
  readonly country: string | null;
}

type Memory = Pick<Storage, 'getItem' | 'setItem'>;

function memory(): Memory | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Storage can be blocked (private browsing); names then last until the page closes.
    return null;
  }
}

let known: Record<string, KnownCity> | null = null;

function load(): Record<string, KnownCity> {
  if (known) return known;
  known = {};
  try {
    const raw: unknown = JSON.parse(memory()?.getItem(KEY) ?? '{}');
    if (typeof raw === 'object' && raw !== null) {
      for (const [id, city] of Object.entries(raw)) {
        const c = city as Partial<KnownCity>;
        if (isOnDemand(id) && typeof c.name === 'string') {
          known[id] = { name: c.name, country: typeof c.country === 'string' ? c.country : null };
        }
      }
    }
  } catch {
    // A damaged entry only costs the names; they come back when the packs load.
  }
  return known;
}

/** Remember an on-demand city's name and country. */
export function rememberCity(source: PackSource, city: KnownCity): void {
  if (!isOnDemand(source)) return;
  const all = load();
  const old = all[source];
  if (old?.name === city.name && old.country === city.country) return;
  all[source] = city;
  try {
    memory()?.setItem(KEY, JSON.stringify(all));
  } catch {
    // Out of space or blocked: kept in memory only.
  }
}

export function knownCity(source: PackSource): KnownCity | null {
  return load()[source] ?? null;
}

/** Forget everything (tests). */
export function resetKnownCities(): void {
  known = null;
}
