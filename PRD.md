# Wonderlust
### Product Planning Document
**v2.1: Local-first trip planner for solo travelers**

| Field | Value |
|---|---|
| Author | Alex |
| Status | Draft (Planning Phase) |
| Last Updated | December 15, 2026 |
| Version | 2.1 |
| Supersedes | v1.0 (May 16, 2026), archived in `wonderlust-v0` |

---

## 0. What Changed from v1

v1 planned a server-side AI pipeline with a Leaflet map. v2.1 restarts the project in a fresh repository with a different core:

- **Algorithmic planning.** An optimization solver builds itineraries from real places on the user's own device. The LLM is no longer required to plan (ADR-011).
- **Zero marginal cost.** Planning, scoring and map rendering run in the browser, and city data is served as static files, so a stranger's trip costs nothing to serve (ADR-012, ADR-013).
- **AI as an optional layer.** An agent mode, using the solver as a tool, is available with the user's own API key or an on-device model (ADR-006).
- **Transparent reasoning.** Every stop's `why` comes from its exact score breakdown.
- **Trip cards** as the core shareable artifact, and a **travel board** with animated trip replay (ADR-007).
- **Stack updates.** MapLibre GL replaces Leaflet (ADR-007); Vite + React replaces Next.js (ADR-008). Accounts and the server become optional: an optional backend adds sign-in, trip sync and share links (ADR-015), while planning stays on the device.

Unchanged from v1: OpenStreetMap as the source of real places, and Python for data processing.

---

## 1. Project Overview

Wonderlust is a trip planner for self-directed solo travelers who want to get off the beaten path. Users describe what they like, and Wonderlust builds a realistic day-by-day itinerary from real OpenStreetMap places, with a clear reason for every stop. It runs in the browser, works offline during a trip, and costs nothing to serve per user.

### Problem Statement

- **Planning is overwhelming.** Assembling a coherent trip means juggling tabs, maps, opening hours and transit.
- **Generic recommendations.** Most tools surface the same top-ten tourist spots.
- **AI plans can't be trusted.** Chatbot itineraries invent places, ignore opening hours, pack days that don't physically work, and can't explain their choices.

### Solution

A traveler picks a city, dates and what they're into (*bookshops, viewpoints, slow pace, no chains*) and gets a plan in under a second. Every stop is a real OSM place, every day passes feasibility checks, and every choice shows exactly why it was made. Change a preference and the plan updates instantly.

### Goals

- Learn optimization and agent engineering hands-on: scoring models, a constraint solver, evals, and an optional agent layer that uses the solver as a tool
- Build a planner I'd actually use, starting with my own Prague → Vienna → Salzburg → Munich trip (September 2027)
- Keep the marginal cost of a user at zero, so a launch can't run up a bill
- Make reasoning visible and overridable
- Soft-launch to a small group of real users and learn from them

### Non-Goals (v2)

- Booking, payments, monetization or affiliate links
- Native mobile apps (an installable PWA is enough)
- Social feeds, followers or comments (sharing and forking trip cards is in scope later)
- Hosted AI paid for by me for other users
- Hand-curating every city (curated packs for my own trip; any other city is built on demand, once, under hard caps: ADR-019)

---

## 2. Users and Principles

**Primary user:** a self-directed solo traveler planning a multi-day trip who cares more about character than checklists.

**Product principles**

1. **Real places only.** Every stop comes from OSM data in a city pack.
2. **Show the why.** Every stop's reason is its actual score breakdown, not a story written afterwards.
3. **The user decides.** Preferences are visible weights the user can adjust; AI-proposed changes are shown as diffs to approve.
4. **Draft first.** No questionnaires; a plan appears immediately and is refined from there.
5. **Zero marginal cost.** Nothing a user does should cost me compute. If a feature needs paid compute, it's opt-in and paid by the user (their API key) or runs on their device.

---

## 3. User Stories

Priorities: **M** = Must Have, **S** = Should Have, **C** = Could Have.

### Planning

