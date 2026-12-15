import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import {
  AdminDeleteUserCommand,
  CognitoIdentityProviderClient,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import type { Identity, Publisher } from './store';

/** How long browsers and CloudFront may keep a snapshot; a revoke also invalidates the CDN copy. */
const SNAPSHOT_CACHE = 'public, max-age=300';

/** Share snapshots in S3 at `s/{shareId}`, served by CloudFront at `/s/{shareId}`. */
export class S3Publisher implements Publisher {
  private distribution: Promise<string> | undefined;

  constructor(
    private readonly bucket: string,
    /** SSM parameter holding the CloudFront distribution id (see the stack for why). */
    private readonly distributionParameter: string,
    private readonly s3 = new S3Client({}),
    private readonly cloudfront = new CloudFrontClient({}),
    private readonly ssm = new SSMClient({}),
  ) {}

  async put(shareId: string, json: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: `s/${shareId}`,
        Body: json,
        ContentType: 'application/json',
        CacheControl: SNAPSHOT_CACHE,
      }),
    );
  }

  async remove(shareId: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: `s/${shareId}` }));
    await this.cloudfront.send(
      new CreateInvalidationCommand({
        DistributionId: await this.distributionId(),
        InvalidationBatch: {
          CallerReference: `revoke-${shareId}-${Date.now()}`,
          Paths: { Quantity: 1, Items: [`/s/${shareId}`] },
        },
      }),
    );
  }

  private distributionId(): Promise<string> {
    this.distribution ??= this.ssm
      .send(new GetParameterCommand({ Name: this.distributionParameter }))
      .then(({ Parameter }) => {
        if (!Parameter?.Value) throw new Error('Distribution id parameter is empty');
        return Parameter.Value;
      });
    return this.distribution;
  }
}

export class CognitoIdentity implements Identity {
  constructor(
    private readonly userPoolId: string,
    private readonly cognito = new CognitoIdentityProviderClient({}),
  ) {}

  async deleteUser(username: string): Promise<void> {
    try {
      await this.cognito.send(
        new AdminDeleteUserCommand({ UserPoolId: this.userPoolId, Username: username }),
      );
    } catch (error) {
      // Deleting twice (a retried request) is fine.
      if (!(error instanceof UserNotFoundException)) throw error;
    }
  }
}
