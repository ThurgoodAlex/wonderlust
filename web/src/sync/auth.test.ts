import { describe, expect, it } from 'vitest';
import { Auth, authorizeUrl, challenge, decodeJwt, SignedOutError } from './auth';
import { parseConfig } from './config';

const CONFIG = { url: 'https://login.example.com', clientId: 'client-1' };
const REDIRECT = 'https://app.example.com/';

class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

function jwt(claims: Record<string, unknown>): string {
  const part = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${part({ alg: 'none' })}.${part(claims)}.sig`;
}

function tokenServer(responses: Response[]) {
  const calls: URLSearchParams[] = [];
  const fetcher = (async (_url: string, init?: RequestInit) => {
    calls.push(new URLSearchParams(String(init?.body)));
    return responses.shift() ?? new Response('{}', { status: 500 });
  }) as typeof fetch;
  return { calls, fetcher };
}

function tokens(refresh = 'refresh-1') {
  return Response.json({
    access_token: 'access-1',
    id_token: jwt({ sub: 'sub-1', email: 'traveler@example.com' }),
    refresh_token: refresh,
    expires_in: 3600,
  });
}

describe('PKCE helpers', () => {
  it('derives the S256 challenge from RFC 7636', async () => {
    expect(await challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('builds the authorize URL', () => {
    const url = new URL(authorizeUrl(CONFIG, REDIRECT, 'st', 'ch'));
    expect(url.origin + url.pathname).toBe('https://login.example.com/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: REDIRECT,
      scope: 'openid email profile',
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
    });
  });

  it('reads JWT claims, including non-ASCII ones', () => {
    const token = `x.${btoa(String.fromCharCode(...new TextEncoder().encode('{"email":"zoë@x"}')))}.y`;
    expect(decodeJwt(token)).toEqual({ email: 'zoë@x' });
  });
});

describe('Auth', () => {
  it('signs in with the code from the redirect and keeps the refresh token', async () => {
    const server = tokenServer([tokens()]);
    const storage = new MemoryStorage();
    const auth = new Auth(CONFIG, REDIRECT, server.fetcher, storage, new MemoryStorage());
    const state = new URL(await auth.signIn()).searchParams.get('state') ?? '';

    const session = await auth.start(new URLSearchParams({ code: 'c1', state }));
    expect(session).toEqual({ sub: 'sub-1', email: 'traveler@example.com' });
    expect(server.calls[0]?.get('grant_type')).toBe('authorization_code');
    expect(server.calls[0]?.get('code_verifier')).toHaveLength(43);
    expect(storage.getItem('wonderlust.refreshToken')).toBe('refresh-1');
    expect(await auth.accessToken()).toBe('access-1');
  });

  it('ignores a code whose state does not match', async () => {
    const server = tokenServer([]);
    const auth = new Auth(
      CONFIG,
      REDIRECT,
      server.fetcher,
      new MemoryStorage(),
      new MemoryStorage(),
    );
    await auth.signIn();
    expect(await auth.start(new URLSearchParams({ code: 'c1', state: 'forged' }))).toBeNull();
    expect(server.calls).toHaveLength(0);
  });

  it('restores a session from the refresh token on a later visit', async () => {
    const storage = new MemoryStorage();
    storage.setItem('wonderlust.refreshToken', 'refresh-0');
    const server = tokenServer([tokens()]);
    const auth = new Auth(CONFIG, REDIRECT, server.fetcher, storage, new MemoryStorage());
    expect((await auth.start(new URLSearchParams()))?.sub).toBe('sub-1');
    expect(server.calls[0]?.get('refresh_token')).toBe('refresh-0');
  });

  it('signs out when the refresh token is refused', async () => {
    const storage = new MemoryStorage();
    storage.setItem('wonderlust.refreshToken', 'revoked');
    const server = tokenServer([new Response('{"error":"invalid_grant"}', { status: 400 })]);
    const auth = new Auth(CONFIG, REDIRECT, server.fetcher, storage, new MemoryStorage());
    expect(await auth.start(new URLSearchParams())).toBeNull();
    expect(storage.getItem('wonderlust.refreshToken')).toBeNull();
    await expect(auth.accessToken()).rejects.toBeInstanceOf(SignedOutError);
  });

  it('revokes the refresh token on sign-out and returns the hosted logout URL', async () => {
    const storage = new MemoryStorage();
    storage.setItem('wonderlust.refreshToken', 'refresh-1');
    const server = tokenServer([new Response('')]);
    const auth = new Auth(CONFIG, REDIRECT, server.fetcher, storage, new MemoryStorage());
    const url = new URL(await auth.signOut());
    expect(server.calls[0]?.get('token')).toBe('refresh-1');
    expect(url.pathname).toBe('/logout');
    expect(url.searchParams.get('logout_uri')).toBe(REDIRECT);
    expect(storage.getItem('wonderlust.refreshToken')).toBeNull();
  });
});

describe('parseConfig', () => {
  it('accepts the stack-written config and trims trailing slashes', () => {
    expect(
      parseConfig({ api: '/api/', auth: { url: 'https://x.example/', clientId: 'c' } }),
    ).toEqual({
      api: '/api',
      testCopy: false,
      auth: { url: 'https://x.example', clientId: 'c' },
    });
  });

  it('marks the test copy only when the stack says so', () => {
    const auth = { url: 'https://x.example', clientId: 'c' };
    expect(parseConfig({ api: '/api', testCopy: true, auth })?.testCopy).toBe(true);
    expect(parseConfig({ api: '/api', testCopy: 'yes', auth })?.testCopy).toBe(false);
  });

  it('rejects anything else', () => {
    expect(parseConfig(null)).toBeNull();
    expect(parseConfig({ api: '/api', auth: { url: 'http://x', clientId: 'c' } })).toBeNull();
    expect(parseConfig({ api: '/api' })).toBeNull();
  });
});
