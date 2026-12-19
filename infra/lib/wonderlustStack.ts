import {
  CfnOutput,
  Duration,
  Fn,
  RemovalPolicy,
  SecretValue,
  Stack,
  type StackProps,
  aws_budgets as budgets,
  aws_certificatemanager as acm,
  aws_cloudfront as cloudfront,
  aws_codebuild as codebuild,
  aws_cloudfront_origins as origins,
  aws_cognito as cognito,
  aws_dynamodb as dynamodb,
  aws_ecr_assets as ecrAssets,
  aws_iam as iam,
  aws_lambda as lambda,
  aws_lambda_event_sources as eventSources,
  aws_lambda_nodejs as nodejs,
  aws_logs as logs,
  aws_s3 as s3,
  aws_s3_deployment as s3deploy,
  aws_sns as sns,
  aws_sns_subscriptions as subscriptions,
  aws_ssm as ssm,
} from 'aws-cdk-lib';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type { Construct } from 'constructs';
import { fileURLToPath } from 'node:url';
import { SIGN_IN_SETTINGS, signInAssets } from './signInBranding';
import type { Settings } from './settings';

const SOURCE = fileURLToPath(new URL('../src/', import.meta.url));
/** The Python pack builder, which has no dependencies, so it ships as plain source. */
const PACK_BUILDER = fileURLToPath(new URL('../../packs/src/', import.meta.url));
/** The folder the full city build's image is made from (`Dockerfile.full`). */
const PACKS_DIR = fileURLToPath(new URL('../../packs/', import.meta.url));

/**
 * Accounts, trip sync and share links (ADR-015): Cognito, an HTTP API on Lambda, one DynamoDB
 * table, S3 + CloudFront for the app, packs and share snapshots, and the hard spending caps.
 */