| ID | Story | Acceptance | Pri |
|---|---|---|---|
| US-001 | As a user, I can pick a city, dates and pace and get a day-by-day plan | Plan generated on-device in under 1s for a 5-day trip | M |
| US-001a | As a user, I can plan one trip across several cities | Trip = cities in order with nights in each; travel days planned around the train or bus by ride length (ADR-017) | S |
| US-002 | As a user, I can say what I'm into with preference chips | Chips (bookshops, viewpoints, food markets, parks, museums, nightlife, no chains, etc.) adjust scoring weights | M |
| US-003 | As a user, I can type preferences in plain text | Rule-based parser maps common phrases to chips; unrecognized text is shown back to the user | S |
| US-004 | As a user, I only see real places | Every stop has an OSM ID from the city pack | M |
| US-005 | As a user, I can see why each stop was chosen | Each stop shows its top score factors in plain language | M |
| US-006 | As a user, I get days that physically work | Opening hours, walking time and pace limits are respected | M |
| US-007 | As a user, I can see the plan and a map side by side | Map shows each day's stops and route; plan and map stay in sync | M |
| US-008 | As a user, I can tune a preference and see the plan change | Adjusting a weight re-solves instantly and highlights what changed | S |
| US-009 | As a user, I can watch the route draw itself | Routes animate onto the map as days are built | S |

### Editing

| ID | Story | Acceptance | Pri |
|---|---|---|---|
| US-010 | As a user, I can edit a stop's notes | Inline edit; changes persist locally | M |
| US-011 | As a user, I can remove a stop and get a replacement | Removing a stop re-solves that day around the remaining stops | M |
| US-012 | As a user, I can pin a stop so it never moves | Pinned stops are fixed constraints for the solver | M |
| US-013 | As a user, I can reorder stops within a day | Drag and drop; feasibility warnings if a reorder breaks a constraint | S |
| US-014 | As a user, I can add a place by searching the city pack | Search by name; stop added and day re-solved | S |

### Trips and Sharing

| ID | Story | Acceptance | Pri |
|---|---|---|---|
| US-015 | As a user, my trips are saved on my device | Trips persist in IndexedDB; no account required | M |
| US-016 | As a user, I can delete a trip | Confirmation prompt | S |
| US-017 | As a user, I can export a trip card | Zine-style PNG rendered in the browser, featuring stops and their `why` | M |
| US-018 | As a user, I can export and import a trip as a file | JSON export/import, for backup or moving devices | S |
| US-019 | As a user, I can share a read-only link to a trip | Read-only snapshot at an unguessable link; notes and visit times left out by default; revocable (ADR-015) | S |
| US-020 | As a user, I can fork someone's shared trip | Opening a shared link offers "make it mine" | S |
| US-020a | As a user, I can sign in to keep my trips on all my devices | Optional sign-in (Google, Apple or email); trips edited offline sync on reconnect; conflicts keep both copies (ADR-015) | S |

### On the Trip (Offline)

| ID | Story | Acceptance | Pri |
|---|---|---|---|
| US-021 | As a traveler, I can use my plan with no signal | PWA works offline with the city pack and map tiles cached | S |
| US-022 | As a traveler, I can re-plan the rest of today | "I'm tired" / "skip this" re-solves the remaining day on-device | S |
| US-023 | As a traveler, I can mark stops as visited | Visited stops feed the travel board | M |

### Travel Board

| ID | Story | Acceptance | Pri |
|---|---|---|---|
| US-024 | As a user, I can see everywhere I've been on one map | Visited stops as pins; visited cities and countries highlighted | M |
| US-025 | As a user, I can replay a trip | Route animates day by day, with stop cards appearing along the way | S |
| US-026 | As a user, I can see my travel stats | Countries, cities, trips, distance walked | S |
| US-027 | As a user, I can see planned trips on the board | Upcoming trips shown as dotted routes | C |

### AI Mode (Optional)

| ID | Story | Acceptance | Pri |
|---|---|---|---|
| US-028 | As a user, I can turn on AI mode with my own API key | Key stored only on my device; clear note that I pay for usage | C |
| US-029 | As a user in AI mode, I can describe a trip in free text | Agent turns the request into preferences and constraints, then runs the solver | C |
| US-030 | As a user in AI mode, I can ask for changes in plain language | Agent proposes a diff; I approve or reject each change | C |

---

## 4. Planning Engine

The engine runs entirely in the browser. It is the core of the product and works with no AI at all.

### 4.1 City Packs

A city pack is a precomputed, static JSON (or compressed binary) file for one city, built offline from OpenStreetMap.

