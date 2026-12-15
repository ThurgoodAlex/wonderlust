# ADR-017: Multi-city trips as legs, one city pack per leg

| Field        | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status       | Accepted (M7.6)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Context      | A trip is tied to one city pack today (`Trip.source`), and the plan's place indexes, pins and exclusions only mean something inside that pack. Real trips hop: the first one this app has to carry is Prague → Vienna → Salzburg → Munich in September 2027, across three countries, two to three nights a city. PRD open question #8 asks how the solver should handle travel days and train legs between packs. Constraints still hold: the solver runs on the device, works offline, uses real OSM places only, and calls no paid API (ADR-012, ADR-013).                                                                                                                                                                                                                                                                                                                                                                                                         |
| Decision     | A trip becomes an ordered list of **legs**. Each leg is one city pack and a run of consecutive days, with its own pins, exclusions, plan and places. Preferences, pace, notes and visited stops stay trip-wide. Between two legs sits a **transfer**: mode (train, bus, flight, ferry, car), departure and arrival times the user types in, or an estimate from straight-line distance when they don't. The day of a transfer is a **travel day**, planned by ride length: a short ride (up to 3 h) gets a short morning in the old city ending at its departure station and a light afternoon in the new city starting at its arrival station; a medium ride (3 to 6 h) gets only the arrival half; a long or overnight ride gets no stops. Each half is its own small windowed solve. Packs gain a short list of real OSM stations so the travel day has a place to start and end. The solver itself stays one pack at a time; the web layer runs it once per leg. |
| Rationale    | Legs keep the engine untouched at its core: each solve still sees one pack, one walking matrix and one set of indexes, so scoring, explanations and evals carry over unchanged. Splitting the travel day into two windowed solves reuses the shifted start and budget that "re-plan the rest of today" (M7) already gives the solver. Typed-in times are free, accurate and work offline; a distance estimate is a good enough default and is labelled as one. No timetable API is needed, so there is no per-user cost.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Consequences | `Trip` changes shape; saved single-city trips migrate to one leg with no transfer, on load, with no user action. Opening a multi-city trip caches every leg's pack and map tiles (about 16 MB a city, so roughly 65 MB for four cities), so the offline notice must say so. Each new city needs a station list next to its must-see list. Train times are only as good as what the user types; the estimate can be off by an hour. The solver doesn't choose how many nights each city gets; the user does. Sync (ADR-015) has to carry the new shape.                                                                                                                                                                                                                                                                                                                                                                                                               |

## How it works

### Data model

```ts
interface Trip {
  // unchanged: id, title, startDate, preferences, notes, visited, createdAt, updatedAt
  readonly schemaVersion: 2;
  readonly legs: readonly Leg[]; // ordered, at least one
  readonly transfers: readonly Transfer[]; // transfers[i] sits between legs[i] and legs[i + 1]
}

interface Leg {
  readonly source: PackSource; // city pack
  readonly packId: string | null;
  readonly days: number; // calendar days in this city, counting the travel day it ends on
  readonly pins: readonly Pin[]; // indexes into this leg's pack
  readonly exclude: readonly number[];
  readonly plan: Plan | null;
  readonly plannerVersion: number | null;
  readonly places: Readonly<Record<number, PlaceInfo>>;
}

interface Transfer {
  readonly mode: 'train' | 'bus' | 'flight' | 'ferry' | 'car';
  readonly depart: number | null; // minutes from midnight, local time; null = estimate
  readonly arrive: number | null;
  readonly fromStation: string | null; // OSM id from the old city's pack; null = its main station
  readonly toStation: string | null;
  readonly note: string; // free text, e.g. "RJ 73, seat 45"
  readonly morning: boolean | null; // user override for the morning half; null = by ride length
  readonly evening: boolean | null; // same for the arrival half
}
```

- Legs share calendar days: a leg's last day is the next leg's first day (the travel day). Four
  cities with three nights each is 1 + 3 + 3 + 3 + 3 = 13 calendar days, not 16. The trip's
  end date is derived; the user edits nights per city.
- Pins and exclusions stay as pack indexes, scoped to their leg, so nothing in the solver has to
  learn about two packs at once.
- `notes` and `visited` are already keyed by OSM id, so they stay trip-wide.
- Migration: a `schemaVersion`-less trip becomes `{ legs: [its one city], transfers: [] }` when
  it is read from IndexedDB, and is saved back in the new shape.

### Travel days

- The estimate for the ride is
  `30 + 0.9 × km` minutes for train or bus, from the straight-line distance between the two
  stations (Prague to Vienna is about 250 km, so about 4 h 15 min). Flights use
  `120 + 0.1 × km`. Estimates show as "about 4 h, add your train time" until the user types one.
- Which halves get planned depends on the ride time (typed in, or the estimate):

  | Ride                                            | Morning in the old city | Afternoon in the new city |
  | ----------------------------------------------- | ----------------------- | ------------------------- |
  | Up to 3 h                                       | Yes                     | Yes                       |
  | 3 to 6 h                                        | No                      | Yes                       |
  | Over 6 h, or arriving after 20:00, or overnight | No                      | No                        |

  With the estimates, Salzburg to Munich (about 2 h) and Vienna to Salzburg once its real time
  of about 2 h 30 is typed in get both halves; Prague to Vienna (about 4 h) gets the arrival half
  only. The thresholds are by time, not distance, because a fast train and a slow bus over the
  same distance make very different days. Either half can still be added or cleared with one
  tap; that choice is saved on the transfer and wins over the rule.

