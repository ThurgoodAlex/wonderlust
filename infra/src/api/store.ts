// What the API keeps per user (ADR-015, "Data"). The store only reads and commits records; every
// rule about revisions and quotas lives in service.ts so it can be tested without AWS.

/** A synced trip. The body is the web app's `Trip` JSON, which the API treats as opaque. */
export interface TripRecord {
  readonly id: string;
  /** Bumped on every write to this trip; clients send it back as `baseRev`. */
  readonly rev: number;
  /** The user's change counter when this trip last changed, for `GET /api/trips?since=`. */
  readonly seq: number;
  readonly deleted: boolean;
  /** Server time of the last change. */
  readonly updatedAt: string;
  /** Size of `body` in bytes, counted against the user's quota. */
  readonly bytes: number;
  /** The trip JSON, or null once deleted. */
  readonly body: string | null;
}

/** Per-user counters. `version` changes on every commit, so a commit can check nothing raced it. */
export interface Usage {
  readonly version: number;
  /** The last change counter handed out; trip `seq`s are strictly increasing per user. */
  readonly seq: number;
  /** Trips that aren't deleted. */
  readonly trips: number;
  readonly bytes: number;
  /** The UTC day `sharesToday` counts, `YYYY-MM-DD`. */
  readonly shareDay: string;
  readonly sharesToday: number;
}

export const EMPTY_USAGE: Usage = {
  version: 0,
  seq: 0,
  trips: 0,
  bytes: 0,
  shareDay: '',
  sharesToday: 0,
};

export interface ShareRecord {
  readonly shareId: string;
  readonly owner: string;
  readonly tripId: string;
  readonly createdAt: string;
}

/** What a commit expects to still be true, so concurrent writes can't both win. */
export interface Expect {
  /** The usage version read before the change. */
  readonly usageVersion: number;
  /** The trip's rev read before the change, or null when the trip must not exist yet. */
  readonly tripRev: number | null;
}

export type CommitResult = 'ok' | 'tripChanged' | 'usageChanged';

export interface Store {
  getUsage(user: string): Promise<Usage>;
  getTrip(user: string, id: string): Promise<TripRecord | null>;
  /** Trips with `seq > since`, deleted ones included. */
  listTrips(user: string, since: number): Promise<TripRecord[]>;
  /** Write a trip and the user's new usage together, if neither changed since they were read. */
  commitTrip(user: string, trip: TripRecord, usage: Usage, expect: Expect): Promise<CommitResult>;
  getShare(shareId: string): Promise<ShareRecord | null>;
  listShares(user: string): Promise<ShareRecord[]>;
  /** Record a new share and the user's new usage, if usage didn't change since it was read. */
  commitShare(share: ShareRecord, usage: Usage, usageVersion: number): Promise<CommitResult>;
  deleteShare(share: ShareRecord): Promise<void>;
  /** Remove every item the user owns: trips, usage and share records. */
  deleteUser(user: string, shares: readonly ShareRecord[]): Promise<void>;
}

/** Where share snapshots are published (S3 behind CloudFront). */
export interface Publisher {
  put(shareId: string, json: string): Promise<void>;
  /** Delete the snapshot and drop it from the CDN cache. */
  remove(shareId: string): Promise<void>;
}

/** The sign-in provider's user directory (Cognito). */
export interface Identity {
  deleteUser(username: string): Promise<void>;
}
