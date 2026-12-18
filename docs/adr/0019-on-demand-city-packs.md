# ADR-019: Build city packs on demand, once, for everyone

| Field        | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status       | Accepted (M7.7; Alex picked CodeBuild for full builds, quick packs to cut the wait, and no pre-built cities, 2026-12-17)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Context      | Wonderlust has five hand-started city packs. Each is built by the "Build city pack" GitHub Action, reviewed as a PR and committed to git with its map tiles (about 20 MB a city; the repo is already ~77 MB). A traveler should be able to pick any city and get a pack for it, without a long wait. Three things in today's pipeline only work for curated cities: the walking network comes from BBBike, which covers about 200 cities; each city needs a hand-entered boundary and box (`cities.py`) and a hand-picked station list (`stations.py`); and a person reads each build log before it ships. A full build takes about 10 to 12 minutes, mostly downloading a regional extract, routing footpaths and drawing map tiles. GitHub's terms forbid using Actions "as part of a serverless application", and the repo is private, so its free minutes are shared with CI: user-started builds can't run there. A build is real compute, so it needs an ADR and a hard cap (PRD §5). |
| Decision     | Two stages, so a new city is plannable in about a minute. (1) **Quick pack, about 1 minute:** the first time anyone picks a city, a Lambda fetches the city's places from Overpass, ranks must-sees and stations from Wikidata, and publishes a pack with straight-line walking estimates and the online map. The traveler plans right away. (2) **Full pack, in the background, about 8 minutes later:** **AWS CodeBuild** builds the same places with real footpath routes, the offline map, descriptions and photos, and replaces the quick pack. Each city is built once and served to everyone from **S3 behind the existing CloudFront**, listed in `cities.json`. Both stages pass an **automatic quality gate**. Hard caps bound builds per user, per day and per month, and the ADR-015 budget kill switch stops new builds too.                                                                                                                                                   |
| Rationale    | The slow parts of a build (extract, routing, tiles, photos) are not needed to see a first plan: the engine already estimates walks as straight line × detour when a leg has no route (`engine/src/pack/walking.ts`), and the online OpenFreeMap map (ADR-014) still works. A quick pack and its full pack share one place list, so plans and saved trips stay valid when the full pack lands. Each city is built once and then served as static files, so cost grows with cities, not users: zero marginal cost per traveler still holds (ADR-012). CodeBuild needs no servers or VPC, bills by the minute and has a built-in concurrency limit.                                                                                                                                                                                                                                                                                                                                            |
| Consequences | On-demand cities need the backend: with no backend (local dev, a static deploy, or a tripped kill switch) the app offers only cities already built, and planning still works offline once a full pack is saved. A quick pack's walking times are estimates and it has no offline map, so "save offline" waits for the full pack and the app says so. Quick packs depend on public Overpass, which is sometimes busy: when it fails, the city goes straight to the full build (about 10 minutes). Packs built for strangers skip a human review, so the quality gate is what stands between a bad build and a traveler. On-demand cities have no evals cases and no hand-written icon checks; the gate runs the eval sanity checks instead. The five curated cities move to S3 too, so packs stop growing the repo.                                                                                                                                                                          |

## Amendment, 2026-12-17: the quick pack ships first, routes and offline maps later

A real test of the full build for Salzburg stalled for over 25 minutes on the Geofabrik regional
download from a GitHub runner, so the "about 8 minutes" estimate below does not hold yet. Quick
builds for Munich and Lisbon took about 3 minutes each with Overpass busy. Alex chose to ship
on-demand cities as **quick packs**: estimated walking times, the online map (ADR-014), and
descriptions and photos added in the background. Routed walking times and the offline map for
on-demand cities wait until a fast extract source is proven (first candidate: the same download
from inside AWS, measured in the infra PR). Curated cities keep their full packs. Where this ADR
says "full pack" for an on-demand city, read it as that later upgrade.

## Amendment, 2026-12-18: the full pack is built after the quick one

The test of a faster extract source worked. From inside AWS the Geofabrik download is not the
bottleneck: on the dev stack, Lisbon's full build on CodeBuild (x86 `LARGE`, 8 vCPUs) took 6 min
45 s end to end. The 431 MB Portugal extract downloaded in 156 s, clipping took 5 s, and footpath
routing plus the offline map took about 3 min 40 s. Every on-demand city is therefore upgraded in
the background right after its quick pack is published: the quick Lambda saves its raw Overpass
answers under `raw/<id>/` (not served by CloudFront) and starts the build, which reads them back
so both packs list the same places. The build is `full-build` in `packs/` (image: `Dockerfile.full`),
the project is capped at 2 concurrent builds and 30 minutes, and a download that stays under
1 MB/s for a minute is abandoned. The result is a `city.json` with `stage: full` and a `tiles`
path; if the build fails the quick pack stays. Not yet done: the 7-day region cache in S3,
photos, and showing the upgrade state in the app beyond the offline-save check.

