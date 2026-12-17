# ADR-015: Accounts, trip sync and share links on a small AWS serverless backend

| Field        | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status       | Accepted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Context      | v2 keeps every trip on the device (ADR-012), so there are no accounts, no sync between phone and laptop and no share links. Users need all three: a trip planned on a laptop must be on the phone in Prague, and a trip should be shareable by link (US-019, US-020). PRD §5 requires an ADR and a hard spending cap for any per-user compute.                                                                                                                                                 |
| Decision     | Add a small optional backend for exactly three jobs: sign-in, trip storage and sync, and read-only share links. Planning, scoring, explanations and map rendering stay on the device, and the app stays fully usable signed out and offline. Build it on AWS serverless: Cognito (Essentials) for sign-in, API Gateway HTTP API + Lambda (TypeScript) for the API, DynamoDB for trips and shares, S3 + CloudFront for the app, packs and share snapshots, all defined in AWS CDK (TypeScript). |
| Rationale    | Pay-per-request services cost ~$0 at small scale and scale without servers to run. One language across engine, web and infrastructure. Enforceable caps (below) keep PRD §5's zero-surprise-bill rule. AWS experience is a stated goal for this project.                                                                                                                                                                                                                                       |
| Consequences | The project gains infrastructure to run, secure and pay for, and a privacy policy. Signed-in users' trips (including visited places, a location history) live on our servers. ADR-004 (email/password with JWT) and ADR-005 (PostgreSQL) are superseded by this ADR. ADR-001 (FastAPI) stays revised: the API is TypeScript Lambdas, not FastAPI.                                                                                                                                              |

## Scope

In scope:

- **Accounts.** Sign in with Google or Apple, or email and password. Signing in is optional; nothing
  that works today requires it.
- **Sync.** A signed-in user's trips appear on every device they sign in on, and edits made offline
  sync when the device is back online.
- **Share links.** "Share" publishes a read-only snapshot of a trip at an unguessable URL. Anyone
  with the link can view it and fork it into their own trips (US-019, US-020). The owner can
  revoke a link.

Out of scope: collaborative editing of one trip by several people, social features (PRD non-goals),
server-side planning, and hosted AI. Any of these needs its own ADR.

## Options considered

Rough monthly cost assumes each active user makes ~300 API calls a month (sync on open, on edit
and on reconnect) and stores ~10 trips of ~50 KB. Prices checked December 2026; "small" is 100
active users, "moderate" is 10,000.

