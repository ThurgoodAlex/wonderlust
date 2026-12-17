import { useState } from 'react';
import type { Account, SyncStatus } from '../sync/useAccount';
import { BUTTON, LABEL } from './styles';

/** Optional sign-in, sync status and account deletion, under the trips list (ADR-015). */
export function AccountSection({ account }: { account: Account }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!account.available) return null;
  const { session } = account;

  return (
    <section
      aria-label="Account"
      className="mx-4 mb-6 rounded-md bg-sheet px-4 py-3 ring-1 ring-rail"
    >
      <h3 className={`${LABEL} mb-1.5 text-muted`}>Account</h3>
      {account.testCopy && (
        <p className="mb-2 rounded bg-notice px-2.5 py-1.5 text-sm">
          <strong>Test copy.</strong> Accounts and trips here are separate from the real app.
        </p>
      )}
      {session ? (
        <>
          <p className="text-sm">
            Signed in as <strong className="break-all">{session.email}</strong>.
          </p>
          <p className="mt-0.5 text-sm text-muted" role="status">
            {statusText(account.status)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={BUTTON.outline} onClick={() => void account.syncNow()}>
              Sync now
            </button>
            <button type="button" className={BUTTON.quiet} onClick={account.signOut}>
              Sign out
            </button>
            <button
              type="button"
              className={`${BUTTON.quiet} text-alert hover:bg-alert-soft`}
              disabled={deleting}
              onClick={() => {
                const sure = window.confirm(
                  'Delete your account? Your synced trips and share links are removed from our servers. Trips on this device stay here.',
                );
                if (!sure) return;
                setDeleting(true);
                setError(null);
                account
                  .deleteAccount()
                  .catch(() => setError('Couldn’t delete the account just now. Try again online.'))
                  .finally(() => setDeleting(false));
              }}
            >
              Delete account
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-alert">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-sm">Sign in to keep your trips on all your devices and share links.</p>
          <button type="button" className={`${BUTTON.primary} mt-3`} onClick={account.signIn}>
            Sign in
          </button>
        </>
      )}
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer font-bold">What we keep</summary>
        <p className="mt-1.5">
          Signing in is optional, and planning always happens on your device. Signed in, we keep
          your email and the trips you sync, including places you marked as been, so they reach your
          other devices. We don’t analyse your trips or show ads. Share links leave out your notes
          and visits. Deleting your account removes your trips and share links from our servers.
        </p>
      </details>
    </section>
  );
}

function statusText(status: SyncStatus): string {
  switch (status.kind) {
    case 'idle':
      return 'Trips sync to your account.';
    case 'syncing':
      return 'Syncing…';
    case 'synced':
      return `Synced at ${status.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
    case 'offline':
      return 'Offline. Changes sync when you’re back online.';
    case 'paused':
      return 'Sync is paused for a while. Your trips are safe on this device.';
    case 'error':
      return status.message;
  }
}