## Expected waits

| City                                               | Wait to plan                                   | Full detail (street walking times, offline map, photos) |
| -------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------- |
| A city someone already asked for, or a curated one | None                                           | Already there                                           |
| Any other city                                     | About 1 minute (up to 3 when Overpass is busy) | About 8 more minutes, in the background                 |
| Overpass down                                      | About 10 minutes                               | Same build                                              |

## Options considered

Where the full build runs (Alex picked CodeBuild):

|                        | **AWS CodeBuild** (chosen)                         | GitHub Actions, dispatched by the API                         | AWS Fargate task                             |
| ---------------------- | -------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------- |
| How a build starts     | API Lambda calls `StartBuild`                      | API Lambda calls `workflow_dispatch` with a GitHub App token  | API Lambda calls ECS `RunTask`               |
| Cost per city (~8 min) | ~$0.12 on `arm1.large` (8 vCPU, 16 GB, $0.015/min) | $0 up to the free minutes, then $0.008/min, shared with CI    | ~$0.04 (4 vCPU, 16 GB); less on Spot         |
| Allowed                | Yes                                                | No: GitHub's terms forbid Actions as part of a serverless app | Yes                                          |
| Plumbing               | Project + image + buildspec                        | Workflow already exists                                       | Cluster, task definition, VPC subnets, image |

How to make the first plan fast (Alex chose no pre-building, 2026-12-17):

| Approach                                                                  | Wait it removes           | Why                                                                                   |
| ------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------- |
| Pre-build the most visited cities                                         | All of it, for most trips | Not chosen: a one-time cost of about $0.12 a city, for packs that may never be opened |
| Quick pack from Overpass on Lambda                                        | From ~10 to ~1 minute     | Skips the extract, routing, tiles and photos, which a first plan doesn't need         |
| A faster full build only (parallel steps, cached tools, smaller extracts) | From ~12 to ~8 minutes    | Still too long to sit and wait, so it's done but isn't enough alone                   |

## How it works

```text
 app ── search city (Photon, ADR-018) ── in cities.json? ── yes ─► instant
                                              │ no
                                              ▼
                     POST /api/cities {osmRelationId}  (signed in, caps checked)
                                              │
       ┌──────────────────────────────────────┴───────────────────────────┐
       ▼ Lambda, ~1 min                                                    ▼ CodeBuild, ~8 min
  Overpass places + neighborhoods                          Geofabrik region ─► osmium clip
  Wikidata must-sees + stations                            same places (saved by the Lambda)
  straight-line walking, no tiles                          footpath routes ║ Planetiler tiles
  quality gate ─► S3, cities.json: quick                   descriptions, photos ║ quality gate
                                                           ─► S3, cities.json: full
 app polls GET /api/cities/{id} ── quick ─► plan now ── full ─► swap in, offline available
```

### Picking a city

- The city search uses Photon (ADR-018), filtered to `place=city|town`, and reads each result's
  OSM relation id. Cities in `cities.json` show as ready; others show "About a minute to set
  up".
- A city's id is its OSM boundary relation (`r62428`), so two travelers asking for Munich, or for
  "München", get the same build. The five curated cities keep their slugs and gain an
  `osmRelationIds` entry so a search finds them.

### Quick pack (Lambda)

1. **Boundary and box.** Overpass returns the relation's bounds and `admin_centre`. If its area is
   over ~350 km² (big metro boundaries like Tokyo or Los Angeles), the pack covers a ~9 km radius
   around the centre instead, which is how we already scoped New York to the boroughs a visit
   uses.
2. **Places and neighborhoods** with the existing Overpass query. The raw response is saved to S3
   so the full build uses exactly the same places.
3. **Must-sees** with the PR 33 ranking. **Stations:** rail and coach stations with a Wikidata
   item, ranked by the same fame score, top three; curated lists stay as overrides.
4. **Kinds** from tags (PR 26). Descriptions and photos wait for the full pack.
5. **Quality gate** (below), then publish. Wikidata and Overpass calls run in parallel threads.

### Full pack (CodeBuild)

1. **Extract.** Pick the smallest region in Geofabrik's `index-v1.json` whose polygon contains the
   box, download it, and clip it with osmium. Regions are cached in S3 for 7 days.
2. **Footpath routes and tiles in parallel** on 8 vCPUs, with Planetiler's water and land
   polygons baked into the image instead of downloaded per build.
3. **Descriptions and photos** as today (PR 26, PR 31), in parallel with step 2.
4. **Quality gate**, then publish under a new build id and point `cities.json` at it.

The container image (Python with uv, osmium, Java 25, Planetiler and its data, Node for the
sanity checks) is built and pushed to ECR by the Deploy workflow.

### Quality gate