- **Contents:** candidate places with OSM ID, name, coordinates, category, parsed opening hours, quality signals and a neighborhood/cluster ID; plus a precomputed walking-time matrix or a grid for fast estimates
- **Built by:** a Python pipeline in the repo (Overpass or an OSM extract → filter → enrich → score signals → write pack), run by a GitHub Action for curated cities, and on AWS Lambda (quick pack) and CodeBuild (full pack) when a traveler picks a city nobody has built yet (ADR-019)
- **Served from:** static hosting / CDN alongside the app (S3 behind CloudFront, ADR-019)
- **First pack:** Prague, then Vienna, Salzburg and Munich for my own trip
- **Target size:** under ~2–3 MB per city, compressed

### 4.2 Scoring Model

Each place gets a score for a given user:

`score = Σ (preference weight × feature) + quality signals − penalties`

- **Features from OSM tags:** category, cuisine, `shop=books`, `tourism=viewpoint`, `historic=*`, park/garden, independent vs. chain (brand tags)
- **Quality signals:** has Wikidata/Wikipedia link, has website, has opening hours, name present, tag completeness
- **Off-the-beaten-path factor:** penalize places with heavy tourist signals (major attraction tags, very high Wikipedia prominence) when the user asks for it
- **Penalties:** chains (when "no chains" is on), duplicates of the same category in one day

Every score keeps its breakdown, which becomes the stop's `why`.

### 4.3 Solver

Choosing the best set of stops for each day within a time budget, respecting opening hours, is the **Orienteering Problem with Time Windows (OPTW)**. The solver uses heuristics, not exact methods:

1. **Cluster** candidates into areas so each day stays in one part of the city
2. **Assign** areas to days, balancing score and variety
3. **Build each day** by greedy insertion: repeatedly add the stop with the best score-to-added-time ratio that keeps the day feasible
4. **Improve** with 2-opt reordering and swap moves
5. **Respect constraints:** pinned stops, opening hours, pace budget (minutes of walking + visiting), meal windows, max stops per day

**Target:** under 1 second for a 5-day plan on a mid-range phone. Written in TypeScript first; Rust compiled to WebAssembly is a later learning option if speed requires it.

### 4.4 Explanations

Each stop's `why` is generated from its score breakdown with templates:

> *Picked because: independent bookshop (+3), open until 8pm on your day 2 (fits), 6 min walk from Letná viewpoint.*

Day summaries and trip cards use the same data. No LLM required.

### 4.5 Request Understanding

- **Default:** preference chips and sliders, which map directly to scoring weights
- **Free text without AI:** a rule-based parser with a keyword/synonym table ("bookstores" → bookshops, "chill" → relaxed pace); unrecognized phrases are shown so the user can pick chips instead
- **AI mode:** an LLM turns free text into weights and constraints (Section 4.7)

### 4.6 Offline and On-Device Re-Planning

The PWA caches the app, city pack and map tiles for the trip area. "Skip this", "I'm tired" and "it's raining" re-run the solver for the rest of the day with adjusted constraints (fewer stops, indoor-only, shorter walks). Because the solver is local, this works with no signal.

### 4.7 AI Mode (Optional Agent Layer)

AI mode is a learning project and a power-user feature. It never runs on my bill for other users.

- **Who pays:** the user's own Anthropic API key (stored only on their device), or an on-device model where the browser supports one
- **What the agent does:** turns free text into preferences and constraints, calls the solver as a tool, reviews the result (Critic), and proposes edits as diffs
- **Agent tools:** `set_preferences`, `solve_itinerary`, `explain_stop`, `search_pack`, `propose_diff`
- **My own use:** I run AI mode with my own key during development and for my own trips

---

## 5. Cost Model

| Component | Runs where | Cost per stranger |
|---|---|---|
| App (Vite SPA) | Static hosting / CDN | ~$0 |
| City packs | Static hosting / CDN, built offline | ~$0 |
| Scoring, solver, explanations | User's browser | $0 |
| Map rendering | User's browser; tiles from a free or self-hosted source | Depends on tile source (open question) |
| Trip storage | User's browser (IndexedDB) | $0 |
| Trip cards | User's browser | $0 |
| AI mode | User's API key or on-device | $0 to me |
| Accounts, sync, share links (optional) | AWS serverless: Cognito, API Gateway + Lambda, DynamoDB, S3 + CloudFront (ADR-015) | ~$0 under free tiers; capped by sign-up limit, throttling, quotas and a budget kill switch |
| Pack building | My machine or GitHub Actions | Fixed, not per user |

**Rule:** any feature that would add per-user compute on my side needs an ADR and a hard spending cap.