|                  | A. AWS serverless (chosen)                                                            | B. Supabase (managed BaaS)                                                       | C. Cloudflare Workers + D1                                              |
| ---------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Pieces           | Cognito, API Gateway HTTP API, Lambda, DynamoDB, S3 + CloudFront, CDK                 | Supabase Auth, Postgres with row-level security, Storage; app on any static host | Workers, D1 (SQLite), R2, Pages; auth from a library (e.g. Better Auth) |
| Cost, small      | ~$0 to $1 (free tiers; Route 53 zone)                                                 | $0, but free projects pause after a week idle, so a real app needs Pro at $25    | $0 to $5                                                                |
| Cost, moderate   | ~$5 to $25 (API Gateway ~$3, Lambda + DynamoDB ~$2, CloudFront flat-rate Free or Pro) | $25 (Pro includes 100k MAU)                                                      | ~$5 (Workers paid plan)                                                 |
| Cost cliff       | Cognito above 10k MAU: Essentials $0.015 per extra MAU (50k MAU ≈ $600)               | MAU past 100k at $0.00325; compute add-ons                                       | Few; auth is our own code                                               |
| Hard cap         | Built from parts: sign-up cap, throttling, per-user quotas, budget action (below)     | Spend cap on Pro (stops overages)                                                | Workers limits; no bill shock                                           |
| Offline and sync | Our own sync protocol (below)                                                         | Our own protocol, or Postgres changes via Realtime                               | Our own protocol                                                        |
| Privacy          | Data in one AWS region we pick; encrypted at rest; we write the access checks         | Row-level security policies in SQL; Supabase as processor                        | Data at Cloudflare; we write the auth and access checks                 |
| Effort           | Most setup (IAM, CDK, Cognito config)                                                 | Least: auth, DB and policies out of the box                                      | Medium: auth is hand-rolled from a library                              |
| Lock-in          | Medium (Cognito, DynamoDB)                                                            | Low (it's Postgres)                                                              | Medium (D1, Workers runtime)                                            |
| Learning value   | Highest: IAM, CDK, Cognito, DynamoDB design, CloudFront                               | Postgres and RLS                                                                 | Edge runtimes                                                           |

**Why A.** It meets the cost rule at the scale we expect (friends and a soft launch), the Cognito
cost cliff is controlled by the sign-up cap, and it builds the AWS skills that are an explicit goal.
B is the fastest to ship and has a real spend cap, and is the fallback if AWS setup stalls the
milestone. C is the cheapest at scale but means writing our own auth, which is the riskiest part to
get wrong.

**Amended December 2026: Cognito Essentials instead of Lite.** Lite can only restyle its classic
sign-in page with a fixed set of CSS classes, so it could not match the app. Essentials adds managed
login branding. Both plans are free to 10,000 monthly active users, counted across the whole AWS
account, and the 5,000 sign-up cap on each of the dev and prod stacks keeps us at or under that.
Past it, Essentials costs more than Lite ($0.015 against ~$0.0055 per user), so revisit this before
raising the cap.

## Design

### Architecture

```
Browser (PWA) ── IndexedDB stays the source of truth on each device
   │  outbox of changed trips, pushed when online
   ▼
CloudFront ─┬─ /            → S3: app (static)
            ├─ /packs/*     → S3: city packs (static, long cache)
            ├─ /s/{shareId} → S3: share snapshot JSON (public, read-only)
            └─ /api/*       → API Gateway HTTP API (Cognito JWT authorizer) → Lambda → DynamoDB
Cognito user pool (Essentials): Google, Apple, email + password; hosted sign-in, PKCE
```

### API

All endpoints except share reads need a Cognito access token. The user id always comes from the
token, never from the request body.

| Method and path                | Does                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `GET /api/trips?since={rev}`   | Trips changed since a revision, including deletions                             |
| `PUT /api/trips/{id}`          | Save a trip with `baseRev`; returns the new `rev` or `409` with the server copy |
| `DELETE /api/trips/{id}`       | Tombstone a trip                                                                |
| `POST /api/trips/{id}/share`   | Publish a snapshot; returns the share URL                                       |
| `DELETE /api/shares/{shareId}` | Revoke a share link                                                             |
| `DELETE /api/me`               | Delete the account and all its data                                             |

### Data (DynamoDB, one table)

| Item  | Key                             | Holds                                                   |
| ----- | ------------------------------- | ------------------------------------------------------- |
| Trip  | `PK=USER#{sub}`, `SK=TRIP#{id}` | Trip JSON (gzip), `rev`, `updatedAt`, `deleted`         |
| Share | `PK=SHARE#{shareId}`            | Owner, trip id, created time; snapshot body lives in S3 |
| Usage | `PK=USER#{sub}`, `SK=USAGE`     | Trip count and bytes, for quotas                        |

A trip document is the existing `Trip` type, which is well under DynamoDB's 400 KB item limit.

### Sync and conflicts

- **Device first.** The app reads and writes IndexedDB as today. A signed-in device keeps an
  outbox of trip ids changed since the last push, and syncs on open, after edits (debounced) and on
  reconnect. Planning never waits on the network.
- **Whole-trip revisions.** Each trip has a server revision number. A push sends the revision it
  was edited from (`baseRev`). If the server is still at `baseRev`, it accepts and bumps the
  revision.
- **Conflicts.** If the trip changed on another device in the meantime, the server returns `409`
  with its copy. The client merges what merges safely: `visited` and `notes` are unioned by OSM id
  (newest wins per key), deletions are kept. For the rest of the trip (preferences, pins, plan),
  the most recently edited copy wins and the other is saved as "Trip (copy from Laptop)", so no
  edit is silently lost. One person rarely edits the same trip on two offline devices, so a full
  CRDT is not worth its complexity.
- **First sign-in.** Trips already on the device are uploaded; trips from the account are
  downloaded. Nothing is deleted.
- **Signed out.** Everything works as today; nothing leaves the device.

### Share links

- `shareId` is 128 random bits (base64url), so links can't be guessed or listed.
- The snapshot strips private fields by default: notes and visited dates and times are left out
  unless the user chooses to include them.
- Snapshots are immutable; re-sharing makes a new link. Revoking deletes the S3 object and
  invalidates its CloudFront path.
- Opening a link shows the trip read-only, with "Make it mine" to fork it into local trips
  (`forkedFrom = shareId`). Viewing needs no account.

### Hard spending cap (PRD §5)

AWS has no built-in hard cap, so it is built from parts:

1. **Sign-up cap.** A Cognito pre-sign-up trigger rejects new accounts past a configured limit
   (start at 5,000), which bounds Cognito cost below its free tier.
2. **Throttling.** API Gateway stage limits (e.g. 50 requests/s, burst 100) and Lambda reserved
   concurrency bound request cost.
3. **Per-user quotas.** At most 200 trips and 20 MB per user; at most 50 share links per user per
   day.
4. **CloudFront flat-rate plan** (Free, then Pro) for the static side: no overage charges, with
   WAF and DDoS protection included.
5. **Budget kill switch.** An AWS Budget at $20/month alerts at 50% and 80%, and at 100% runs an
   action that sets the API stage's throttle to zero. The app keeps working offline and signed out;
   sync pauses until the limit is raised.

### Security and privacy

- Least-privilege IAM per Lambda, generated by CDK grants; no long-lived keys in CI (GitHub OIDC
  role for deploys).
- Tokens kept in memory and refreshed with a refresh token; PKCE for the hosted sign-in.
- Encryption at rest (DynamoDB and S3 defaults) and TLS everywhere.
- We collect only the Cognito profile (email, provider id) and the trips users choose to sync.
  Visited places are location history, so: no analytics on trip contents, account deletion removes
  all items and share snapshots, and logs never contain trip bodies.
- End-to-end encryption of trips (key stays on the user's devices, share key in the URL fragment)
  would mean we could not read trips at all. It is not in this milestone because it complicates
  sign-in on a new device; worth revisiting before a wider launch.

## Milestone

Proposed as **M7.5 Accounts, sync and sharing**, after M7 (offline PWA, which this builds on) and
before M9 (soft launch, where friends need share links):

1. CDK app in `infra/` with S3 + CloudFront hosting for the app and packs, and a deploy workflow.
2. Cognito, sign-in UI, and the trips API with quotas and caps.
3. Outbox sync and conflict handling in `web/`, with unit tests for the merge rules.
4. Share links and fork.
5. Budget kill switch, account deletion, and a short privacy page.

Done when a trip edited offline on one device appears on another after reconnecting, a shared link
opens read-only and forks, and the budget action is tested in a dev stack.
