import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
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
      event('PUT /api/trips/{id}', {
        path: { id: 't1' },
        body: JSON.stringify({ baseRev: 0, trip: { id: 't1' } }),
      }),
    );
    expect(put).toMatchObject({ statusCode: 200, body: '{"rev":1,"seq":1}' });
    expect(put).toHaveProperty(['headers', 'cache-control'], 'no-store');

    const list = await route(api, event('GET /api/trips', { query: { since: '0' } }));
    expect(JSON.parse((list as { body: string }).body).trips).toHaveLength(1);

    const other = await route(
      api,
      event('GET /api/trips', { claims: { sub: 's2', username: 'b' } }),
    );
    expect(JSON.parse((other as { body: string }).body).trips).toHaveLength(0);
  });

  it('rejects malformed JSON and tokens without a subject', async () => {
    const api = service();
    expect(
      await route(api, event('PUT /api/trips/{id}', { path: { id: 't1' }, body: '{' })),
    ).toMatchObject({ statusCode: 400 });
    expect(await route(api, event('GET /api/trips', { claims: {} }))).toMatchObject({
      statusCode: 401,
    });
  });

  it('answers 404 for unknown routes and 204 with an empty body', async () => {
    const api = service();
    expect(await route(api, event('GET /api/nope'))).toMatchObject({ statusCode: 404 });
    expect(await route(api, event('DELETE /api/me'))).toMatchObject({ statusCode: 204, body: '' });
  });
});