- Morning half: the old city's day ends at `depart − 45 min` at the departure station, with the
  pace budget cut to fit. Usually one or two stops close to the station, or none if the train is
  early. With no typed time the departure defaults to 11:00.
- Afternoon half: the new city's day starts at `arrive + 45 min` (checking in, dropping bags) at
  the arrival station, with a lighter budget: half the pace's usual stops, meals kept.
- Either half can come out empty; the plan view then shows a short "travel morning" or "arrival
  evening" line instead of stops, and the day is still valid.
- Engine change, kept small: `PlanRequest` gains optional per-day windows
  `{ dayStart, dayEnd, budgetMinutes, startAt, endAt }`, the same shape `replanRestOfDay`
  already uses internally. `startAt` and `endAt` are pack places (stations), so walking times
  come from the matrix.

### Packs

- New optional pack field `stations`: OSM ids of the city's main rail and coach stations, from
  a small curated list next to `must_see.py` (for example Praha hlavní nádraží, Wien Hauptbahnhof,
  Salzburg Hauptbahnhof, München Hauptbahnhof). They're real OSM places in the pack, never
  planned as stops.
- New pack field `country` (ISO code), which the travel board currently hardcodes in
  `PACK_PLACES`.
- Packs keep building one city at a time; nothing cross-city is precomputed.

### Solving

- The worker solves leg by leg: load leg 1's pack, solve its days, load leg 2's pack, and so on.
  It keeps at most two packs in memory. A four-city, 13-day trip is four solves of about three
  days each, under the 1 s target per leg.
- Variety penalties reset per city. The same "big sights" taste applies in every city.
- Re-planning one day, pinning or removing a stop only re-solves that leg.

## How each part of the app handles a city change

| Part                                          | Behaviour                                                                                                                                                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New trip                                      | Step 1 becomes a route: add cities in order and nights in each (default 3). One city stays the default, so the simple case looks the same as today.                                                                               |
| Sample-trip onboarding                        | Samples come from the first city's pack. Taste is city-independent, so the liked profiles set preferences for every leg. If the first city has no pack yet, samples use the first city that has one.                              |
| Plan view                                     | Days are grouped under city headers ("Prague · 3 nights"). A transfer row sits between groups: mode, times (or "about 4 h, add your time"), stations and note, editable in place. Changing a time re-solves only that travel day. |
| Map                                           | Shows the selected day's city with its own offline tiles. A trip overview at country zoom draws each city as a dot and the transfers as dashed lines, on the online OpenFreeMap tiles, like the travel board.                     |
| Swipeable day cards                           | One card per day, as now, with the city in the card header. A travel day's card shows the morning stops, a transfer strip, then the evening stops.                                                                                |
| Mid-day re-plan ("I'm tired", "it's raining") | Works on the half of the travel day that's still ahead. Before the train it never moves the departure: the morning still ends at the station. After arrival it re-plans the new city's evening only.                              |
| Trip cards                                    | The cover lists the route ("Prague → Vienna → Salzburg → Munich"). Each day card names its city; a travel day card shows the transfer between its two halves.                                                                     |
| Travel board                                  | Counts every city and country a trip visited, not just the first. Visited pins work as today since they carry their own coordinates.                                                                                              |
| Replay                                        | Animates city by city; between legs it zooms out, draws the transfer as a dashed line to the next city, and zooms back in.                                                                                                        |
| Offline                                       | Opening the trip saves every leg's pack and tiles, with one progress bar and the total size shown first. A city whose files failed to save is named so the user can retry on wifi.                                                |
| Evals                                         | New multi-city cases (for example Prague → Vienna with an early and a late train) check that travel-day halves end and start at the stations, keep inside their windows and never plan a stop during the ride.                    |

## Interaction with ADR-015 (accounts and sync, proposed)

ADR-015 syncs whole-trip documents with revisions. Legs don't change that model, but:

- The synced trip document carries `schemaVersion`. Migration to version 2 runs on the device
  before upload, so the server never sees mixed shapes and stays schema-agnostic.
- An older app that downloads a version 2 trip must not overwrite it: clients refuse to write a
  trip whose `schemaVersion` is newer than they understand, and show "update the app to edit
  this trip".
- Share snapshots and forks carry all legs and transfers. Transfer `note` is personal (booking
  numbers), so it is stripped from shares by default, like stop notes.
- If M7.5 ships first, the conflict rule "newest wins plus a conflict copy" applies to the trip
  as a whole, legs included. No per-leg merging.

## Not in this milestone

- Suggesting which cities or how many nights (the "tradeoffs" in the PRD's Later list). The user
  picks; the app shows the result.
- Real timetables or booking links. Possible later from a free static timetable feed, only with
  its own ADR.
- Day trips to a town without its own pack (for example Salzburg → Hallstatt).
- Solving a place across two packs, or a pack spanning two cities.