---

## 6. Evals

A fixed set of test trips, run on every change to scoring, the solver or the city packs.

- **Test set:** 20–30 requests across cities, lengths, paces and edge cases (Mondays when museums close, rainy-day mode, very sparse neighborhoods, many pinned stops)
- **Hard checks (automated):** every stop in the pack, opening hours respected, walking time within pace budget, no duplicate stops, solver time under target
- **Quality metrics:** total score, variety per day, off-the-beaten-path ratio, walking minutes per day
- **Human checks:** I rate a sample of plans for cities I know
- **AI mode evals (when built):** whether the agent's extracted preferences match the request, and whether diffs keep plans feasible
- **Output:** results table committed with each run so improvements are visible

---

## 7. Data Model

All user data lives on the device (IndexedDB). Signed-in users' trips are also stored on the server for sync, and shared trips as read-only snapshots (ADR-015).

### Trip

| Field | Type | Notes |
|---|---|---|
| id | UUID | |
| title | string | |
| legs | list | City pack, days, pins and plan per city, in order (ADR-017); one leg for a single-city trip |
| transfers | list | Between consecutive legs; see Leg below |
| start_date | date | Nullable |
| status | enum | `draft`, `planned`, `active`, `completed` |
| pace | enum | `relaxed`, `normal`, `packed` |
| preferences | object | Weights and toggles used for solving |
| raw_prompt | string | Nullable; free-text input if used |
| forked_from | string | Nullable; share ID |
| created_at / updated_at | timestamp | |

### Day

| Field | Type | Notes |
|---|---|---|
| id | UUID | |
| trip_id | UUID | |
| day_number | int | 1-indexed |
| city | string | Supports multi-city trips |
| summary | string | Generated from stops |

### Stop

| Field | Type | Notes |
|---|---|---|
| id | UUID | |
| day_id | UUID | |
| osm_id | string | Nullable for manual stops |
| name, category | string | |
| lat / lng | number | |
| planned_time | time | |
| score_breakdown | object | Source of the `why` |
| why | string | Rendered explanation |
| notes | string | User-editable |
| pinned | boolean | Fixed for the solver |
| visited | boolean | Feeds the travel board |
| order_index | int | |

### Leg

| Field | Type | Notes |
|---|---|---|
| id | UUID | |
| trip_id | UUID | |
| from_leg / to_leg | int | Consecutive legs; the transfer happens on the day they share |
| depart / arrive | time | Nullable; estimated from distance when empty |
| mode | enum | `train`, `bus`, `flight`, `ferry`, `car` |
| why | string | Tradeoff explanation |

### AgentRun and AgentStep (AI mode only)

Stored locally: each AI mode run with its steps (thoughts, tool calls, solver results, diffs), for the "how this was planned" panel and for debugging (ADR-009).

---

## 8. Architecture

```
┌─────────────────────────── User's browser (PWA) ───────────────────────────┐
│  React UI ── MapLibre ── Motion                                            │
│      │                                                                     │
│  Planning engine: scoring → solver → explanations   (TypeScript, Web Worker)│
│      │                                                                     │
│  IndexedDB (trips, visited places)    Cache (app, city packs, tiles)       │
│      │                                                                     │
│  AI mode (optional): agent → user's API key or on-device model             │
└────────────────────────────────────────────────────────────────────────────┘
           ▲ static files                         ▲ optional
┌──────────┴──────────┐                  ┌────────┴─────────┐
│ Static hosting / CDN│                  │ Sync + share API │
│ app + city packs    │                  │ AWS (ADR-015)    │
└──────────▲──────────┘                  └──────────────────┘
           │ built offline
┌──────────┴──────────────────────────┐
│ Python pack builder (local / Actions)│
│ OSM → filter → enrich → pack         │
└──────────────────────────────────────┘
```

---

## 9. Architecture Decision Records

Carried over from v1 (full text in `wonderlust-v0`), with updated status:

- **ADR-001: FastAPI for the backend.** **Revised.** No always-on backend is needed for v2. Python remains the language of the city pack builder; the optional sync and share API is TypeScript on AWS Lambda (ADR-015).
- **ADR-002: OpenStreetMap for places.** Accepted. Now consumed offline by the pack builder instead of live per request.
- **ADR-003: Leaflet for maps.** **Superseded by ADR-007.**
- **ADR-004: Email/password with JWT.** **Superseded by ADR-015** (optional Cognito sign-in).
- **ADR-005: PostgreSQL.** **Superseded by ADR-015** (DynamoDB).

