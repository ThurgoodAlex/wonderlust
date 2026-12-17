import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { MemoryIdentity, MemoryPublisher, MemoryStore } from '../src/api/memoryStore';
import { route } from '../src/api/router';
import { createService, LIMITS } from '../src/api/service';
import { MemoryCityStore } from '../src/cities/memoryStore';
import { CITY_LIMITS, createCityService } from '../src/cities/service';

// The sync and share API on this machine, with a stand-in for Cognito's hosted sign-in, so the
// web app's sign-in, sync and share links can be tried without AWS. Data lives in memory.
// Run `npm run local -w infra`, then `WONDERLUST_LOCAL_API=1 npm run dev`. The stand-in sign-in
// page signs in whatever email you type; it is for local testing only.

const PORT = 8787;
const ORIGIN = `http://localhost:${PORT}`;
const publisher = new MemoryPublisher();
const service = createService({
  store: new MemoryStore(),
  publisher,
  identity: new MemoryIdentity(),
  limits: LIMITS,
  now: () => new Date(),
  randomId: () => randomBytes(16).toString('base64url'),
});

// On-demand cities: requests are counted and queued but nothing builds them locally.
const cities = createCityService({
  store: new MemoryCityStore(),
  limits: CITY_LIMITS,
  now: () => new Date(),
});

const ROUTES: [method: string, pattern: RegExp, key: string, params: string[]][] = [
  ['GET', /^\/api\/trips$/, 'GET /api/trips', []],
  ['PUT', /^\/api\/trips\/([^/]+)$/, 'PUT /api/trips/{id}', ['id']],
  ['DELETE', /^\/api\/trips\/([^/]+)$/, 'DELETE /api/trips/{id}', ['id']],
  ['POST', /^\/api\/trips\/([^/]+)\/share$/, 'POST /api/trips/{id}/share', ['id']],
  ['GET', /^\/api\/shares$/, 'GET /api/shares', []],
  ['DELETE', /^\/api\/shares\/([^/]+)$/, 'DELETE /api/shares/{shareId}', ['shareId']],
  ['POST', /^\/api\/cities$/, 'POST /api/cities', []],
  ['GET', /^\/api\/cities\/([^/]+)$/, 'GET /api/cities/{cityId}', ['cityId']],
  ['DELETE', /^\/api\/me$/, 'DELETE /api/me', []],
];

createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    console.error(error);
    send(res, 500, { error: 'internal' });
  });
}).listen(PORT, 'localhost', () => console.log(`Local API and sign-in on ${ORIGIN}`));

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', ORIGIN);
  const body = await read(req);
  // The app calls the token endpoints from its own origin, as it does with Cognito.
  res.setHeader('access-control-allow-origin', req.headers.origin ?? '*');
  res.setHeader('access-control-allow-headers', 'content-type, authorization');
  if (req.method === 'OPTIONS') return page(res, '', 'text/plain', 204);

  if (url.pathname === '/config.json') {
    return send(res, 200, { api: '/api', auth: { url: ORIGIN, clientId: 'local' } });
  }
  if (url.pathname === '/oauth2/authorize') {
    const email = url.searchParams.get('email');
    if (!email) return page(res, signInPage(url));
    const back = new URL(url.searchParams.get('redirect_uri') ?? '/');
    back.searchParams.set('code', Buffer.from(email).toString('base64url'));
    back.searchParams.set('state', url.searchParams.get('state') ?? '');
    return redirect(res, back.toString());
  }
  if (url.pathname === '/oauth2/token') {
    const form = new URLSearchParams(body);
    const grant = form.get('code') ?? form.get('refresh_token') ?? '';
    const email = Buffer.from(grant, 'base64url').toString();
    if (!email) return send(res, 400, { error: 'invalid_grant' });
    const sub = `local-${Buffer.from(email).toString('hex').slice(0, 24)}`;
    const jwt = (claims: object) =>
      `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.local`;
    return send(res, 200, {
      access_token: jwt({ sub, username: sub }),
      id_token: jwt({ sub, email }),
      refresh_token: grant,
      expires_in: 3600,
    });
  }
  if (url.pathname === '/oauth2/revoke') return send(res, 200, {});
  if (url.pathname === '/logout') return redirect(res, url.searchParams.get('logout_uri') ?? '/');
  if (url.pathname.startsWith('/s/')) {
    const json = publisher.objects.get(url.pathname.slice(3));
    return json ? page(res, json, 'application/json') : send(res, 403, {});
  }

  const match = ROUTES.find(
    ([method, pattern]) => method === req.method && pattern.test(url.pathname),
  );
  if (!match) return send(res, 404, { error: 'notFound' });
  const [, pattern, routeKey, names] = match;
  const values = pattern.exec(url.pathname)?.slice(1) ?? [];
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '').split('.')[1] ?? '';
  let claims: Record<string, string>;
  try {
    claims = JSON.parse(Buffer.from(token, 'base64url').toString()) as Record<string, string>;
  } catch {
    return send(res, 401, { message: 'Unauthorized' });
  }
  const event = {
    routeKey,
    pathParameters: Object.fromEntries(names.map((name, i) => [name, values[i] ?? ''])),
    queryStringParameters: Object.fromEntries(url.searchParams),
    body: body || undefined,
    isBase64Encoded: false,
    requestContext: { authorizer: { jwt: { claims, scopes: [] } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
  const result = await route(service, cities, event);
  if (typeof result === 'string') return page(res, result);
  res.writeHead(result.statusCode ?? 200, result.headers as Record<string, string>);
  res.end(result.body ?? '');
}

function signInPage(url: URL): string {
  const hidden = [...url.searchParams]
    .map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`)
    .join('');
  return `<!doctype html><title>Local sign-in</title>
<form style="font:16px system-ui;max-width:20rem;margin:20vh auto;display:grid;gap:.5rem">
<b>Local sign-in (no AWS)</b>${hidden}
<input name="email" type="email" value="traveler@example.com" required>
<button>Sign in</button></form>`;
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

function read(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk: Buffer) => (text += chunk.toString()));
    req.on('end', () => resolve(text));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown) {
  page(res, JSON.stringify(body), 'application/json', status);
}

function page(res: ServerResponse, text: string, type = 'text/html', status = 200) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(text);
}

function redirect(res: ServerResponse, location: string) {
  res.writeHead(302, { location });
  res.end();
}
