import {
  CognitoIdentityProviderClient,
  DescribeUserPoolCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { createPreSignUp } from './caps';

const cognito = new CognitoIdentityProviderClient({});

export const handler = createPreSignUp(
  async (userPoolId) => {
    const { UserPool } = await cognito.send(
      new DescribeUserPoolCommand({ UserPoolId: userPoolId }),
    );
    return UserPool?.EstimatedNumberOfUsers ?? 0;
  },
  Number(process.env.MAX_USERS ?? '5000'),
);