### ADR-006: Agents as an Optional Layer over the Solver

| Field | Detail |
|---|---|
| Status | Proposed |
| Context | An LLM agent planning every trip costs money per user and can't guarantee feasibility. A solver is fast, free and exact about constraints, but can't read free text. |
| Decision | The solver is the planner. An optional agent layer (AI mode) turns free text into preferences, calls the solver as a tool, critiques results and proposes diffs. It runs on the user's API key or an on-device model. |
| Rationale | Keeps the agent learning goals while making the product free to serve. "The LLM figures out what you want; the algorithm figures out what's possible." |
| Consequences | Free-text understanding without AI mode is limited to a rule-based parser. AI mode adds key-handling and UX for usage costs. |

### ADR-007: MapLibre GL over Leaflet

| Field | Detail |
|---|---|
| Status | Accepted (revised in M6) |
| Context | The travel board and trip replay need animated routes and smooth camera moves. |
| Decision | MapLibre GL for the base map, routes and the trip replay. The replay grows a GeoJSON line each animation frame. deck.gl (TripsLayer) is dropped for now. |
| Rationale | Open source, vector tiles, GPU rendering. One city's routes are a few hundred points, which MapLibre animates smoothly, so deck.gl's extra bundle size buys nothing yet. |
| Consequences | No new dependency for the board or replay; a free or self-hosted vector tile source must be chosen (see open questions). Revisit deck.gl if replays need many trips or thousands of points at once. |

### ADR-008: Vite + React SPA over Next.js

| Field | Detail |
|---|---|
| Status | Accepted |
| Context | The app runs client-side with no server logic. |
| Decision | Vite + React + TypeScript + Tailwind, deployed as a static PWA. |
| Rationale | Static hosting is free; fast dev loop; matches the prototype. |
| Consequences | Share pages aren't server-rendered; link previews need a pre-rendered image or a small share service. |

### ADR-009: Record AI Mode Trajectories

| Field | Detail |
|---|---|
| Status | Proposed |
| Context | AI mode plans need to be explainable and debuggable. |
| Decision | Store each AI mode run and its steps locally. |
| Rationale | Powers the "how this was planned" panel, debugging and evals. |
| Consequences | Local storage use; a size cap and cleanup are needed. |

### ADR-010: Restart in a Fresh Repository

| Field | Detail |
|---|---|
| Status | Accepted |
| Context | The v1 repo was an early scaffold that committed a virtualenv and a local database, and the architecture has changed substantially. |
| Decision | Archive the old repo as `wonderlust-v0`; start a new `wonderlust` repo carrying over this PRD. |
| Rationale | Clean history and a structure designed for the new architecture. |
| Consequences | Old history lives only in the archived repo. |

### ADR-011: Orienteering Solver as the Planner

| Field | Detail |
|---|---|
| Status | Accepted |
| Context | Itinerary building is an optimization problem: choose and order stops to maximize value within time budgets and opening hours. |
| Decision | Model it as an Orienteering Problem with Time Windows and solve with clustering, greedy insertion and local search, in TypeScript in a Web Worker. |
| Rationale | Runs in milliseconds on a phone, works offline, costs nothing, guarantees constraints, and every decision is traceable to a score. |
| Consequences | Plan quality depends on the scoring model and OSM tag quality; "vibe" must be approximated from tags and user weights. |

### ADR-012: Client-Side, Zero-Marginal-Cost Architecture

| Field | Detail |
|---|---|
| Status | Accepted |
| Context | A public launch (including social media traffic) shouldn't create per-user compute costs for a side project. |
| Decision | Run planning, storage and rendering on the user's device; serve only static files; make any paid compute opt-in and user-funded. |
| Rationale | Launch traffic can't run up a bill; offline support falls out naturally; user data stays on their device. |
| Consequences | No cross-device sync without export/import or a later sync service (now ADR-015); limited analytics. |

### ADR-013: Precomputed City Packs over Live Overpass Queries

| Field | Detail |
|---|---|
| Status | Accepted |
| Context | Live Overpass queries per user are slow, hit public instance limits and need a server. |
| Decision | Build per-city data packs offline with a Python pipeline and serve them as static files. |
| Rationale | Fast, offline-friendly, free to serve, and data can be cleaned and enriched once. |
| Consequences | Only cities with packs are supported; packs must be rebuilt periodically. |

