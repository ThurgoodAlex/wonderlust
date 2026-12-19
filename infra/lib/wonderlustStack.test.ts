import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';
import { GitHubDeployStack } from './githubDeployStack';
import { readSettings } from './settings';
import { WonderlustStack } from './wonderlustStack';

function synth(context: Record<string, unknown> = {}): Template {
  // Skip Lambda bundling: these tests check wiring, not the bundled code.
  const app = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
  const settings = readSettings((key) => context[key]);
  return Template.fromStack(new WonderlustStack(app, 'Test', settings));
}

describe('WonderlustStack', () => {
  let template: Template;
  beforeAll(() => {
    template = synth({ alertEmail: 'alerts@example.com' });
  });

  it('caps sign-ups with a pre-sign-up trigger on the user pool', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      LambdaConfig: { PreSignUp: Match.anyValue() },
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: { MAX_USERS: '5000' } },
    });
  });

  it('styles the hosted sign-in pages to match the app', () => {
    // Branding needs the Essentials plan and the newer managed login (version 2).
    template.hasResourceProperties('AWS::Cognito::UserPool', { UserPoolTier: 'ESSENTIALS' });
    template.hasResourceProperties('AWS::Cognito::UserPoolDomain', { ManagedLoginVersion: 2 });
    template.hasResourceProperties('AWS::Cognito::ManagedLoginBranding', {
      ClientId: Match.anyValue(),
      Assets: Match.arrayWith([Match.objectLike({ Category: 'FORM_LOGO' })]),
    });
  });

  it('builds a queued city with a Python Lambda started by the table stream', () => {
    template.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
      StreamSpecification: { StreamViewType: 'NEW_IMAGE' },
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Handler: 'wonderlust_packs.lambda_build.handler',
      Runtime: 'python3.13',
      Timeout: 480,
      Environment: { Variables: Match.objectLike({ WONDERLUST_BUILD_DIR: '/tmp/build' }) },
    });
    template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
      MaximumRetryAttempts: 0,
      BatchSize: 1,
      FilterCriteria: { Filters: [{ Pattern: Match.stringLikeRegexp('queued') }] },
    });
  });

  it('serves city packs from their own bucket at /cities/*', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: {
        CacheBehaviors: Match.arrayWith([Match.objectLike({ PathPattern: '/cities/*' })]),
      },
    });
  });

  it('forgets saved regional extracts after a week', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      LifecycleConfiguration: {
        Rules: Match.arrayWith([
          Match.objectLike({ Prefix: 'regions/', ExpirationInDays: 7, Status: 'Enabled' }),
        ]),
      },
    });
  });

  it('serves the curated packs and map tiles from the same bucket at /packs/*', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: {
        CacheBehaviors: Match.arrayWith([Match.objectLike({ PathPattern: '/packs/*' })]),
      },
    });
    template.hasOutput('PacksBucketName', {});
  });

  it('throttles the API stage', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: { ThrottlingRateLimit: 50, ThrottlingBurstLimit: 100 },
    });
  });

  it('puts every API route behind the Cognito JWT authorizer', () => {
    const routes = template.findResources('AWS::ApiGatewayV2::Route');
    const keys = Object.values(routes).map((r) => r.Properties.RouteKey as string);
    expect(keys.sort()).toEqual([
      'DELETE /api/me',
      'DELETE /api/shares/{shareId}',
      'DELETE /api/trips/{id}',
      'GET /api/cities/{cityId}',
      'GET /api/shares',
      'GET /api/trips',
      'POST /api/cities',
      'POST /api/trips/{id}/share',
      'PUT /api/trips/{id}',
    ]);
    for (const route of Object.values(routes)) {
      expect(route.Properties.AuthorizationType).toBe('JWT');
    }
  });

  it('runs the kill switch from a $20 budget at 100%, with email alerts before', () => {
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: { BudgetLimit: { Amount: 20, Unit: 'USD' }, TimeUnit: 'MONTHLY' },
      NotificationsWithSubscribers: [
        Match.objectLike({ Notification: Match.objectLike({ Threshold: 50 }) }),
        Match.objectLike({ Notification: Match.objectLike({ Threshold: 80 }) }),
        Match.objectLike({
          Notification: Match.objectLike({ Threshold: 100 }),
          Subscribers: Match.arrayWith([Match.objectLike({ SubscriptionType: 'SNS' })]),
        }),
      ],
    });
    template.hasResourceProperties('AWS::SNS::Subscription', { Protocol: 'lambda' });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([Match.objectLike({ Action: 'apigateway:PATCH' })]),
      },
    });
  });

  it('upgrades quick packs in a capped CodeBuild project the quick build can start', () => {
    template.hasResourceProperties('AWS::CodeBuild::Project', {
      TimeoutInMinutes: 30,
      ConcurrentBuildLimit: 2,
      Environment: Match.objectLike({ ComputeType: 'BUILD_GENERAL1_MEDIUM' }),
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([Match.objectLike({ Action: 'codebuild:StartBuild' })]),
      },
    });
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: Match.objectLike({ FULL_BUILD_PROJECT: Match.anyValue() }) },
    });
  });

  it('keeps buckets private and serves them through CloudFront', () => {
    template.allResourcesProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: Match.arrayWith([
          Match.objectLike({ PathPattern: '/api/*' }),
          Match.objectLike({ PathPattern: '/s/*' }),
        ]),
      }),
    });
  });

  it('keeps prod data on destroy and protects it from deletion', () => {
    const prod = synth({ stage: 'prod' });
    prod.hasResource('AWS::DynamoDB::GlobalTable', {
      DeletionPolicy: 'Retain',
      Properties: Match.objectLike({
        Replicas: [Match.objectLike({ DeletionProtectionEnabled: true })],
      }),
    });
    prod.hasResourceProperties('AWS::Cognito::UserPool', { DeletionProtection: 'ACTIVE' });
  });

  it('serves the app from a custom domain only when one is configured', () => {
    expect(template.findResources('AWS::CloudFront::Distribution')).toBeDefined();
    const arn = 'arn:aws:acm:us-east-1:123456789012:certificate/abc';
    const custom = synth({ customDomain: 'wonderlustapp.com', certificateArn: arn });
    custom.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Aliases: ['wonderlustapp.com'],
        ViewerCertificate: Match.objectLike({ AcmCertificateArn: arn }),
      }),
    });
    custom.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      CallbackURLs: Match.arrayWith(['https://wonderlustapp.com/']),
      LogoutURLs: Match.arrayWith(['https://wonderlustapp.com/']),
    });
    const plain = template.findResources('AWS::CloudFront::Distribution');
    for (const dist of Object.values(plain)) {
      expect(dist.Properties.DistributionConfig.Aliases).toBeUndefined();
    }
  });

  it('ignores a custom domain without its certificate', () => {
    const half = synth({ customDomain: 'wonderlustapp.com' });
    for (const dist of Object.values(half.findResources('AWS::CloudFront::Distribution'))) {
      expect(dist.Properties.DistributionConfig.Aliases).toBeUndefined();
    }
  });

  it('lets prod sign in from wonderlustapp.com without any extra setting', () => {
    const prod = synth({ stage: 'prod' });
    prod.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      CallbackURLs: Match.arrayWith(['https://wonderlustapp.com/']),
      LogoutURLs: Match.arrayWith(['https://wonderlustapp.com/']),
    });
    const urls = JSON.stringify(template.findResources('AWS::Cognito::UserPoolClient'));
    expect(urls).not.toContain('wonderlustapp.com');
  });

  it('adds Google sign-in only when configured', () => {
    expect(template.findResources('AWS::Cognito::UserPoolIdentityProvider')).toEqual({});
    synth({ googleClientId: 'abc.apps.googleusercontent.com' }).hasResourceProperties(
      'AWS::Cognito::UserPoolIdentityProvider',
      { ProviderName: 'Google' },
    );
  });
});

describe('GitHubDeployStack', () => {
  it('lets only main of the repository assume the deploy role', () => {
    const app = new App();
    const stack = new GitHubDeployStack(app, 'Deploy', {
      repository: 'ThurgoodAlex@122423724/wonderlust@1501407772',
      oidcProviderArn: null,
    });
    Template.fromStack(stack).hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub':
                  'repo:ThurgoodAlex@122423724/wonderlust@1501407772:ref:refs/heads/main',
              },
            },
          }),
        ],
      },
    });
  });
});
