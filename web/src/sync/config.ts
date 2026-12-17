/** Where the optional backend is (ADR-015). Written to `/config.json` by the AWS stack. */
export interface BackendConfig {
  /** API base, e.g. `/api`, or a full URL for a dev server on another origin. */
  readonly api: string;
  /** The dev stack, which has its own accounts; the app labels it so it isn't mistaken for prod. */
  readonly testCopy: boolean;
  readonly auth: {
    /** Cognito hosted sign-in, e.g. `https://wonderlust-dev.auth.eu-central-1.amazoncognito.com`. */
    readonly url: string;
    readonly clientId: string;
  };
}

/** The backend config, or null when there is none: then sign-in and sharing stay hidden. */
export async function loadConfig(fetcher: typeof fetch = fetch): Promise<BackendConfig | null> {
  try {
    const response = await fetcher('/config.json', { cache: 'no-cache' });
    if (!response.ok) return null;
    return parseConfig(await response.json());
  } catch {
    return null;
  }
}

export function parseConfig(value: unknown): BackendConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const { api, auth, testCopy } = value as Record<string, unknown>;
  if (typeof api !== 'string' || typeof auth !== 'object' || auth === null) return null;
  const { url, clientId } = auth as Record<string, unknown>;
  const secure = typeof url === 'string' && /^(https:\/\/|http:\/\/localhost[:/])/.test(url);
  if (!secure || typeof clientId !== 'string') {
    return null;
  }
  return {
    api: api.replace(/\/$/, ''),
    testCopy: testCopy === true,
    auth: { url: String(url).replace(/\/$/, ''), clientId },
  };
}
