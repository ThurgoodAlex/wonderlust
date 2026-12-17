import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { randomBytes } from 'node:crypto';
import { CognitoIdentity, S3Publisher } from './aws';
import { DynamoStore } from './dynamoStore';
import { route } from './router';
import { DynamoCityStore } from '../cities/dynamoStore';
import { CITY_LIMITS, createCityService } from '../cities/service';
import { createService, LIMITS } from './service';

// Lambda entry for every /api route. Clients are created once per container and reused.
const service = createService({
  store: new DynamoStore(env('TABLE_NAME')),
  publisher: new S3Publisher(env('SHARES_BUCKET'), env('DISTRIBUTION_ID_PARAMETER')),
  identity: new CognitoIdentity(env('USER_POOL_ID')),
  limits: LIMITS,
  now: () => new Date(),
  randomId: () => randomBytes(16).toString('base64url'),
});

const cities = createCityService({
  store: new DynamoCityStore(env('TABLE_NAME')),
  limits: CITY_LIMITS,
  now: () => new Date(),
});

export async function handler(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> {
  try {
    return await route(service, cities, event);
  } catch (error) {
    // Log the route and error only: trip bodies are location history and never go in logs.
    console.error(event.routeKey, error instanceof Error ? error.name : 'Error', String(error));
    return {
      statusCode: 500,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      body: '{"error":"internal"}',
    };
  }
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
