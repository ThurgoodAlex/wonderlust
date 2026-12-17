import { useCallback, useEffect, useRef, useState } from 'react';
import { onLocalChange, startSync, stopSync, syncStorage } from '../storage/trips';
import { Api, ApiError } from './api';
import { Auth, SignedOutError, type Session } from './auth';
import { loadConfig } from './config';
import { syncOnce } from './engine';

/** Wait this long after the last local save before pushing, so typing a note isn't a request a key. */
const PUSH_DELAY_MS = 2000;

export type SyncStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'syncing' }
  | { readonly kind: 'synced'; readonly at: Date }
  | { readonly kind: 'offline' }
  /** The API is throttled (spending cap) or busy; trips keep working here. */
  | { readonly kind: 'paused' }
  | { readonly kind: 'error'; readonly message: string };

export interface Account {
  /** The backend exists for this deploy; without it, sign-in is hidden. */
  readonly available: boolean;
  /** This is the test copy of the app, with its own accounts and trips. */
  readonly testCopy: boolean;
  readonly session: Session | null;
  readonly status: SyncStatus;
  /** Signed-in API, for share links. */
  readonly api: Api | null;
  signIn(): void;
  signOut(): void;
  deleteAccount(): Promise<void>;
  /** Sync now; resolves when this device and the server agree (or the sync failed). */
  syncNow(): Promise<void>;
}

/**
 * Optional sign-in and background sync (ADR-015). `onSynced` gets the ids of trips a sync
 * changed on this device, so the open trip and the list can reload them.
 */
export function useAccount(onSynced: (ids: ReadonlySet<string>) => void): Account {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [testCopy, setTestCopy] = useState(false);
  const [api, setApi] = useState<Api | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<SyncStatus>({ kind: 'idle' });
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const synced = useRef(onSynced);
  useEffect(() => {
    synced.current = onSynced;
  }, [onSynced]);

  const sync = useCallback((): Promise<void> => {
    if (!api) return Promise.resolve();
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const run = async () => {
      do {
        again.current = false;
        setStatus({ kind: 'syncing' });
        try {
          const changed = await syncOnce(api, syncStorage);
          if (changed.size > 0) synced.current(changed);
          setStatus({ kind: 'synced', at: new Date() });
        } catch (error) {
          if (error instanceof SignedOutError) {
            setSession(null);
            setApi(null);
            setStatus({ kind: 'idle' });
            return;
          }
          setStatus(statusFor(error));
          return;
        }
      } while (again.current);
    };
    running.current = run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [api]);

  // Find the backend, finish a sign-in redirect, or restore the last session.
  useEffect(() => {
    let cancelled = false;
    void connect().then((started) => {
      if (cancelled || !started) return;
      setAuth(started.auth);
      setTestCopy(started.testCopy);
      if (started.error) setStatus(statusFor(started.error));
      if (!started.session) return;
      setSession(started.session);
      setApi(new Api(started.api, () => started.auth.accessToken()));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync on sign-in, on reconnect, when the app comes back to the front, and after edits.
  useEffect(() => {
    if (!api) return;
    void sync();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void sync(), PUSH_DELAY_MS);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    const stop = onLocalChange(soon);
    const online = () => void sync();
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearTimeout(timer);
      stop();
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [api, sync]);

  return {
    available: auth !== null,
    testCopy,
    session,
    status,
    api,
    signIn: () => {
      if (auth) void auth.signIn().then((url) => location.assign(url));
    },
    signOut: () => {
      if (!auth) return;
      void stopSync()
        .then(() => auth.signOut())
        .then((url) => location.assign(url));
    },
    deleteAccount: async () => {
      if (!api || !auth) return;
      await api.deleteAccount();
      auth.forget();
      await stopSync();
      setApi(null);
      setSession(null);
      setStatus({ kind: 'idle' });
    },
    syncNow: sync,
  };
}

interface Started {
  readonly auth: Auth;
  readonly api: string;
  readonly testCopy: boolean;
  readonly session: Session | null;
  readonly error: unknown;
}

let connecting: Promise<Started | null> | null = null;

/**
 * Once per page load: a sign-in code can only be exchanged once, so this must not run again
 * when React re-runs effects.
 */
function connect(): Promise<Started | null> {
  connecting ??= (async () => {
    const config = await loadConfig();
    if (!config) return null;
    const { api, testCopy } = config;
    const auth = new Auth(config.auth, `${location.origin}/`);
    const params = new URLSearchParams(location.search);
    if (params.has('code')) {
      const clean = new URL(location.href);
      clean.searchParams.delete('code');
      clean.searchParams.delete('state');
      history.replaceState(null, '', clean);
    }
    try {
      const session = await auth.start(params);
      if (session) await startSync(session.sub);
      return { auth, api, testCopy, session, error: null };
    } catch (error) {
      return { auth, api, testCopy, session: null, error };
    }
  })();
  return connecting;
}

function statusFor(error: unknown): SyncStatus {
  if (error instanceof TypeError || !navigator.onLine) return { kind: 'offline' };
  if (error instanceof ApiError && (error.status === 429 || error.status === 503)) {
    return { kind: 'paused' };
  }
  if (error instanceof ApiError && error.code === 'tripQuota') {
    return { kind: 'error', message: 'Your account holds the most trips it can (200).' };
  }
  if (error instanceof ApiError && error.code === 'storageQuota') {
    return { kind: 'error', message: 'Your account is full (20 MB of trips).' };
  }
  return { kind: 'error', message: 'Couldn’t sync just now. Your trips are safe on this device.' };
}
