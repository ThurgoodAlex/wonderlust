# Wonderlust

A local-first trip planner for self-directed solo travelers. Wonderlust builds realistic day-by-day itineraries from real OpenStreetMap places with an on-device solver, and shows exactly why every stop was chosen.

- Planning runs in the browser: no server, no per-user compute
- Works offline during a trip
- Every stop's `why` comes from its score breakdown
- Optional AI mode with your own API key

See [PRD.md](PRD.md) for the full product plan and architecture decisions, and [CLAUDE.md](CLAUDE.md) for conventions.

**Status:** M1 (Prague city pack). The pack builder is in `packs/`.

## Repo layout

```
web/      Vite + React + TypeScript + Tailwind UI
engine/   Scoring and solver: pure TypeScript, runs in a Web Worker
packs/    Python city pack builder (uv, ruff, pytest)
evals/    Plan-quality eval suite (from M4)
docs/adr/ Architecture decision records (ADR-014 onwards)
```

## Setup

Requirements: Node 22.12+ (24 recommended, see `.nvmrc`) and [uv](https://docs.astral.sh/uv/getting-started/installation/) (it installs Python 3.13 for you).

```sh
# web + engine
npm install
npm run dev        # http://localhost:5173
npm test           # engine unit tests (Vitest)
npm run lint       # ESLint + Prettier
npm run typecheck
npm run build

# packs
cd packs
uv sync
uv run pytest
uv run ruff check . && uv run ruff format --check .
```

CI runs lint, typecheck, tests and build for all parts on every push and pull request.