---

## 10. Tech Stack

| Layer | Choice |
|---|---|
| Frontend | Vite + React + TypeScript + Tailwind, installable PWA |
| Animation | Motion |
| Map | MapLibre GL |
| Planning engine | TypeScript in a Web Worker (Rust/WASM optional later) |
| Local storage | IndexedDB |
| City pack builder | Python (OSM / Overpass extracts), GitHub Actions |
| Hosting | S3 + CloudFront, defined in AWS CDK (ADR-015) |
| Accounts, sync, sharing | Cognito, API Gateway HTTP API + Lambda (TypeScript), DynamoDB (ADR-015) |
| Trip cards | In-browser rendering to PNG |
| AI mode | Claude API with the user's key (Sonnet 5.5 / Haiku 5.5), or an on-device model |
| Tests and evals | Vitest for the engine; eval runner script with committed results |

---

## 11. Milestones

Each milestone is sized for a few evenings or a weekend.

| # | Milestone | Done when |
|---|---|---|
| M0 | **Foundation** | New repo, `.gitignore`, Vite app, CLAUDE.md, CI running tests |
| M1 | **Prague city pack** | Python builder produces a clean Prague pack under the size target |
| M2 | **Scoring + solver** | Engine produces feasible multi-day plans with score breakdowns; unit tests pass |
| M3 | **Plan view** | Preference chips, plan + MapLibre map, templated `why`s, pin/remove/re-solve, local saving |
| M4 | **Evals** | Eval suite with a committed results table |
| M5 | **Trip cards** | Zine-style card export |
| M6 | **Travel board** | Visited map, stats and animated trip replay |
| M6.5 | **Design pass** | One visual facelift across the plan view, trip cards and travel board: type, colour, spacing and components share one style, on phone and desktop |
| M7 | **Offline PWA** | App, pack and tiles cached; on-device re-plan of the current day |
| M7.5 | **Accounts, sync and sharing** | Optional sign-in; a trip edited offline on one device appears on another after reconnecting; share links open read-only and fork; spending caps and budget kill switch tested (ADR-015) |
| M7.6 | **Multi-city trips** | A trip spans several city packs as legs with transfers; travel days, plan view, map, cards, board, replay and offline handle city changes (ADR-017); multi-city eval cases pass |
| M7.7 | **On-demand cities** | Any city can be picked: a new one plans in about a minute from a quick pack and gets its full pack (routes, offline map, photos) in the background on AWS CodeBuild; each is built once, checked by an automatic quality gate and served from S3 to everyone, under hard caps (ADR-019) |
| M8 | **AI mode** | Bring-your-own-key agent that sets preferences, runs the solver and proposes diffs |
| M9 | **Soft launch** | Packs for 5+ cities; 10–20 friends using it; feedback collected |

### Later

- Multi-city tradeoffs: suggesting which cities and how many nights each (legs and travel days are M7.6)
- Travel journal on the device
- On-device model for free-text input where browsers support it
- Automated short-video generation from trip replays for faceless social content

---

## 12. Metrics

Privacy-friendly and cheap to collect (aggregate, anonymous events, or opt-in):

- Plans generated, saved and exported as cards
- Stops removed or replaced per plan (a proxy for plan quality)
- Solver time on real devices
- Cities requested that don't have packs yet
- **Cost per user: target $0**

---

## 13. Open Questions

1. **Map tiles:** which free or self-hostable vector tile source works for a launch (e.g., self-hosted PMTiles on static hosting) without per-user costs?
2. **Walking times:** precomputed matrix per pack, or straight-line distance with a city-specific detour factor?
3. **Taste signals:** which OSM tags best capture "character" and "off the beaten path"? Is a small curated overlay per city worth the effort?
4. **Free-text parsing:** how far can a rule-based parser go before AI mode is needed?
5. **AI mode keys:** call the API directly from the browser with the user's key, or through a thin proxy? What are the security implications of each?
6. **Pack freshness:** how often to rebuild packs, and how to version them so saved trips don't break?
7. **Sharing:** answered by ADR-015: snapshots on a small AWS share service.
8. **Multi-city:** how should the solver handle travel days and train legs between packs? Decided in ADR-017: one pack per leg, travel days planned by ride length (both cities up to 3 h, arrival city only 3 to 6 h, no stops beyond).
