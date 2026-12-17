import { describe, expect, it } from 'vitest';
import { MemoryCityStore } from './memoryStore';
import { CITY_LIMITS, createCityService, type CityLimits } from './service';

const alex = { sub: 'sub-1', username: 'alex' };
const sam = { sub: 'sub-2', username: 'sam' };

function setup(limits: CityLimits = CITY_LIMITS, at = '2026-12-17T10:00:00Z') {
  const store = new MemoryCityStore();
  let clock = new Date(at);
  const service = createCityService({ store, limits, now: () => clock });
  return {
    store,
    service,
    advance: (days: number) => (clock = new Date(clock.getTime() + days * 86_400_000)),
  };
}

describe('requesting a city', () => {
  it('queues a new city and answers 202', async () => {
    const { service, store } = setup();
    const reply = await service.request(alex, { id: 'r62428' });
    expect(reply).toEqual({ status: 202, body: { id: 'r62428', status: 'queued' } });
    expect(store.cities.get('r62428')?.requestedBy).toBe('sub-1');
  });

  it('answers with what is already there, to everyone, without counting again', async () => {
    const { service, store } = setup();
    await service.request(alex, { id: 'r62428' });
    const again = await service.request(sam, { id: 'r62428' });
    expect(again).toEqual({ status: 200, body: { id: 'r62428', status: 'queued' } });
    expect(store.slots.get('cities:day:2026-12-17')).toBe(1);
  });

  it('never tells anyone who asked first', async () => {
    const { service } = setup();
    const reply = await service.request(alex, { id: 'r62428' });
    expect(JSON.stringify(reply.body)).not.toContain('sub-1');
  });

  it.each([null, {}, { id: 'prague' }, { id: 'r0' }, { id: 'r12x' }, { id: 5 }, 'r62428'])(
    'rejects %j',
    async (body) => {
      const { service } = setup();
      expect((await service.request(alex, body)).status).toBe(400);
    },
  );

  it('refuses a fourth new city from one person in a day, and undoes the counts', async () => {
    const { service, store } = setup();
    for (const id of ['r1', 'r2', 'r3']) {
      expect((await service.request(alex, { id })).status).toBe(202);
    }
    const refused = await service.request(alex, { id: 'r4' });
    expect(refused).toEqual({ status: 429, body: { error: 'cityLimit', scope: 'user' } });
    expect(store.cities.has('r4')).toBe(false);
    expect(store.slots.get('cities:day:2026-12-17')).toBe(3);
    // Someone else can still ask for it.
    expect((await service.request(sam, { id: 'r4' })).status).toBe(202);
  });

  it('refuses past the daily and monthly caps for everyone', async () => {
    const { service } = setup({ ...CITY_LIMITS, perDay: 2, perUserPerDay: 9 });
    await service.request(alex, { id: 'r1' });
    await service.request(sam, { id: 'r2' });
    const refused = await service.request(sam, { id: 'r3' });
    expect(refused).toEqual({ status: 429, body: { error: 'cityLimit', scope: 'global' } });

    const month = setup({ ...CITY_LIMITS, perMonth: 1 });
    await month.service.request(alex, { id: 'r1' });
    expect((await month.service.request(sam, { id: 'r2' })).status).toBe(429);
    month.advance(30); // the next month's counter starts fresh
    expect((await month.service.request(sam, { id: 'r2' })).status).toBe(202);
  });

  it('lets a failed city be asked for again only after a week', async () => {
    const { service, store, advance } = setup();
    await service.request(alex, { id: 'r1' });
    store.cities.set('r1', {
      id: 'r1',
      status: 'failed',
      requestedBy: 'sub-1',
      updatedAt: '2026-12-17T10:05:00Z',
      reason: 'The map data service is busy. Please try again in a few minutes.',
    });
    const early = await service.request(sam, { id: 'r1' });
    expect(early.status).toBe(200);
    expect(early.body).toMatchObject({ status: 'failed', reason: expect.stringContaining('busy') });
    advance(8);
    expect((await service.request(sam, { id: 'r1' })).status).toBe(202);
    expect(store.cities.get('r1')?.status).toBe('queued');
  });
});

describe('city status', () => {
  it('reports ready cities with their build, and 404 for unknown ones', async () => {
    const { service, store } = setup();
    store.cities.set('r1', {
      id: 'r1',
      status: 'ready',
      requestedBy: 'sub-1',
      updatedAt: '2026-12-17T10:00:00Z',
      stage: 'quick',
      build: '20261217100000',
      name: 'Lisbon',
    });
    expect(await service.status('r1')).toEqual({
      status: 200,
      body: { id: 'r1', status: 'ready', stage: 'quick', build: '20261217100000', name: 'Lisbon' },
    });
    expect((await service.status('r2')).status).toBe(404);
    expect((await service.status('nope')).status).toBe(400);
  });
});
