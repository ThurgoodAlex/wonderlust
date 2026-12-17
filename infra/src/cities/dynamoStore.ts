import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { CityRecord, CityStatus, CityStore } from './store';

// Same table as the sync API (ADR-019):
//   City     PK=CITY#{id}   SK=STATE   status, requestedBy, updatedAt, stage, build, name, reason
//   Counter  PK=CAP#{key}   SK=COUNT   n
// The build Lambda (Python, packs/src/wonderlust_packs/lambda_build.py) updates the City item.

export class DynamoCityStore implements CityStore {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    client = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client);
  }

  async getCity(id: string): Promise<CityRecord | null> {
    const { Item: item } = await this.db.send(
      new GetCommand({ TableName: this.table, Key: cityKey(id), ConsistentRead: true }),
    );
    if (!item) return null;
    const text = (name: string) => (typeof item[name] === 'string' ? (item[name] as string) : '');
    const optional = (name: string) => (text(name) ? { [name]: text(name) } : {});
    return {
      id,
      status: text('status') as CityStatus,
      requestedBy: text('requestedBy'),
      updatedAt: text('updatedAt'),
      ...optional('stage'),
      ...optional('build'),
      ...optional('name'),
      ...optional('reason'),
    };
  }

  async claimCity(city: CityRecord, retryBefore: string): Promise<boolean> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: {
            ...cityKey(city.id),
            status: city.status,
            requestedBy: city.requestedBy,
            updatedAt: city.updatedAt,
          },
          ConditionExpression:
            'attribute_not_exists(PK) OR (#status = :failed AND updatedAt < :before)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':failed': 'failed', ':before': retryBefore },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async releaseCity(id: string): Promise<void> {
    try {
      await this.db.send(
        new DeleteCommand({
          TableName: this.table,
          Key: cityKey(id),
          ConditionExpression: '#status = :queued',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':queued': 'queued' },
        }),
      );
    } catch (error) {
      // The build already picked it up: leave it.
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
  }

  async takeSlot(key: string, max: number): Promise<boolean> {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: counterKey(key),
          UpdateExpression: 'ADD n :one',
          ConditionExpression: 'attribute_not_exists(n) OR n < :max',
          ExpressionAttributeValues: { ':one': 1, ':max': max },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async returnSlot(key: string): Promise<void> {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: counterKey(key),
          UpdateExpression: 'ADD n :minusOne',
          ConditionExpression: 'n > :zero',
          ExpressionAttributeValues: { ':minusOne': -1, ':zero': 0 },
        }),
      );
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
  }
}

function cityKey(id: string) {
  return { PK: `CITY#${id}`, SK: 'STATE' };
}

function counterKey(key: string) {
  return { PK: `CAP#${key}`, SK: 'COUNT' };
}
