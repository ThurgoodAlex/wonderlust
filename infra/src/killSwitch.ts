import { ApiGatewayV2Client, UpdateStageCommand } from '@aws-sdk/client-apigatewayv2';
import { createKillSwitch } from './caps';

const apigateway = new ApiGatewayV2Client({});

export const handler = createKillSwitch(
  async ({ rateLimit, burstLimit }) => {
    await apigateway.send(
      new UpdateStageCommand({
        ApiId: process.env.API_ID,
        StageName: '$default',
        DefaultRouteSettings: { ThrottlingRateLimit: rateLimit, ThrottlingBurstLimit: burstLimit },
      }),
    );
  },
  {
    rateLimit: Number(process.env.RATE_LIMIT ?? '50'),
    burstLimit: Number(process.env.BURST_LIMIT ?? '100'),
  },
);
