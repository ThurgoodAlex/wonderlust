import {
  EMPTY_USAGE,
  type CommitResult,
  type Expect,
  type Identity,
  type Publisher,
  type ShareRecord,
  type Store,
  type TripRecord,
  type Usage,
} from './store';

/**
 * An in-memory Store with the same commit semantics as the DynamoDB one, for unit tests and
 * for running the API locally without AWS.
 */
export class MemoryStore implements Store {
  readonly trips = new Map<string, TripRecord>();
  readonly usage = new Map<string, Usage>();
  readonly shares = new Map<string, ShareRecord>();

  async getUsage(user: string): Promise<Usage> {
    return this.usage.get(user) ?? EMPTY_USAGE;
  }

  async getTrip(user: string, id: string): Promise<TripRecord | null> {
    return this.trips.get(tripKey(user, id)) ?? null;
  }

  async listTrips(user: string, since: number): Promise<TripRecord[]> {
    return [...this.trips.entries()]
      .filter(([key, trip]) => key.startsWith(`${user}/`) && trip.seq > since)
      .map(([, trip]) => trip);
  }

  async commitTrip(
    user: string,
    trip: TripRecord,
    usage: Usage,
    expect: Expect,
  ): Promise<CommitResult> {
    const current = this.trips.get(tripKey(user, trip.id));
    if ((current?.rev ?? null) !== expect.tripRev) return 'tripChanged';
    if ((await this.getUsage(user)).version !== expect.usageVersion) return 'usageChanged';
    this.trips.set(tripKey(user, trip.id), trip);
    this.usage.set(user, usage);
    return 'ok';
  }

  async getShare(shareId: string): Promise<ShareRecord | null> {
    return this.shares.get(shareId) ?? null;
  }

  async listShares(user: string): Promise<ShareRecord[]> {
    return [...this.shares.values()].filter((s) => s.owner === user);
  }

  async commitShare(share: ShareRecord, usage: Usage, usageVersion: number): Promise<CommitResult> {
    if ((await this.getUsage(share.owner)).version !== usageVersion) return 'usageChanged';
    this.shares.set(share.shareId, share);
    this.usage.set(share.owner, usage);
    return 'ok';
  }

  async deleteShare(share: ShareRecord): Promise<void> {
    this.shares.delete(share.shareId);
  }

  async deleteUser(user: string, shares: readonly ShareRecord[]): Promise<void> {
    for (const key of [...this.trips.keys()]) {
      if (key.startsWith(`${user}/`)) this.trips.delete(key);
    }
    this.usage.delete(user);
    for (const share of shares) this.shares.delete(share.shareId);
  }
}

export class MemoryPublisher implements Publisher {
  readonly objects = new Map<string, string>();

  async put(shareId: string, json: string): Promise<void> {
    this.objects.set(shareId, json);
  }

  async remove(shareId: string): Promise<void> {
    this.objects.delete(shareId);
  }
}

export class MemoryIdentity implements Identity {
  readonly deleted: string[] = [];

  async deleteUser(username: string): Promise<void> {
    this.deleted.push(username);
  }
}

function tripKey(user: string, id: string): string {
  return `${user}/${id}`;
}
