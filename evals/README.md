# evals

Plan quality evals (PRD §6, milestone M4): a fixed set of test trips solved by `@wonderlust/engine`
on the real city packs in `web/public/packs/`.

- **Cases:** [`src/cases.ts`](src/cases.ts), 24 Prague trips across lengths, paces, weekdays
  (Monday closures), sparse interests, pins and exclusions. Pins name places by OSM id.
- **Hard checks:** the engine's independent `checkPlan` (every stop is the pack's real place,
  opening hours, meal windows, pace budget, max stops, no duplicates, pins placed or reported),
  every stop has a `why`, and solving takes under 1 s (PRD §4.3).
- **Quality metrics** ([`src/metrics.ts`](src/metrics.ts)): total score and score per stop,
  variety per day (distinct categories ÷ visits), off-the-beaten-path ratio (stops with no
  tourist-attraction tag and no Wikipedia/Wikidata link), walking minutes per day, share of stops
  on assumed opening hours.

## Running

| Command                    | What it does                                                                  |
| -------------------------- | ----------------------------------------------------------------------------- |
| `npm run eval` (repo root) | Solves every case, writes `results/` and fails if any case fails a hard check |
| `npm test -w evals`        | Unit tests plus every case's hard checks (no timing); runs in CI              |

`npm run eval` writes:

- [`results/results.md`](results/results.md): the results table, with each case's score change
  against the previous `results.json`.
- `results/results.json`: the same numbers, read by the next run for the score change.
- [`results/plans.md`](results/plans.md): every case's itinerary, for human rating.

Run it after any change to scoring, the solver or a pack, and commit `results/` with that change
so the effect is visible in the diff. Solve times come from whatever machine ran the evals.
