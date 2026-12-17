import { App, Tags } from 'aws-cdk-lib';
import { GitHubDeployStack } from '../lib/githubDeployStack';
import { readSettings } from '../lib/settings';
import { WonderlustStack } from '../lib/wonderlustStack';

const app = new App();
const settings = readSettings((key) => app.node.tryGetContext(key));
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION };

new WonderlustStack(app, `Wonderlust-${settings.stage}`, settings, { env });
new GitHubDeployStack(app, 'WonderlustGitHubDeploy', {
  env,
  repository: String(
    app.node.tryGetContext('githubRepository') ?? 'ThurgoodAlex@122423724/wonderlust@1497085604',
  ),
  oidcProviderArn: (app.node.tryGetContext('githubOidcProviderArn') as string | undefined) ?? null,
});
Tags.of(app).add('project', 'wonderlust');
