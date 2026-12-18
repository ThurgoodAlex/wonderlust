# infra

The optional backend from [ADR-015](../docs/adr/0015-accounts-sync-sharing.md): sign-in, trip sync
and share links on AWS serverless, defined with AWS CDK in TypeScript. Planning never touches it;
the app works fully signed out and offline.

```
CloudFront ─┬─ /            → S3 site bucket: the web app, its city packs, config.json
            ├─ /s/{shareId} → S3 shares bucket: share snapshots (public, read-only)
            └─ /api/*       → API Gateway HTTP API (Cognito JWT) → one Lambda → DynamoDB
Cognito user pool (Essentials): email + password, optional Google and Apple, hosted sign-in with PKCE
```

| Path                       | What                                                              |
| -------------------------- | ----------------------------------------------------------------- |
| `bin/app.ts`               | CDK app: `Wonderlust-{stage}` and `WonderlustGitHubDeploy` stacks |
| `lib/wonderlustStack.ts`   | Every resource, the caps and the outputs                          |
| `lib/signInBranding.ts`    | Look of the hosted sign-in pages; images in `assets/`             |
| `lib/githubDeployStack.ts` | OIDC role GitHub Actions assumes from `main`; no keys in GitHub   |
| `src/api/service.ts`       | API rules: revisions, 409 conflicts, quotas, share snapshots      |
| `src/api/router.ts`        | HTTP API event → service call                                     |
| `src/api/dynamoStore.ts`   | DynamoDB single table, transactional commits                      |
| `src/api/aws.ts`           | S3 + CloudFront snapshot publisher, Cognito account deletion      |
| `src/caps.ts`              | Sign-up cap and budget kill switch                                |

## Commands

```sh
npm test -w infra        # API rules on an in-memory store, stack assertions
npm run typecheck -w infra
npm run synth -w infra   # CloudFormation into infra/cdk.out (bundles the Lambdas with esbuild)
```

## Try it locally, without AWS

```sh
npm run local -w infra                 # API, share links and a stand-in sign-in page on :8787
WONDERLUST_LOCAL_API=1 npm run dev     # the app, with /api, /s and /config.json proxied there
```

Data lives in memory until the local server stops. The stand-in sign-in page signs in any email,
so it is for local testing only. Two browser profiles make two devices.

## API

All routes need a Cognito access token (`Authorization: Bearer …`). The user is always the
token's `sub`, never anything in the request.

| Route                          | Request                                 | Reply                                                             |
| ------------------------------ | --------------------------------------- | ----------------------------------------------------------------- |
| `GET /api/trips?since={seq}`   |                                         | `{ trips: [{ id, rev, seq, deleted, updatedAt, trip }], cursor }` |
| `PUT /api/trips/{id}`          | `{ baseRev, trip }` (`baseRev` 0 = new) | `{ rev, seq }`, or `409 { trip }` with the server copy            |
| `DELETE /api/trips/{id}`       |                                         | `{ rev, seq }`; leaves a tombstone other devices see              |
| `POST /api/trips/{id}/share`   | `{ includeNotes?, includeVisits? }`     | `201 { shareId, path }`; snapshot at `/s/{shareId}`               |
| `GET /api/shares`              |                                         | `{ shares: [{ shareId, tripId, createdAt }] }`                    |
| `DELETE /api/shares/{shareId}` |                                         | `204`; deletes the snapshot and invalidates the CDN copy          |
| `DELETE /api/me`               |                                         | `204`; deletes trips, shares and the sign-in account              |

Errors: `400 badRequest`, `403 tripQuota | storageQuota`, `404`, `413 tripTooLarge`,
`429 shareQuota`, `503 busy` (lost a write race four times; retry).

## Spending caps (ADR-015)

| Cap                | Where                                                                       | Default                                          |
| ------------------ | --------------------------------------------------------------------------- | ------------------------------------------------ |
| Sign-up cap        | Cognito pre-sign-up trigger (`src/caps.ts`)                                 | 5,000 users                                      |
| Throttling         | API stage                                                                   | 50 req/s, burst 100                              |
| Per-user quotas    | `src/api/service.ts`                                                        | 200 trips, 20 MB, 350 KB a trip, 50 shares a day |
| Budget kill switch | AWS Budget → SNS → Lambda sets the API throttle to 0                        | $20 a month                                      |
| CDN                | CloudFront flat-rate plan (pick Free in the console after the first deploy) | —                                                |

The budget covers the whole AWS account, so keep this account for Wonderlust only. Budgets update a
few times a day, so the kill switch is a backstop, not a real-time meter.

Test the kill switch on a dev stack, then put the throttle back:

```sh
fn=$(aws cloudformation describe-stacks --stack-name Wonderlust-dev \
  --query "Stacks[0].Outputs[?OutputKey=='KillSwitchFunction'].OutputValue" --output text)
aws lambda invoke --function-name "$fn" --payload '{"action":"kill"}' \
  --cli-binary-format raw-in-base64-out /dev/stdout     # API now answers 429
aws lambda invoke --function-name "$fn" --payload '{"action":"restore"}' \
  --cli-binary-format raw-in-base64-out /dev/stdout
```

A later `cdk deploy` also restores the configured throttle.

## First deploy (one time, with admin credentials)

1. Pick a region (e.g. `eu-central-1`) and sign in with the AWS CLI as an admin of an account
   used only for Wonderlust.
2. `npx cdk bootstrap` (from `infra/`).
3. Deploy the GitHub role: `npx cdk deploy WonderlustGitHubDeploy`. If the account already has a
   GitHub OIDC provider, add `-c githubOidcProviderArn=arn:aws:iam::…:oidc-provider/token.actions.githubusercontent.com`.
4. In the GitHub repository's Settings → Secrets and variables → Actions → Variables, set
   `AWS_DEPLOY_ROLE_ARN` (the stack's `DeployRoleArn` output), `AWS_REGION`, `ALERT_EMAIL`, and
   `AUTH_DOMAIN_PREFIX_DEV` and `AUTH_DOMAIN_PREFIX_PROD` (a different, globally unique prefix for
   each stage, such as `wonderlust-dev-<something>`).
5. Run the **Deploy** workflow from `main` with stage `dev`. The `AppUrl` output is the app.
6. Confirm the budget alert email AWS sends to `ALERT_EMAIL`.

Optional, before or after:

- **Google sign-in:** create an OAuth client in Google Cloud with redirect URI
  `{AuthUrl}/oauth2/idpresponse`, store its secret as a plain-text secret named
  `wonderlust/google` in Secrets Manager, and set the `GOOGLE_CLIENT_ID` variable.
- **Sign in with Apple:** needs a paid Apple developer account; store the key as
  `wonderlust/apple` and deploy with `-c appleServicesId=… -c appleTeamId=… -c appleKeyId=…`.
- **Email:** Cognito's built-in email sends at most 50 messages a day. Move to SES before the soft
  launch (M9).

Settings are CDK context (`-c key=value`), read in `lib/settings.ts`: `stage`, `alertEmail`,
`monthlyBudgetUsd`, `maxUsers`, `rateLimit`, `burstLimit`, `lambdaConcurrency`,
`authDomainPrefix`, `googleClientId`, `customDomain` + `certificateArn`, `extraOrigins` (dev defaults to `http://localhost:5173`).

A domain served through Cloudflare (no ACM certificate) goes in `extraOrigins`, so sign-in accepts it:
set the repo variable `EXTRA_ORIGINS_PROD` to `https://wonderlustapp.com`.

Dev stacks delete their data on `cdk destroy`; prod stacks keep the table, user pool and buckets
and turn on deletion protection and point-in-time recovery.
