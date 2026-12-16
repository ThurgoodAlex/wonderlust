import { isFromNewerApp, upgradeTrip, type Trip } from '../plan/trip';

// Share links (ADR-015): a read-only snapshot of a trip at `/s/{shareId}`, opened in the app as
// `/?s={shareId}`, with "Make it mine" to copy it into this device's trips.

export interface SharedTrip {
  readonly shareId: string;
  readonly sharedAt: string;
  readonly trip: Trip;
}

const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;

/** The share id in this page's address, if it is a share link. */
export function shareIdFrom(search: string): string | null {
  const id = new URLSearchParams(search).get('s');
  return id && SHARE_ID.test(id) ? id : null;
}

export function shareUrl(origin: string, shareId: string): string {
  return `${origin}/?s=${shareId}`;
}

export class ShareGoneError extends Error {
  override name = 'ShareGoneError';
}

/** Fetch a snapshot. Needs no account. A revoked or mistyped link throws ShareGoneError. */
export async function loadShared(
  shareId: string,
  fetcher: typeof fetch = fetch.bind(globalThis),
): Promise<SharedTrip> {
  const response = await fetcher(`/s/${shareId}`);
  // S3 behind CloudFront answers 403 for a missing object.
  if (response.status === 403 || response.status === 404) throw new ShareGoneError('Link gone');
  if (!response.ok) throw new Error(`Couldn’t open the shared trip (${response.status})`);
  const shared = parseSnapshot(await response.json());
  if (!shared || shared.shareId !== shareId) throw new Error('That shared trip is damaged');
  return shared;
}

/** Check a snapshot's shape once, at the edge; inside the app its trip is a normal Trip. */
export function parseSnapshot(value: unknown): SharedTrip | null {
  if (!isRecord(value) || value.format !== 'wonderlust-share' || value.version !== 1) return null;
  const { shareId, sharedAt, trip } = value;
  if (typeof shareId !== 'string' || typeof sharedAt !== 'string' || !isRecord(trip)) return null;
  const legOk = (leg: unknown) =>
    isRecord(leg) &&
    typeof leg.source === 'string' &&
    typeof leg.days === 'number' &&
    Array.isArray(leg.pins) &&
    Array.isArray(leg.exclude) &&
    isRecord(leg.places) &&
    (leg.plan === null || (isRecord(leg.plan) && Array.isArray(leg.plan.days)));
  const ok =
    typeof trip.id === 'string' &&
    typeof trip.startDate === 'string' &&
    isRecord(trip.preferences) &&
    !isFromNewerApp(trip) &&
    // A multi-city trip (ADR-017), or a one-city trip shared before it.
    (Array.isArray(trip.legs)
      ? trip.legs.length > 0 && trip.legs.every(legOk) && Array.isArray(trip.transfers)
      : legOk(trip));
  if (!ok) return null;
  return { shareId, sharedAt, trip: upgradeTrip(trip as unknown as Trip) };
}

/** "Make it mine": a new trip of this device's own, remembering where it came from. */
export function forkTrip(shared: SharedTrip, id: string, now: Date): Trip {
  const stamp = now.toISOString();
  return {
    ...shared.trip,
    id,
    forkedFrom: shared.shareId,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