export class WonderlustStack extends Stack {
  constructor(scope: Construct, id: string, settings: Settings, props?: StackProps) {
    super(scope, id, props);
    const prod = settings.stage === 'prod';
    const removalPolicy = prod ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY;
    const distributionParameter = `/wonderlust/${settings.stage}/distribution-id`;

    // Storage --------------------------------------------------------------------------------

    const table = new dynamodb.TableV2(this, 'Table', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billing: dynamodb.Billing.onDemand(),
      // Newly queued cities start a build (ADR-019): the stream invokes the build Lambda.
      dynamoStream: dynamodb.StreamViewType.NEW_IMAGE,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: prod },
      deletionProtection: prod,
      removalPolicy,
    });

    const bucketDefaults = {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy,
      autoDeleteObjects: !prod,
    };
    /** The built web app, uploaded by the deploy workflow. */
    const site = new s3.Bucket(this, 'SiteBucket', bucketDefaults);
    /** Share snapshots at `s/{shareId}`; only the API writes here. */
    const shares = new s3.Bucket(this, 'SharesBucket', bucketDefaults);

    /**
     * Every city's files: the curated packs and map tiles at `packs/{city}.v1.*` (served at
     * `/packs/*`, uploaded by the deploy workflow) and on-demand cities at `cities/{id}/...`
     * (served at `/cities/*`, written by the builder).
     */
    const cityPacks = new s3.Bucket(this, 'CityPacksBucket', {
      ...bucketDefaults,
      // Regional map extracts the full builds keep so a region downloads once a week at most.
      lifecycleRules: [{ prefix: 'regions/', expiration: Duration.days(7) }],
    });

    // On-demand cities (ADR-019) ---------------------------------------------------------------

    // The full pack, built in the background after the quick one: footpath routes, descriptions
    // and the offline map. The build downloads a regional OSM extract and runs Planetiler, so it
    // needs more than a Lambda gives: 8 vCPUs and 15 GB for about 10 minutes (~$0.10 a city).
    const fullBuild = new codebuild.Project(this, 'FullCityBuild', {
      description: 'Upgrades an on-demand city from a quick pack to a full one (ADR-019)',
      environment: {
        buildImage: codebuild.LinuxBuildImage.fromAsset(this, 'FullCityBuildImage', {
          directory: PACKS_DIR,
          file: 'Dockerfile.full',
          platform: ecrAssets.Platform.LINUX_AMD64,
        }),
        computeType: codebuild.ComputeType.MEDIUM,
      },
      buildSpec: codebuild.BuildSpec.fromObject({
        version: '0.2',
        phases: { build: { commands: ['full-build "$CITY"'] } },
      }),
      // Hard caps (ADR-019): a stuck build stops, and only two run at once.
      timeout: Duration.minutes(30),
      concurrentBuildLimit: 2,
      logging: {
        cloudWatch: {
          logGroup: new logs.LogGroup(this, 'FullCityBuildLogs', {
            retention: logs.RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.DESTROY,
          }),
        },
      },
      environmentVariables: {
        TABLE_NAME: { value: table.tableName },
        PACKS_BUCKET: { value: cityPacks.bucketName },
      },
    });
    table.grantWriteData(fullBuild);
    cityPacks.grantReadWrite(fullBuild);

    const cityBuild = new lambda.Function(this, 'CityBuild', {
      code: lambda.Code.fromAsset(PACK_BUILDER, { exclude: ['**/__pycache__', '**/*.pyc'] }),
      handler: 'wonderlust_packs.lambda_build.handler',
      runtime: lambda.Runtime.PYTHON_3_13,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 1024,
      // A quick build is mostly waiting on Overpass and Wikidata: about 3 minutes, longer when
      // Overpass is busy. Stuck builds stop here.
      timeout: Duration.minutes(8),
      environment: {
        TABLE_NAME: table.tableName,
        PACKS_BUCKET: cityPacks.bucketName,
        FULL_BUILD_PROJECT: fullBuild.projectName,
        // A Lambda can only write to /tmp.
        WONDERLUST_BUILD_DIR: '/tmp/build',
      },
      logGroup: new logs.LogGroup(this, 'CityBuildLogs', {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    table.grantWriteData(cityBuild);
    cityPacks.grantPut(cityBuild);
    cityBuild.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['codebuild:StartBuild'],
        resources: [fullBuild.projectArn],
      }),
    );
    cityBuild.addEventSource(
      new eventSources.DynamoEventSource(table, {
        startingPosition: lambda.StartingPosition.LATEST,
        batchSize: 1,
        // A failed build records its own reason; retrying would build the city again.
        retryAttempts: 0,
        filters: [
          lambda.FilterCriteria.filter({
            dynamodb: {
              Keys: { PK: { S: lambda.FilterRule.beginsWith('CITY#') } },
              NewImage: { status: { S: ['queued'] } },
            },
          }),
        ],
      }),
    );

    // Sign-in --------------------------------------------------------------------------------

    const preSignUp = this.fn('PreSignUp', 'preSignUp.ts', {
      MAX_USERS: String(settings.maxUsers),
    });
    // Built from parts rather than pool.userPoolArn, which would make the pool depend on itself.
    preSignUp.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['cognito-idp:DescribeUserPool'],
        resources: [
          this.formatArn({ service: 'cognito-idp', resource: 'userpool', resourceName: '*' }),
        ],
      }),
    );

    const pool = new cognito.UserPool(this, 'Users', {
      // Lite can't style the sign-in pages. Both plans are free to 10,000 monthly users.
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      passwordPolicy: { minLength: 10, requireSymbols: false },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      lambdaTriggers: { preSignUp },
      deletionProtection: prod,
      removalPolicy,
    });
    const domain = pool.addDomain('Domain', {
      cognitoDomain: { domainPrefix: settings.authDomainPrefix },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });

    const providers: cognito.UserPoolClientIdentityProvider[] = [
      cognito.UserPoolClientIdentityProvider.COGNITO,
    ];
    const idps: Construct[] = [];
    if (settings.googleClientId) {
      idps.push(
        new cognito.UserPoolIdentityProviderGoogle(this, 'Google', {
          userPool: pool,
          clientId: settings.googleClientId,
          clientSecretValue: SecretValue.secretsManager('wonderlust/google'),
          scopes: ['openid', 'email', 'profile'],
          attributeMapping: { email: cognito.ProviderAttribute.GOOGLE_EMAIL },
        }),
      );
      providers.push(cognito.UserPoolClientIdentityProvider.GOOGLE);
    }
    if (settings.apple) {
      idps.push(
        new cognito.UserPoolIdentityProviderApple(this, 'Apple', {
          userPool: pool,
          clientId: settings.apple.servicesId,
          teamId: settings.apple.teamId,
          keyId: settings.apple.keyId,
          privateKeyValue: SecretValue.secretsManager('wonderlust/apple'),
          scopes: ['email'],
          attributeMapping: { email: cognito.ProviderAttribute.APPLE_EMAIL },
        }),
      );
      providers.push(cognito.UserPoolClientIdentityProvider.APPLE);
    }

    // API ------------------------------------------------------------------------------------

    const apiFn = this.fn('Api', 'api/handler.ts', {
      TABLE_NAME: table.tableName,
      SHARES_BUCKET: shares.bucketName,
      DISTRIBUTION_ID_PARAMETER: distributionParameter,
      USER_POOL_ID: pool.userPoolId,
    });
    if (settings.lambdaConcurrency !== null) {
      (apiFn.node.defaultChild as lambda.CfnFunction).reservedConcurrentExecutions =
        settings.lambdaConcurrency;
    }
    table.grantReadWriteData(apiFn);
    shares.grantPut(apiFn);
    shares.grantDelete(apiFn);
    pool.grant(apiFn, 'cognito-idp:AdminDeleteUser');
    // By name, not by reference: the distribution depends on the API, so the API can't depend
    // on the distribution. The id is looked up at runtime from SSM instead.
    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [
          this.formatArn({
            service: 'ssm',
            resource: 'parameter',
            resourceName: distributionParameter.slice(1),
          }),
        ],
      }),
    );
    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['cloudfront:CreateInvalidation'],
        resources: [
          this.formatArn({
            service: 'cloudfront',
            region: '',
            resource: 'distribution',
            resourceName: '*',
          }),
        ],
      }),
    );

    const api = new apigw.HttpApi(this, 'HttpApi', {
      createDefaultStage: false,
      // Only needed for a dev server on another origin; the app itself calls /api on its own.
      ...(settings.extraOrigins.length > 0
        ? {
            corsPreflight: {
              allowOrigins: [...settings.extraOrigins],
              allowHeaders: ['authorization', 'content-type'],
              allowMethods: [
                apigw.CorsHttpMethod.GET,
                apigw.CorsHttpMethod.PUT,
                apigw.CorsHttpMethod.POST,
                apigw.CorsHttpMethod.DELETE,
              ],
              maxAge: Duration.hours(1),
            },
          }
        : {}),
    });
    api.addStage('Stage', {
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: settings.rateLimit, burstLimit: settings.burstLimit },
    });

    // CDN ------------------------------------------------------------------------------------

    const apiDomain = Fn.select(2, Fn.split('/', api.apiEndpoint));
    const siteOrigin = origins.S3BucketOrigin.withOriginAccessControl(site);
    const packsOrigin = origins.S3BucketOrigin.withOriginAccessControl(cityPacks);
    const distribution = new cloudfront.Distribution(this, 'Cdn', {
      defaultRootObject: 'index.html',
      ...(settings.customDomain && settings.certificateArn
        ? {
            domainNames: [settings.customDomain],
            certificate: acm.Certificate.fromCertificateArn(
              this,
              'Certificate',
              settings.certificateArn,
            ),
          }
        : {}),
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: siteOrigin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new origins.HttpOrigin(apiDomain),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
        '/cities/*': {
          origin: packsOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
        '/packs/*': {
          origin: packsOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
        '/s/*': {
          origin: origins.S3BucketOrigin.withOriginAccessControl(shares),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
      },
    });
    new ssm.StringParameter(this, 'DistributionIdParameter', {
      parameterName: distributionParameter,
      stringValue: distribution.distributionId,
    });
    const cloudFrontUrl = `https://${distribution.distributionDomainName}`;
    const appUrl = settings.customDomain ? `https://${settings.customDomain}` : cloudFrontUrl;
    // Keep the CloudFront address signing in too, so a DNS slip never locks everyone out.
    const appUrls = [...new Set([appUrl, cloudFrontUrl])];

    const client = pool.addClient('WebClient', {
      generateSecret: false,
      authFlows: {},
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: [...appUrls, ...settings.extraOrigins].map((o) => `${o}/`),
        logoutUrls: [...appUrls, ...settings.extraOrigins].map((o) => `${o}/`),
      },
      supportedIdentityProviders: providers,
      preventUserExistenceErrors: true,
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      enableTokenRevocation: true,
    });
    for (const idp of idps) client.node.addDependency(idp);
    new cognito.CfnManagedLoginBranding(this, 'SignInBranding', {
      userPoolId: pool.userPoolId,
      clientId: client.userPoolClientId,
      settings: SIGN_IN_SETTINGS,
      assets: signInAssets(),
    });

    const authorizer = new HttpUserPoolAuthorizer('Cognito', pool, { userPoolClients: [client] });
    const integration = new HttpLambdaIntegration('Api', apiFn);
    const routes: [apigw.HttpMethod, string][] = [
      [apigw.HttpMethod.GET, '/api/trips'],
      [apigw.HttpMethod.PUT, '/api/trips/{id}'],
      [apigw.HttpMethod.DELETE, '/api/trips/{id}'],
      [apigw.HttpMethod.POST, '/api/trips/{id}/share'],
      [apigw.HttpMethod.GET, '/api/shares'],
      [apigw.HttpMethod.DELETE, '/api/shares/{shareId}'],
      [apigw.HttpMethod.POST, '/api/cities'],
      [apigw.HttpMethod.GET, '/api/cities/{cityId}'],
      [apigw.HttpMethod.DELETE, '/api/me'],
    ];
    for (const [method, path] of routes) {
      api.addRoutes({ path, methods: [method], integration, authorizer });
    }

    // The web app reads this at startup; without it, sign-in stays hidden.
    new s3deploy.BucketDeployment(this, 'Config', {
      destinationBucket: site,
      sources: [
        s3deploy.Source.jsonData('config.json', {
          api: '/api',
          testCopy: settings.stage !== 'prod',
          auth: { url: domain.baseUrl(), clientId: client.userPoolClientId },
        }),
      ],
      prune: false,
      distribution,
      distributionPaths: ['/config.json'],
    });

    // Budget kill switch (ADR-015 "Hard spending cap", item 5) -------------------------------

    const killSwitch = this.fn('KillSwitch', 'killSwitch.ts', {
      API_ID: api.apiId,
      RATE_LIMIT: String(settings.rateLimit),
      BURST_LIMIT: String(settings.burstLimit),
    });
    killSwitch.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['apigateway:PATCH'],
        resources: [
          this.formatArn({
            service: 'apigateway',
            account: '',
            resource: `/apis/${api.apiId}/stages`,
            resourceName: '*',
          }),
        ],
      }),
    );
    const alarm = new sns.Topic(this, 'BudgetAlarm', { enforceSSL: true });
    alarm.addToResourcePolicy(
      new iam.PolicyStatement({
        principals: [new iam.ServicePrincipal('budgets.amazonaws.com')],
        actions: ['sns:Publish'],
        resources: [alarm.topicArn],
      }),
    );
    alarm.addSubscription(new subscriptions.LambdaSubscription(killSwitch));

    const email = settings.alertEmail
      ? [{ subscriptionType: 'EMAIL', address: settings.alertEmail }]
      : [];
    const notify = (threshold: number, subscribers: budgets.CfnBudget.SubscriberProperty[]) => ({
      notification: {
        notificationType: 'ACTUAL',
        comparisonOperator: 'GREATER_THAN',
        threshold,
        thresholdType: 'PERCENTAGE',
      },
      subscribers,
    });
    new budgets.CfnBudget(this, 'Budget', {
      budget: {
        budgetName: `wonderlust-${settings.stage}`,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: settings.monthlyBudgetUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [
        ...(email.length > 0 ? [notify(50, email), notify(80, email)] : []),
        notify(100, [{ subscriptionType: 'SNS', address: alarm.topicArn }, ...email]),
      ],
    });

    // Outputs --------------------------------------------------------------------------------

    new CfnOutput(this, 'AppUrl', { value: appUrl });
    new CfnOutput(this, 'SiteBucketName', { value: site.bucketName });
    new CfnOutput(this, 'PacksBucketName', { value: cityPacks.bucketName });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'UserPoolId', { value: pool.userPoolId });
    new CfnOutput(this, 'WebClientId', { value: client.userPoolClientId });
    new CfnOutput(this, 'AuthUrl', { value: domain.baseUrl() });
    new CfnOutput(this, 'KillSwitchFunction', { value: killSwitch.functionName });
  }

  private fn(id: string, entry: string, environment: Record<string, string>) {
    return new nodejs.NodejsFunction(this, id, {
      entry: `${SOURCE}${entry}`,
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      environment,
      logGroup: new logs.LogGroup(this, `${id}Logs`, {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
      bundling: { minify: true, target: 'node22' },
    });
  }
}
