import { useEffect, useState } from 'react';
import type { Trip } from '../plan/trip';
import { ApiError, type ShareLink } from '../sync/api';
import { shareUrl } from '../sync/share';
import type { Account } from '../sync/useAccount';
import { BUTTON, LABEL } from './styles';

/** Share a read-only link to the trip, and stop sharing old ones (ADR-015). */
export function ShareLinks({ trip, account }: { trip: Trip; account: Account }) {
  const { api, session } = account;
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeVisits, setIncludeVisits] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    api
      .listShares()
      .then((all) => {
        if (!cancelled) setLinks(all.filter((l) => l.tripId === trip.id));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, trip.id]);

  if (!account.available) return null;
  if (!session || !api) {
    return (
      <div className="flex items-center gap-2 border-t border-stone-200 pt-3">
        <p className="text-sm text-stone-600">Sign in to share a link anyone can open.</p>
        <button type="button" className={`${BUTTON.outline} ml-auto`} onClick={account.signIn}>
          Sign in
        </button>
      </div>
    );
  }

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      // The server shares its own copy, so this trip's latest edits go up first.
      await account.syncNow();
      const shareId = await api.share(trip.id, { includeNotes, includeVisits });
      const link = { shareId, tripId: trip.id, createdAt: new Date().toISOString() };
      setLinks((all) => [link, ...all]);
      await copy(shareId);
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'shareQuota'
          ? 'That’s the most links for today. Try again tomorrow.'
          : e instanceof ApiError && e.status === 404
            ? 'This trip hasn’t synced yet. Try again in a moment.'
            : 'Couldn’t make a link just now. Check you’re online.',
      );
    } finally {
      setBusy(false);
    }
  };

  const copy = async (shareId: string) => {
    try {
      await navigator.clipboard.writeText(shareUrl(location.origin, shareId));
      setCopied(shareId);
    } catch {
      setCopied(null);
    }
  };

  const revoke = async (shareId: string) => {
    setError(null);
    try {
      await api.revokeShare(shareId);
      setLinks((all) => all.filter((l) => l.shareId !== shareId));
    } catch {
      setError('Couldn’t stop sharing just now. Check you’re online.');
    }
  };

  return (
    <section aria-label="Share a link" className="space-y-2 border-t border-stone-200 pt-3">
      <h3 className={`${LABEL} text-stone-500`}>Share a link</h3>
      <p className="text-sm text-stone-600">
        Anyone with the link can see this trip as it is now, and copy it into their own trips.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={includeNotes}
            onChange={(e) => setIncludeNotes(e.target.checked)}
          />
          Include my notes
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={includeVisits}
            onChange={(e) => setIncludeVisits(e.target.checked)}
          />
          Include where I’ve been
        </label>
        <button
          type="button"
          className={`${BUTTON.primary} ml-auto`}
          disabled={busy}
          onClick={() => void create()}
        >
          {busy ? 'Making link…' : 'Copy new link'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {links.length > 0 && (
        <ul className="space-y-1">
          {links.map((link) => (
            <li key={link.shareId} className="flex items-center gap-2 text-sm">
              <code className="min-w-0 flex-1 truncate text-xs text-stone-600">
                {shareUrl(location.origin, link.shareId)}
              </code>
              <button
                type="button"
                className={BUTTON.quiet}
                onClick={() => void copy(link.shareId)}
              >
                {copied === link.shareId ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className={`${BUTTON.quiet} text-alert`}
                onClick={() => void revoke(link.shareId)}
              >
                Stop sharing
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
