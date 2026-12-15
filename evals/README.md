# evals

Placeholder. The eval suite arrives in milestone M4 (see PRD §6).

Plan: a fixed set of 20–30 test trips run against `engine/` on every change to scoring, the
solver or the city packs. Hard checks (real stops, opening hours, pace budget, no duplicates,
solver time) plus quality metrics, with a results table committed on each run. Expected to be
written in TypeScript so it can call the engine directly.
