import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { MemoryCityStore } from '../cities/memoryStore';
import { CITY_LIMITS, createCityService } from '../cities/service';
import { MemoryIdentity, MemoryPublisher, MemoryStore } from './memoryStore';
import { route } from './router';
import { createService, LIMITS } from './service';

function service() {
  return createService({
    store: new MemoryStore(),
    publisher: new MemoryPublisher(),
    identity: new MemoryIdentity(),
    limits: LIMITS,
    now: () => new Date('2026-12-15T10:00:00Z'),
    randomId: () => 'abcdefghijklmnopqrstuv',
  });
}

function cities() {
  return createCityService({
    store: new MemoryCityStore(),
    limits: CITY_LIMITS,
    now: () => new Date('2026-12-15T10:00:00Z'),
  });
}

function event(
  routeKey: string,
  options: {
    path?: Record<string, string>;
    query?: Record<string, string>;
    body?: string;
    claims?: Record<string, string>;
  } = {},
): APIGatewayProxyEventV2WithJWTAuthorizer {
  return {
    routeKey,
    pathParameters: options.path,
    queryStringParameters: options.query,
    body: options.body,
    isBase64Encoded: false,
    requestContext: {
      authorizer: {
        jwt: { claims: options.claims ?? { sub: 'sub-1', username: 'alex' }, scopes: [] },
      },
    },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

describe('route', () => {
  it('saves and lists a trip for the caller in the token', async () => {
    const api = service();
    const put = await route(
      api,
      cities(),
      event('PUT /api/trips/{id}', {
        path: { id: 't1' },
        body: JSON.stringify({ baseRev: 0, trip: { id: 't1' } }),
      }),
    );
    expect(put).toMatchObject({ statusCode: 200, body: '{"rev":1,"seq":1}' });
    expect(put).toHaveProperty(['headers', 'cache-control'], 'no-store');

    const list = await route(api, cities(), event('GET /api/trips', { query: { since: '0' } }));
    expect(JSON.parse((list as { body: string }).body).trips).toHaveLength(1);

    const other = await route(
      api,
      cities(),
      event('GET /api/trips', { claims: { sub: 's2', username: 'b' } }),
    );
    expect(JSON.parse((other as { body: string }).body).trips).toHaveLength(0);
  });

  it('rejects malformed JSON and tokens without a subject', async () => {
    const api = service();
    expect(
      await route(api, cities(), event('PUT /api/trips/{id}', { path: { id: 't1' }, body: '{' })),
    ).toMatchObject({ statusCode: 400 });
    expect(await route(api, cities(), event('GET /api/trips', { claims: {} }))).toMatchObject({
      statusCode: 401,
    });
  });

  it('answers 404 for unknown routes and 204 with an empty body', async () => {
    const api = service();
    expect(await route(api, cities(), event('GET /api/nope'))).toMatchObject({ statusCode: 404 });
    expect(await route(api, cities(), event('DELETE /api/me'))).toMatchObject({
      statusCode: 204,
      body: '',
    });
  });

  it('asks for a city and reads its status', async () => {
    const api = service();
    const shared = cities();
    const asked = await route(api, shared, event('POST /api/cities', { body: '{"id":"r62428"}' }));
    expect(asked).toMatchObject({ statusCode: 202, body: '{"id":"r62428","status":"queued"}' });
    const status = await route(
      api,
      shared,
      event('GET /api/cities/{cityId}', { path: { cityId: 'r62428' } }),
    );
    expect(status).toMatchObject({ statusCode: 200, body: '{"id":"r62428","status":"queued"}' });
    const bad = await route(api, shared, event('POST /api/cities', { body: '{"id":"x"}' }));
    expect(bad).toMatchObject({ statusCode: 400 });
  });
});
