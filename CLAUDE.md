# CLAUDE.md

Wonderlust is a local-first trip planner for self-directed solo travelers. It builds realistic
day-by-day itineraries from real OpenStreetMap places with a solver that runs in the browser, and
shows exactly why every stop was chosen.

[PRD.md](PRD.md) is the source of truth for product scope, architecture and milestones.

## Core constraints

- **Zero marginal cost.** No server-side per-user compute. The app and city packs are static files.
- **Everything runs client-side.** Scoring, solving, explanations, storage (IndexedDB) and map
  rendering happen on the user's device. Optional AI mode uses the user's own API key.
- **Real OSM places only.** Every stop has an OSM ID from a city pack. Never invent places.
- **Every stop needs a why.** A stop's `why` is rendered from its actual score breakdown.

## Repo layout

- `web/`: Vite + React + Tailwind UI. Rendering, state, IndexedDB, Web Worker glue. No planning
  logic.
- `engine/`: `@wonderlust/engine`, the scoring, solver and explanations. Pure TypeScript with no
  DOM, React or Node APIs (enforced by its tsconfig `lib` and ESLint), so it runs in a Web Worker
  and in unit tests.
- `packs/`: Python city pack builder (OSM → filter → enrich → pack). Output goes to `packs/build/`
  (gitignored).
- `infra/`: AWS CDK app and Lambda API for optional sign-in, trip sync and share links (ADR-015).
  No planning logic; the app works without it.
- `evals/`: plan quality evals (M4). Test trips on real packs; results table in `evals/results/`.
- `docs/adr/`: new ADRs, numbered from ADR-014. ADR-001 to 013 live in PRD §9.

## Commands

Node ≥ 22.12 (CI uses `.nvmrc`), [uv](https://docs.astral.sh/uv/) for Python.

| Task      | web + engine (repo root)              | packs (`cd packs`)                                    |
| --------- | ------------------------------------- | ----------------------------------------------------- |
| Install   | `npm install`                         | `uv sync`                                             |
| Run       | `npm run dev` (http://localhost:5173) | n/a until M1                                          |
| Test      | `npm test`                            | `uv run pytest`                                       |
| Lint      | `npm run lint` (ESLint + Prettier)    | `uv run ruff check . && uv run ruff format --check .` |
| Typecheck | `npm run typecheck`                   | n/a                                                   |
| Build     | `npm run build`                       | n/a                                                   |
| Format    | `npm run format`                      | `uv run ruff format .`                                |
| Evals     | `npm run eval` (writes evals/results) | n/a                                                   |

Single workspace: `npm test -w engine`, `npm run dev -w web`. CI (`.github/workflows/ci.yml`)
runs all of the above on every push and pull request.

## Conventions

- **Strict TypeScript** (`tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`). No `any`, no `@ts-ignore` without a reason.
- **Small pure functions in `engine/`.** Data in, data out; no I/O, globals or randomness without a
  seed passed in.
- **Tests next to code:** `foo.ts` → `foo.test.ts` (Vitest); Python tests in `packs/tests/`.
- **Test first in `engine/`:** write the failing test, then the code.
- **Evals with every scoring, solver or pack change:** run `npm run eval` and commit
  `evals/results/` in the same PR.
- **Types at the edges:** validate pack JSON once at load, then trust the types inside.
- **No speculative code:** build only what the current milestone needs.
- **Readable over clever:** clear names; comments only to explain why.
- **Conventional commits** (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `ci:`), one concern per
  commit.
- **One milestone per branch** (e.g. `m0-foundation`, `m1-prague-pack`), merged to `main` by PR.

## Workflow

- **Plan before code.** Read PRD.md and the folder you're changing, propose a plan, then build.
- **ADRs for architecture.** Propose an ADR in `docs/adr/` for any architecture change.
- **Never add a backend or paid API call without an accepted ADR** (PRD §5: any per-user compute
  needs an ADR and a hard spending cap).
- **When the PRD is unclear,** ask or write down the assumption. Don't invent behavior.

## Working rules for Claude

- **Verify before claiming done:** run lint, typecheck and tests, and paste the result.
- **Stay in scope:** only the current milestone. List anything else you notice as a follow-up.
- **Stop and ask before** adding dependencies, changing CI, editing PRD.md or ADRs, deleting files,
  or touching more than a few files.
- **Never fake it:** no invented OSM places, no mock data passed off as real, no skipped or weakened
  tests to get green.
- **Leave a trail:** end each session with what changed, what's left and any assumptions.
- **Keep this file alive:** propose an update when a convention changes.
