import type { Caller, Reply } from '../api/service';
import type { CityRecord, CityStore } from './store';

// Asking for a city nobody has built yet (ADR-019). Pure apart from the injected store, so the
// caps are unit-tested without AWS. The build itself starts when the stored item appears: the
// table's stream invokes the build Lambda.

export interface CityLimits {
  readonly perUserPerDay: number;
  readonly perDay: number;
  readonly perMonth: number;
  /** A failed city can be asked for again after this many days. */
  readonly retryAfterDays: number;
}

/** ADR-019 "Hard caps": 80 builds a month is about $10 of the $20 budget. */
export const CITY_LIMITS: CityLimits = {
  perUserPerDay: 3,
  perDay: 20,
  perMonth: 80,
  retryAfterDays: 7,
};

export interface CityDeps {
  readonly store: CityStore;
  readonly limits: CityLimits;
  readonly now: () => Date;
}

export type CityService = ReturnType<typeof createCityService>;

const CITY_ID = /^r[1-9][0-9]{0,11}$/;
const DAY_MS = 86_400_000;

export function createCityService({ store, limits, now }: CityDeps) {
  async function request(caller: Caller, body: unknown): Promise<Reply> {
    const id = cityId(body);
    if (!id) return { status: 400, body: { error: 'badCity' } };

    const existing = await store.getCity(id);
    const retryBefore = new Date(now().getTime() - limits.retryAfterDays * DAY_MS).toISOString();
    // Anything but a failure old enough to retry is answered with what we already have.
    if (existing && !(existing.status === 'failed' && existing.updatedAt < retryBefore)) {
      return { status: 200, body: wire(existing) };
    }

    const city: CityRecord = {
      id,
      status: 'queued',
      requestedBy: caller.sub,
      updatedAt: now().toISOString(),
    };
    if (!(await store.claimCity(city, retryBefore))) {
      // Someone else claimed it between our read and write.
      const winner = await store.getCity(id);
      return { status: 200, body: wire(winner ?? city) };
    }

    const day = city.updatedAt.slice(0, 10);
    const slots: [key: string, max: number, scope: 'global' | 'user'][] = [
      [`cities:month:${day.slice(0, 7)}`, limits.perMonth, 'global'],
      [`cities:day:${day}`, limits.perDay, 'global'],
      [`cities:user:${caller.sub}:${day}`, limits.perUserPerDay, 'user'],
    ];
    const taken: string[] = [];
    for (const [key, max, scope] of slots) {
      if (await store.takeSlot(key, max)) {
        taken.push(key);
        continue;
      }
      // Refused: undo everything this request counted, so a refusal costs nothing.
      await Promise.all(taken.map((k) => store.returnSlot(k)));
      await store.releaseCity(id);
      return { status: 429, body: { error: 'cityLimit', scope } };
    }
    return { status: 202, body: wire(city) };
  }

  async function status(id: string): Promise<Reply> {
    if (!CITY_ID.test(id)) return { status: 400, body: { error: 'badCity' } };
    const city = await store.getCity(id);
    return city ? { status: 200, body: wire(city) } : { status: 404, body: { error: 'notFound' } };
  }

  return { request, status };
}

/** What the app gets: the build's state, never who asked. */
function wire(city: CityRecord) {
  return {
    id: city.id,
    status: city.status,
    ...(city.stage ? { stage: city.stage } : {}),
    ...(city.build ? { build: city.build } : {}),
    ...(city.name ? { name: city.name } : {}),
    ...(city.status === 'failed' && city.reason ? { reason: city.reason } : {}),
  };
}

function cityId(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const id = (body as { id?: unknown }).id;
  return typeof id === 'string' && CITY_ID.test(id) ? id : null;
}
