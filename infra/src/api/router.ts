import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import type { CityService } from '../cities/service';
import type { Caller, Reply, Service } from './service';

/** Turn an API Gateway HTTP API request into a service call, and its reply into a response. */
export async function route(
  service: Service,
  cities: CityService,
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> {
  const claims = event.requestContext.authorizer.jwt.claims;
  const sub = claims.sub;
  const username = claims.username ?? claims['cognito:username'];
  if (typeof sub !== 'string' || typeof username !== 'string') return respond({ status: 401 });
  const caller: Caller = { sub, username };
  const params = event.pathParameters ?? {};
  const id = params.id ?? '';

  let body: unknown = null;
  if (event.body) {
    try {
      const text = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body;
      body = JSON.parse(text) as unknown;
    } catch {
      return respond({ status: 400, body: { error: 'badJson' } });
    }
  }

  switch (event.routeKey) {
    case 'GET /api/trips':
      return respond(await service.listTrips(caller, event.queryStringParameters?.since));
    case 'PUT /api/trips/{id}':
      return respond(await service.putTrip(caller, id, body));
    case 'DELETE /api/trips/{id}':
      return respond(await service.deleteTrip(caller, id));
    case 'POST /api/trips/{id}/share':
      return respond(await service.shareTrip(caller, id, body));
    case 'GET /api/shares':
      return respond(await service.listShares(caller));
    case 'DELETE /api/shares/{shareId}':
      return respond(await service.revokeShare(caller, params.shareId ?? ''));
    case 'POST /api/cities':
      return respond(await cities.request(caller, body));
    case 'GET /api/cities/{cityId}':
      return respond(await cities.status(params.cityId ?? ''));
    case 'DELETE /api/me':
      return respond(await service.deleteAccount(caller));
    default:
      return respond({ status: 404, body: { error: 'notFound' } });
  }
}

function respond(reply: Reply): APIGatewayProxyResultV2 {
  return {
    statusCode: reply.status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: reply.body === undefined ? '' : JSON.stringify(reply.body),
  };
}
