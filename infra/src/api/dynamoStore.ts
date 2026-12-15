import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  EMPTY_USAGE,
  type CommitResult,
  type Expect,
  type ShareRecord,
  type Store,
  type TripRecord,
  type Usage,
} from './store';

// One table (ADR-015, "Data"):
//   Trip       PK=USER#{sub}    SK=TRIP#{id}     rev, seq, deleted, updatedAt, bytes, body (gzip)
//   Usage      PK=USER#{sub}    SK=USAGE         version, seq, trips, bytes, shareDay, sharesToday
//   Share      PK=SHARE#{id}    SK=SHARE         owner, tripId, createdAt
//   Share ref  PK=USER#{sub}    SK=SHARE#{id}    tripId, createdAt (to list and delete a user's)

type Item = Record<string, unknown>;
type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

export class DynamoStore implements Store {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    client = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client);
  }

  async getUsage(user: string): Promise<Usage> {
    const { Item: item } = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: userKey(user), SK: 'USAGE' },
        ConsistentRead: true,
      }),
    );
    if (!item) return EMPTY_USAGE;
    return {
      version: num(item.version),
      seq: num(item.seq),
      trips: num(item.trips),
      bytes: num(item.bytes),
      shareDay: typeof item.shareDay === 'string' ? item.shareDay : '',
      sharesToday: num(item.sharesToday),
    };
  }

  async getTrip(user: string, id: string): Promise<TripRecord | null> {
    const { Item: item } = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: userKey(user), SK: `TRIP#${id}` },
        ConsistentRead: true,
      }),
    );
    return item ? toTrip(item) : null;
  }

  async listTrips(user: string, since: number): Promise<TripRecord[]> {
    const items = await this.query(userKey(user), 'TRIP#', {
      FilterExpression: 'seq > :since',
      ExpressionAttributeValues: { ':since': since },
    });
    return items.map(toTrip);
  }

  async commitTrip(
    user: string,
    trip: TripRecord,
    usage: Usage,
    expect: Expect,
  ): Promise<CommitResult> {
    const tripPut: TransactItem = {
      Put: {
        TableName: this.table,
        Item: {
          PK: userKey(user),
          SK: `TRIP#${trip.id}`,
          rev: trip.rev,
          seq: trip.seq,
          deleted: trip.deleted,
          updatedAt: trip.updatedAt,
          bytes: trip.bytes,
          ...(trip.body === null ? {} : { body: gzipSync(trip.body) }),
        },
        ...(expect.tripRev === null
          ? { ConditionExpression: 'attribute_not_exists(PK)' }
          : {
              ConditionExpression: 'rev = :rev',
              ExpressionAttributeValues: { ':rev': expect.tripRev },
            }),
      },
    };
    return this.transact(
      [tripPut, this.usagePut(user, usage, expect.usageVersion)],
      ['tripChanged', 'usageChanged'],
    );
  }

  async getShare(shareId: string): Promise<ShareRecord | null> {
    const { Item: item } = await this.db.send(
      new GetCommand({ TableName: this.table, Key: { PK: `SHARE#${shareId}`, SK: 'SHARE' } }),
    );
    if (!item) return null;
    return {
      shareId,
      owner: String(item.owner),
      tripId: String(item.tripId),
      createdAt: String(item.createdAt),
    };
  }

  async listShares(user: string): Promise<ShareRecord[]> {
    const items = await this.query(userKey(user), 'SHARE#');
    return items.map((item) => ({
      shareId: String(item.SK).slice('SHARE#'.length),
      owner: user,
      tripId: String(item.tripId),
      createdAt: String(item.createdAt),
    }));
  }

  async commitShare(share: ShareRecord, usage: Usage, usageVersion: number): Promise<CommitResult> {
    const { shareId, owner, tripId, createdAt } = share;
    const record: TransactItem = {
      Put: {
        TableName: this.table,
        Item: { PK: `SHARE#${shareId}`, SK: 'SHARE', owner, tripId, createdAt },
        ConditionExpression: 'attribute_not_exists(PK)',
      },
    };
    const ref: TransactItem = {
      Put: {
        TableName: this.table,
        Item: { PK: userKey(owner), SK: `SHARE#${shareId}`, tripId, createdAt },
      },
    };
    // A share id collision (128 random bits) is as good as impossible; treat it as a retry.
    return this.transact(
      [record, ref, this.usagePut(owner, usage, usageVersion)],
      ['usageChanged', 'usageChanged', 'usageChanged'],
    );
  }

  async deleteShare(share: ShareRecord): Promise<void> {
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          { Delete: { TableName: this.table, Key: { PK: `SHARE#${share.shareId}`, SK: 'SHARE' } } },
          {
            Delete: {
              TableName: this.table,
              Key: { PK: userKey(share.owner), SK: `SHARE#${share.shareId}` },
            },
          },
        ],
      }),
    );
  }

  async deleteUser(user: string, shares: readonly ShareRecord[]): Promise<void> {
    const own = await this.query(userKey(user), '', { ProjectionExpression: 'PK, SK' });
    const keys = [
      ...own.map((item) => ({ PK: item.PK, SK: item.SK })),
      ...shares.map((s) => ({ PK: `SHARE#${s.shareId}`, SK: 'SHARE' })),
    ];
    for (let i = 0; i < keys.length; i += 25) {
      let pending: Item[] = keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } }));
      // BatchWrite can hand back unprocessed items under load; retry them with a short backoff.
      for (let attempt = 0; pending.length > 0; attempt++) {
        if (attempt > 0) await sleep(50 * 2 ** attempt);
        if (attempt > 6) throw new Error('Could not delete all of the account’s items');
        const result = await this.db.send(
          new BatchWriteCommand({ RequestItems: { [this.table]: pending } }),
        );
        pending = (result.UnprocessedItems?.[this.table] ?? []) as Item[];
      }
    }
  }

  private usagePut(user: string, usage: Usage, expected: number): TransactItem {
    return {
      Put: {
        TableName: this.table,
        Item: { PK: userKey(user), SK: 'USAGE', ...usage },
        ...(expected === 0
          ? { ConditionExpression: 'attribute_not_exists(PK)' }
          : {
              ConditionExpression: 'version = :version',
              ExpressionAttributeValues: { ':version': expected },
            }),
      },
    };
  }

  /** Run a transaction; on a failed condition, name which item's check failed. */
  private async transact(
    items: TransactItem[],
    failures: readonly CommitResult[],
  ): Promise<CommitResult> {
    try {
      await this.db.send(new TransactWriteCommand({ TransactItems: items }));
      return 'ok';
    } catch (error) {
      if (!(error instanceof TransactionCanceledException)) throw error;
      const reasons = error.CancellationReasons ?? [];
      const failed = reasons.findIndex((r) => r.Code === 'ConditionalCheckFailed');
      // Conflicts with another in-flight transaction are worth a retry too.
      if (failed === -1 && reasons.some((r) => r.Code === 'TransactionConflict')) {
        return 'usageChanged';
      }
      const result = failures[failed];
      if (result === undefined) throw error;
      return result;
    }
  }

  private async query(
    pk: string,
    skPrefix: string,
    extra: {
      FilterExpression?: string;
      ExpressionAttributeValues?: Item;
      ProjectionExpression?: string;
    } = {},
  ): Promise<Item[]> {
    const items: Item[] = [];
    let start: Item | undefined;
    do {
      const page = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: skPrefix ? 'PK = :pk AND begins_with(SK, :prefix)' : 'PK = :pk',
          ...extra,
          ExpressionAttributeValues: {
            ':pk': pk,
            ...(skPrefix ? { ':prefix': skPrefix } : {}),
            ...extra.ExpressionAttributeValues,
          },
          ExclusiveStartKey: start,
        }),
      );
      items.push(...(page.Items ?? []));
      start = page.LastEvaluatedKey;
    } while (start);
    return items;
  }
}

function toTrip(item: Item): TripRecord {
  const body = item.body instanceof Uint8Array ? gunzipSync(item.body).toString('utf8') : null;
  return {
    id: String(item.SK).slice('TRIP#'.length),
    rev: num(item.rev),
    seq: num(item.seq),
    deleted: item.deleted === true,
    updatedAt: String(item.updatedAt),
    bytes: num(item.bytes),
    body,
  };
}

function userKey(sub: string): string {
  return `USER#${sub}`;
}

function num(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
