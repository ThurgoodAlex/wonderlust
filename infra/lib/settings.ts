/** What can differ between a dev and a prod deploy. Read from CDK context (`-c key=value`). */
export interface Settings {
  /** `dev` or `prod`; names the stack `Wonderlust-{stage}`. Dev stacks delete their data on destroy. */
  readonly stage: string;
  /** Extra origins allowed to sign in and call the API, e.g. `http://localhost:5173` for dev. */
  readonly extraOrigins: readonly string[];
  /** Who gets the budget emails. Without it the budget still runs the kill switch. */
  readonly alertEmail: string | null;
  /** ADR-015 budget kill switch threshold, USD per month. */
  readonly monthlyBudgetUsd: number;
  /** ADR-015 sign-up cap. */
  readonly maxUsers: number;
  /** API Gateway stage throttle (ADR-015 "Throttling"). */
  readonly rateLimit: number;
  readonly burstLimit: number;
  /**
   * Lambda reserved concurrency. Off by default: new AWS accounts often have a total of 10, and
   * reserving any of it then fails the deploy. The stage throttle bounds cost either way.
   */
  readonly lambdaConcurrency: number | null;
  /** Own domain for the app, e.g. `wonderlustapp.com`. Needs `certificateArn` too. */
  readonly customDomain: string | null;
  /** ACM certificate for `customDomain`. CloudFront only accepts one from us-east-1. */
  readonly certificateArn: string | null;
  /** Cognito hosted sign-in domain prefix; must be unique across AWS in the region. */
  readonly authDomainPrefix: string;
  /** Google sign-in. The client secret lives in Secrets Manager at `wonderlust/google`. */
  readonly googleClientId: string | null;
  /** Sign in with Apple. The private key lives in Secrets Manager at `wonderlust/apple`. */
  readonly apple: {
    readonly servicesId: string;
    readonly teamId: string;
    readonly keyId: string;
  } | null;
}

/** Where prod is served from (Cloudflare in front of CloudFront, see infra/cloudflare/). */
const PROD_ORIGIN = 'https://wonderlustapp.com';

type Context = (key: string) => unknown;

export function readSettings(context: Context): Settings {
  const stage = text(context('stage')) ?? 'dev';
  const appleServicesId = text(context('appleServicesId'));
  const appleTeamId = text(context('appleTeamId'));
  const appleKeyId = text(context('appleKeyId'));
  const customDomain = text(context('customDomain'));
  const certificateArn = text(context('certificateArn'));
  return {
    stage,
    extraOrigins:
      list(context('extraOrigins')) ??
      (stage === 'dev' ? ['http://localhost:5173'] : stage === 'prod' ? [PROD_ORIGIN] : []),
    alertEmail: text(context('alertEmail')),
    monthlyBudgetUsd: number(context('monthlyBudgetUsd')) ?? 20,
    maxUsers: number(context('maxUsers')) ?? 5_000,
    rateLimit: number(context('rateLimit')) ?? 50,
    burstLimit: number(context('burstLimit')) ?? 100,
    lambdaConcurrency: number(context('lambdaConcurrency')),
    customDomain: customDomain && certificateArn ? customDomain : null,
    certificateArn: customDomain && certificateArn ? certificateArn : null,
    authDomainPrefix: text(context('authDomainPrefix')) ?? `wonderlust-${stage}`,
    googleClientId: text(context('googleClientId')),
    apple:
      appleServicesId && appleTeamId && appleKeyId
        ? { servicesId: appleServicesId, teamId: appleTeamId, keyId: appleKeyId }
        : null,
  };
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function number(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function list(value: unknown): string[] | null {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  const single = text(value);
  return single ? single.split(',').map((s) => s.trim()) : null;
}
