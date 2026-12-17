import { CfnOutput, Duration, Stack, type StackProps, aws_iam as iam } from 'aws-cdk-lib';
import type { Construct } from 'constructs';

export interface GitHubDeployProps extends StackProps {
  /**
   * The repository allowed to deploy, as GitHub names it in the OIDC subject. Repositories created
   * since mid-2026 carry permanent ids: `owner@ownerId/name@repoId`. Look it up with
   * `gh api repos/{owner}/{name}/actions/oidc/customization/sub`.
   */
  readonly repository: string;
  /** An existing GitHub OIDC provider's ARN; an account can only have one. */
  readonly oidcProviderArn: string | null;
}

/**
 * A role GitHub Actions can assume from `main` to deploy, so no long-lived AWS keys live in
 * GitHub (ADR-015, "Security and privacy"). Deployed once, by hand, with admin credentials.
 */
export class GitHubDeployStack extends Stack {
  constructor(scope: Construct, id: string, props: GitHubDeployProps) {
    super(scope, id, props);
    const provider = props.oidcProviderArn
      ? iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(
          this,
          'GitHub',
          props.oidcProviderArn,
        )
      : new iam.OpenIdConnectProvider(this, 'GitHub', {
          url: 'https://token.actions.githubusercontent.com',
          clientIds: ['sts.amazonaws.com'],
        });

    const role = new iam.Role(this, 'DeployRole', {
      roleName: 'wonderlust-github-deploy',
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': `repo:${props.repository}:ref:refs/heads/main`,
        },
      }),
    });
    // `cdk deploy` works through the roles `cdk bootstrap` made.
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
      }),
    );
    // Upload the built app and invalidate the CDN.
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket', 's3:PutObject', 's3:DeleteObject'],
        resources: ['arn:aws:s3:::wonderlust-*', 'arn:aws:s3:::wonderlust-*/*'],
      }),
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['cloudfront:CreateInvalidation', 'cloudformation:DescribeStacks'],
        resources: ['*'],
      }),
    );
    new CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
  }
}
