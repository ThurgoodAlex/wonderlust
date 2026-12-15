import type { BackendConfig } from './config';

// Sign-in with Cognito's hosted pages, authorization code + PKCE (ADR-015). The access token
// stays in memory; the refresh token is kept on the device so a reload stays signed in.

const REFRESH_KEY = 'wonderlust.refreshToken';
const PENDING_KEY = 'wonderlust.signIn';
const SCOPES = 'openid email profile';

export interface Session {
  readonly sub: string;
  readonly email: string;
}

interface Tokens {
  readonly accessToken: string;
  readonly expiresAt: number;
  readonly session: Session;
}

interface Pending {
  readonly state: string;
  readonly verifier: string;
}

export class SignedOutError extends Error {
  override name = 'SignedOutError';
}

export class Auth {
  private tokens: Tokens | null = null;
  private refreshing: Promise<Tokens | null> | null = null;

  constructor(
    private readonly config: BackendConfig['auth'],
    private readonly redirectUri: string,
    private readonly fetcher: typeof fetch = fetch.bind(globalThis),
    private readonly storage: Storage = localStorage,
    private readonly session: Storage = sessionStorage,
  ) {}

  /** Go to the hosted sign-in page; it comes back to `redirectUri` with a code. */
  async signIn(): Promise<string> {
    const verifier = randomString(32);
    const state = randomString(16);
    this.session.setItem(PENDING_KEY, JSON.stringify({ state, verifier } satisfies Pending));
    return authorizeUrl(this.config, this.redirectUri, state, await challenge(verifier));
  }

  /**
   * Finish a sign-in if this page load is the redirect back, then restore the session from the
   * saved refresh token. Returns who is signed in, or null.
   */
  async start(search: URLSearchParams): Promise<Session | null> {
    const code = search.get('code');
    const pending = this.takePending();
    if (code && pending && search.get('state') === pending.state) {
      const tokens = await this.token({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.redirectUri,
        code_verifier: pending.verifier,
      });
      return tokens?.session ?? null;
    }
    return (await this.refresh())?.session ?? null;
  }

  /** A valid access token, refreshed if it is about to expire. */
  async accessToken(): Promise<string> {
    const tokens =
      this.tokens && this.tokens.expiresAt - 60_000 > Date.now()
        ? this.tokens
        : await this.refresh();
    if (!tokens) throw new SignedOutError('Signed out');
    return tokens.accessToken;
  }

  /** Forget the tokens here and revoke the refresh token. Returns the hosted sign-out URL. */
  async signOut(): Promise<string> {
    const refresh = this.storage.getItem(REFRESH_KEY);
    this.forget();
    if (refresh) {
      await this.fetcher(`${this.config.url}/oauth2/revoke`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: refresh, client_id: this.config.clientId }),
      }).catch(() => undefined);
    }
    const url = new URL(`${this.config.url}/logout`);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('logout_uri', this.redirectUri);
    return url.toString();
  }

  /** After the account is deleted there is nothing to revoke. */
  forget(): void {
    this.tokens = null;
    this.storage.removeItem(REFRESH_KEY);
  }

  private refresh(): Promise<Tokens | null> {
    const refreshToken = this.storage.getItem(REFRESH_KEY);
    if (!refreshToken) return Promise.resolve(null);
    this.refreshing ??= this.token({ grant_type: 'refresh_token', refresh_token: refreshToken })
      .catch((error: unknown) => {
        // Offline: stay signed in and try later. Anything else ends the session.
        if (error instanceof TypeError) throw error;
        return null;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async token(params: Record<string, string>): Promise<Tokens | null> {
    const response = await this.fetcher(`${this.config.url}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...params, client_id: this.config.clientId }),
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) this.forget();
      return null;
    }
    const body = (await response.json()) as Record<string, unknown>;
    const { access_token, id_token, refresh_token, expires_in } = body;
    if (typeof access_token !== 'string' || typeof id_token !== 'string') return null;
    if (typeof refresh_token === 'string') this.storage.setItem(REFRESH_KEY, refresh_token);
    const claims = decodeJwt(id_token);
    this.tokens = {
      accessToken: access_token,
      expiresAt: Date.now() + (typeof expires_in === 'number' ? expires_in : 3600) * 1000,
      session: {
        sub: String(claims.sub ?? ''),
        email: String(claims.email ?? ''),
      },
    };
    return this.tokens;
  }

  private takePending(): Pending | null {
    const raw = this.session.getItem(PENDING_KEY);
    this.session.removeItem(PENDING_KEY);
    try {
      return raw ? (JSON.parse(raw) as Pending) : null;
    } catch {
      return null;
    }
  }
}

export function authorizeUrl(
  config: BackendConfig['auth'],
  redirectUri: string,
  state: string,
  codeChallenge: string,
): string {
  const url = new URL(`${config.url}/oauth2/authorize`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

/** The claims of a JWT the token endpoint just gave us over TLS; not a signature check. */
export function decodeJwt(token: string): Record<string, unknown> {
  const payload = token.split('.')[1] ?? '';
  const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
  const json = new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  return JSON.parse(json) as Record<string, unknown>;
}

export async function challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

function randomString(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