A build fails, with a reason the app can show, unless: opening hours parse at 90% or more
(already a build rule); at least 150 places, 15 places to eat and 5 must-sees; the pack is under
3 MB gzipped and tiles under 30 MB; and the eval sanity checks (`evals/src/sanity.ts`) pass on
two standard trips (3 days normal pace, 2 days relaxed). The full pack also needs walking routes
for at least 90% of places.

### Storage and serving

- New `PacksBucket`, served by the existing CloudFront distribution at `/packs/*`, same origin
  as the app, so the service worker caches packs offline as it does now.
- Build files are immutable: `packs/r<id>/<buildId>.json` and `.pmtiles`, cached for a year.
  `cities.json` (id, name, country, box, stage `quick` or `full`, current build, built date, OSM
  attribution) is revalidated on every load.
- A quick pack and its full pack have the same places in the same order, so a trip's pins and
  plan carry over. The trip's next plan or re-plan uses the routed walking times; the app doesn't
  re-plan days the traveler has already seen on its own.
- Old builds stay for a year. The five curated packs move from `web/public/packs` to this bucket,
  published by the existing GitHub Action, which then stops committing packs to git. Git history
  keeps the old files; no history rewrite.

### Status in the app

- `POST /api/cities` returns the city's state at once: `ready` (quick or full), `building` (with a
  stage name), or `failed` with a reason. A failed city can be asked for again after 7 days.
- While the quick pack builds, the New trip flow keeps going (dates, lodging, preferences) with
  "Setting up Lisbon, about a minute", and plans as soon as it lands. The app polls
  `GET /api/cities/{id}` every 10 seconds while that screen is open, then every few minutes until
  the full pack is in.
- Until the full pack lands, the trip shows "Walking times are estimates; offline map in a few
  minutes" and "Save offline" says it's waiting.
- Signed out, a new city shows "Sign in to add this city". With the backend off, only built cities
  appear.
- `PackSource` changes from a fixed union to a city id string, and `web/src/solver/files.ts`
  reads URLs from `cities.json` instead of a hard-coded table. With no tiles yet, the map uses
  OpenFreeMap online (ADR-014).

### Hard caps (PRD §5)

| Cap                         | Value                                                                    | Why                                      |
| --------------------------- | ------------------------------------------------------------------------ | ---------------------------------------- |
| New cities per user         | 3 a day, 10 total pending or failed                                      | One trip's cities, not a crawl           |
| New cities across all users | 20 a day, 80 a month                                                     | 80 × ~$0.12 ≈ $10, inside the $20 budget |
| Concurrent full builds      | 2 (`concurrentBuildLimit`); quick builds 4 (Lambda reserved concurrency) | Bounds the burst and Overpass load       |
| Timeouts                    | Lambda 5 min, CodeBuild 30 min                                           | A stuck build can't run for hours        |
| Budget kill switch          | Also refuses `POST /api/cities`                                          | Same switch as ADR-015                   |

A quick build costs a fraction of a cent (1 GB Lambda for about a minute). Built cities cost only
S3 storage (~20 MB a city, about $0.50 a month per 1,000 cities) and CloudFront traffic, which
the flat-rate plan in ADR-015 covers. Packs are not rebuilt on a schedule; the maintainer can
rebuild one by hand.

### Data use

Overpass, Geofabrik and Wikimedia are free public services. One new city makes one Overpass
places query and one stations query, one Geofabrik download (fewer with the region cache) and a
few hundred Wikimedia API calls, well inside their fair use at 80 cities a month, with an
identifying User-Agent. Packs are ODbL derived databases: `cities.json` and the app's map credit
carry the OpenStreetMap attribution.

## Milestone

**M7.7 On-demand cities**, in four PRs:

1. **Builder:** build from a relation id, size rule, automatic stations, quick-pack mode, Geofabrik
   region picker, quality gate (Python tests; rebuild the five curated packs through it and
   compare evals).
2. **Infra:** packs bucket and CloudFront path, quick-build Lambda, ECR image, CodeBuild project,
   `/api/cities`, DynamoDB city items, finish handler, caps and kill switch (CDK tests, dev stack
   test).
3. **Web:** city search, `cities.json`, city id strings, setting-up and upgrade states, offline
   caching of S3 packs (Playwright run against the dev stack).
4. **Move the curated packs to S3** and stop committing packs.

Done when: on the dev stack, asking for a city never built before (for example Lisbon) gives a
plannable trip within 3 minutes and an offline-capable one within 15; a second user gets it
instantly; and the caps and kill switch refuse builds in a test.

## Not in this ADR

- Pre-building popular cities (easy to add later: the same full build, run in a batch).
- Regions, islands or national parks that aren't a city or town.
- Paying for, or user-funded, builds over the caps.
- Scheduled rebuilds to pick up new OSM edits.
