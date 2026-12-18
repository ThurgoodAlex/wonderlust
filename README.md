# Wonderlust

A local-first trip planner for self-directed solo travelers. Wonderlust builds realistic day-by-day itineraries from real OpenStreetMap places with an on-device solver, and shows exactly why every stop was chosen.

## What it does

- Builds day-by-day itineraries from real OpenStreetMap places (every stop has an OSM id from a city pack; nothing is invented)
- Plans with a solver that runs in the browser (Web Worker): opening hours, walking times, pacing, budget, lodging, multi-city legs
- Explains every stop: the "why" is rendered from the stop's actual score breakdown
- Works offline during a trip (PWA with an offline map)
- Optional accounts, trip sync and share links on AWS serverless (planning stays on the device)
- Optional AI mode with your own API key

## How it is built

- **Zero marginal cost by design.** The app and city packs are static files; no server-side per-user compute. The optional backend is capped and the app works without it.
- **Pure TypeScript engine** (`engine/`) with no DOM, React or Node APIs, enforced by tsconfig and ESLint, so it runs in a Worker and in unit tests.
- **City packs** are built from OSM extracts by a Python pipeline (`packs/`), validated once at load.
- **Plan-quality evals** (`evals/`) run test trips on real packs and commit results with every scoring or solver change.

See [PRD.md](PRD.md) for product scope and architecture, [docs/adr/](docs/adr/) for architecture decisions, and [CLAUDE.md](CLAUDE.md) for conventions. The project is developed with Claude Code.

## Repo layout

```
web/      Vite + React + TypeScript + Tailwind UI
engine/   Scoring, solver and explanations: pure TypeScript
packs/    Python city pack builder (uv, ruff, pytest)
infra/    AWS CDK app and Lambda API (optional sign-in, sync, share links)
evals/    Plan-quality eval suite
docs/adr/ Architecture decision records
```

## Setup

Requirements: Node 22.12+ (24 recommended, see `.nvmrc`) and [uv](https://docs.astral.sh/uv/getting-started/installation/) (it installs Python 3.13 for you).

```sh
# web + engine
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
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

## Data and attribution

Place data is © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the ODbL. Descriptions and photos come from Wikipedia and Wikimedia Commons under their own licenses, credited per photo in the app.

## License

[MIT](LICENSE) for the code. Map data is ODbL (see above); Wikipedia text and Commons photos keep their own licenses.
