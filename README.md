# Wonderlust

**A trip planner that shows its work.** Wonderlust builds realistic day-by-day itineraries for
self-directed solo travelers from real OpenStreetMap places, using a route solver that runs in your
browser, and tells you exactly why each stop made the cut.

**[Try it: wonderlustapp.com](https://wonderlustapp.com)** · no sign-up needed · works offline on a trip

<p align="center">
  <img src="docs/img/demo.gif" alt="Demo: pick Prague, love a few sample days, choose must-sees, get a day plan" width="600">
  <br>
  <img src="docs/img/desktop-day.jpg" alt="A day in Prague: timeline of stops on the left, footpath route on the map, and a stop card explaining why it was chosen" width="720">
  <br>
  <img src="docs/img/phone-today.jpg" alt="Today view on a phone: route map, next stop and a Play the day button" width="260">
</p>

## Why it is different

- **Every stop has a reason.** The "Why it's here" line is rendered from the stop's real score
  breakdown (you like history, well known, heritage-listed), not written by an LLM after the fact.
- **Real places only.** Every stop carries an OpenStreetMap id from a city pack. Nothing is
  invented, and unknown opening hours are flagged "check before going" instead of guessed.
- **Plans you can walk.** Opening hours, real footpath walking times, pace, budget, meals, your
  hotel as the start and end of each day, and multi-city trips with train days between cities.
- **Taste by example.** Start a trip by loving or passing sample days instead of filling in a form.
- **Local-first.** Planning, scoring, explanations and storage (IndexedDB) all happen on your device.
  The app works signed out and offline, with an offline map.
- **Cities on demand.** Prague, Vienna, Salzburg, Munich and New York are pre-built. Search for any
  other city and a pack is built for it in the cloud (about $0.05 to $0.20 each, capped).

## Numbers

|                    |                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Plan-quality evals | 54 test trips across 5 real city packs, with hard checks that gate CI                      |
| Solver             | Orienteering with time windows, in a Web Worker; typical day solves in well under a second |
| Tests              | 470+ unit and integration tests across engine, web, infra and packs                        |
| Run cost           | $0 per user for planning; backend has a sign-up cap and a $20 monthly budget kill switch   |
| City pack build    | About 4 to 19 minutes and $0.05 to $0.20 per city, depending on size                       |

Eval results are regenerated with `npm run eval` and committed in [evals/results/](evals/results/).
Solve times there come from whichever machine ran the evals, so treat them as relative.

## How it works

```
                       build time                                      run time (your device)
┌──────────────┐   ┌─────────────────────┐   ┌────────────────┐   ┌───────────────────────────┐
│ OpenStreetMap│──▶│  packs/  (Python)   │──▶│  static files  │──▶│ web/  React + MapLibre    │
│ + Wikipedia  │   │ filter, enrich,     │   │ city pack JSON │   │   │                       │
│ + footpaths  │   │ walk graph, tiles   │   │ walk graph     │   │   ▼  Web Worker           │
└──────────────┘   └─────────────────────┘   │ PMTiles map    │   │ engine/ score → solve →   │
                                             └────────────────┘   │         explain           │
                                                                  │   │                       │
                                                                  │   ▼  IndexedDB + PWA cache│
                                                                  └───────────┬───────────────┘
                                                                              │ optional
                                              ┌───────────────────────────────▼───────────────┐
                                              │ infra/  AWS serverless: CloudFront → S3,       │
                                              │ API Gateway → Lambda → DynamoDB, Cognito,      │
                                              │ CodeBuild (on-demand city packs)               │
                                              └────────────────────────────────────────────────┘
```

1. **City packs** (`packs/`). A Python pipeline turns an OSM extract into a compact pack: places
   with categories, hours, fees, Wikipedia descriptions and photos, plus a walking graph of real
   footpath routes to each place's nearest neighbors. Packs are static files validated once at load.
2. **Engine** (`engine/`). Pure TypeScript with no DOM, React or Node APIs (enforced by tsconfig and
   ESLint). It scores places against your tastes, solves each day as an orienteering problem under
   time, hours and walking limits, and renders the explanation for every stop. Because it is pure,
   it runs unchanged in a Web Worker and in unit tests.
3. **Web app** (`web/`). Vite, React and Tailwind. Renders the plan, the map (MapLibre with offline
   PMTiles), the travel board and trip cards, and keeps trips in IndexedDB. No planning logic.
4. **Backend** (`infra/`, optional). Cognito sign-in, trip sync with conflict detection, public
   share links and on-demand city builds, all defined with AWS CDK. See
   [infra/README.md](infra/README.md) and [ADR-015](docs/adr/0015-accounts-sync-sharing.md).
5. **Evals** (`evals/`). Test trips on real packs, scored for variety, pacing, walking load and
   hard constraints. Every scoring, solver or pack change commits fresh results.

## Engineering decisions

Architecture changes are recorded as ADRs in [docs/adr/](docs/adr/) (ADR-001 to 013 are in
[PRD.md](PRD.md) §9). A few worth reading:

- [ADR-015](docs/adr/0015-accounts-sync-sharing.md): why a backend was added to a no-backend app,
  and the hard spending caps that keep it near free.
- [ADR-016](docs/adr/0016-offline-map-tiles.md): offline map tiles with PMTiles.
- [ADR-017](docs/adr/0017-multi-city-trips.md): multi-city trips with legs and transfers.
- [ADR-019](docs/adr/0019-on-demand-city-packs.md): building any city's pack on demand.
- [ADR-021](docs/adr/0021-footpath-routes-on-the-map.md): drawing real footpath routes on the map.

## Repo layout

```
web/      Vite + React + TypeScript + Tailwind UI
engine/   Scoring, solver and explanations: pure TypeScript
packs/    Python city pack builder (uv, ruff, pytest)
infra/    AWS CDK app and Lambda API (optional sign-in, sync, share links, city builds)
evals/    Plan-quality eval suite
docs/adr/ Architecture decision records
```

## Run it locally

Requirements: Node 22.12+ (24 recommended, see `.nvmrc`) and
[uv](https://docs.astral.sh/uv/getting-started/installation/) (it installs Python 3.13 for you).

```sh
# web + engine
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run eval       # plan-quality evals, writes evals/results/
npm run lint       # ESLint + Prettier
npm run typecheck
npm run build

# packs
cd packs
uv sync
uv run pytest
uv run ruff check . && uv run ruff format --check .
```

To try sign-in, sync and share links without AWS, see
[infra/README.md](infra/README.md#try-it-locally-without-aws). CI runs lint, typecheck, tests and
build for all parts on every push and pull request.

## Data and attribution

Place data is © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available
under the ODbL. Descriptions and photos come from Wikipedia and Wikimedia Commons under their own
licenses, credited per photo in the app.

See [PRD.md](PRD.md) for product scope, [CLAUDE.md](CLAUDE.md) for conventions. The project is
developed with Claude Code.

## License

[MIT](LICENSE) for the code. Map data is ODbL (see above); Wikipedia text and Commons photos keep
their own licenses.
