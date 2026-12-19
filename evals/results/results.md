# Eval results

Run 2026-12-19T04:15:49.317Z at `056465d-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 52/54 cases pass.** Slowest solve 1215 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.21  |
| Visits per day                                 | 6.7   |
| Variety (distinct categories ÷ visits per day) | 0.73  |
| Off-the-beaten-path ratio                      | 22%   |
| Visits with paid entry (tagged or by category) | 23%   |
| Walking minutes per day                        | 75    |
| Stops on assumed hours                         | 48%   |

| Case                               | Days | Checks   | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Home/day | Assumed hrs | Warnings |
| ---------------------------------- | ---: | -------- | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | -------: | ----------: | -------: |
| first-timer-weekend                |    2 | pass     |      313 |  84.5 |       0 |       3.84 |        8.0 |    0.69 |       9% |  44% |       78 |      101 |          |         55% |        0 |
| history-3d                         |    3 | pass     |      380 | 166.5 |       0 |       5.05 |        8.0 |    0.71 |       9% |  29% |       60 |       74 |          |         64% |        0 |
| museums-monday                     |    1 | pass     |       99 |  51.3 |       0 |       4.66 |        8.0 |    0.63 |       9% |  38% |      105 |      105 |          |         55% |        0 |
| museums-tuesday                    |    1 | pass     |      143 |  50.8 |       0 |       5.08 |        7.0 |    0.57 |       0% |  43% |      112 |      112 |          |         50% |        0 |
| art-relaxed                        |    2 | pass     |       99 |  63.5 |       0 |       4.23 |        5.0 |    0.80 |       7% |  10% |       40 |       42 |          |         53% |        0 |
| views-and-parks                    |    2 | pass     |      295 | 104.8 |       0 |       4.76 |        8.0 |    0.69 |       5% |  25% |       87 |       94 |          |         55% |        0 |
| bookish-offbeat                    |    2 | pass     |      258 |  69.8 |       0 |       3.17 |        8.0 |    0.50 |      91% |   0% |       70 |       71 |          |          9% |        0 |
| cafe-hopper                        |    3 | pass     |       66 |  39.0 |       0 |       3.25 |        1.0 |    1.00 |      92% |   0% |       25 |       27 |          |          0% |        0 |
| foodie                             |    2 | pass     |      197 | 108.5 |       0 |       4.93 |        8.0 |    0.75 |      14% |  31% |       98 |      106 |          |         55% |        0 |
| nightlife-friday                   |    1 | pass     |      121 |  61.0 |       0 |       4.69 |       10.0 |    0.80 |       0% |  10% |      135 |      135 |          |         46% |        0 |
| offbeat-explorer                   |    3 | pass     |      402 |  72.3 |       0 |       2.19 |        8.0 |    0.75 |      58% |   8% |       79 |       95 |          |         55% |        0 |
| packed-5d                          |    5 | **FAIL** |     1215 | 284.0 |       0 |       4.37 |       10.0 |    0.64 |      15% |  24% |       89 |      121 |          |         68% |        0 |
| relaxed-5d                         |    5 | pass     |      203 | 133.5 |       0 |       4.05 |        3.8 |    0.75 |      24% |  26% |       34 |       48 |          |         48% |        0 |
| week-long                          |    7 | **FAIL** |     1197 | 329.5 |       0 |       4.28 |        8.0 |    0.71 |      18% |  25% |       74 |       93 |          |         60% |        0 |
| sunday-only                        |    1 | pass     |       81 |  53.5 |       0 |       4.86 |        8.0 |    0.63 |       0% |  38% |      126 |      126 |          |         45% |        0 |
| sparse-markets                     |    2 | pass     |      205 |  88.0 |       0 |       4.00 |        8.0 |    0.75 |      14% |  31% |       88 |      101 |          |         59% |        0 |
| sparse-vinyl                       |    1 | pass     |       76 |  16.0 |       0 |       2.29 |        4.0 |    0.50 |     100% |   0% |       38 |       38 |          |         29% |        0 |
| defaults-3d                        |    3 | pass     |      416 | 123.8 |       0 |       3.75 |        8.0 |    0.71 |       9% |  38% |       78 |      113 |          |         55% |        0 |
| classic-pins                       |    3 | pass     |      320 | 142.8 |       0 |       4.33 |        8.0 |    0.63 |       9% |  21% |       79 |      100 |          |         61% |        0 |
| must-see-picks                     |    3 | pass     |      287 | 112.0 |       0 |       3.39 |        8.0 |    0.71 |      12% |  29% |       71 |       80 |          |         58% |        0 |
| many-pins-one-day                  |    2 | pass     |      255 | 102.0 |       0 |       4.08 |        9.5 |    0.64 |       8% |  26% |      157 |      160 |          |         68% |        0 |
| pin-closed-church                  |    1 | pass     |      121 |  53.3 |       0 |       4.84 |        8.0 |    0.63 |       0% |  38% |      109 |      109 |          |         45% |        1 |
| exclude-landmarks                  |    2 | pass     |      222 | 112.8 |       0 |       5.13 |        8.0 |    0.69 |       9% |  19% |       93 |      128 |          |         73% |        0 |
| independent-food                   |    1 | pass     |       48 |  40.5 |       0 |       5.79 |        4.0 |    0.75 |       0% |   0% |       53 |       53 |          |         57% |        0 |
| every-interest                     |    3 | pass     |      374 | 154.0 |       0 |       4.67 |        8.0 |    0.79 |       9% |  33% |       93 |      120 |          |         58% |        0 |
| budget-free-3d                     |    3 | pass     |      392 | 117.8 |       0 |       3.57 |        8.0 |    0.75 |       9% |  17% |       72 |       82 |          |         58% |        0 |
| budget-free-museums                |    3 | pass     |      354 | 163.0 |       0 |       4.94 |        8.0 |    0.58 |       9% |   8% |       71 |       77 |          |         70% |        0 |
| budget-splurge-3d                  |    3 | pass     |      365 | 128.5 |       0 |       3.89 |        8.0 |    0.71 |       9% |  46% |       82 |      113 |          |         55% |        0 |
| route-prague-early-train-out       |    3 | pass     |      295 | 103.3 |       0 |       4.69 |        5.3 |    0.75 |       9% |  31% |       56 |      116 |          |         68% |        0 |
| route-vienna-early-train-in        |    3 | pass     |      149 |  90.0 |       0 |       4.50 |        4.7 |    0.92 |      10% |  43% |       43 |       68 |          |         35% |        0 |
| route-vienna-late-train-in         |    2 | pass     |      128 |  57.5 |       0 |       5.23 |        4.0 |    0.75 |       0% |  50% |       34 |       68 |          |         27% |        0 |
| route-salzburg-short-trains        |    3 | pass     |       43 |  74.5 |       0 |       4.38 |        4.0 |    0.85 |      18% |   8% |       27 |       36 |          |         47% |        0 |
| route-munich-afternoon-in          |    3 | pass     |      276 | 128.0 |       0 |       4.00 |        8.3 |    0.77 |       3% |  16% |       88 |      112 |          |         47% |        0 |
| lodging-prague-vinohrady           |    3 | pass     |      384 | 158.3 |       0 |       4.80 |        8.0 |    0.71 |       9% |  21% |       89 |      111 |       30 |         61% |        0 |
| lodging-salzburg-nonntal-relaxed   |    2 | pass     |       54 |  51.5 |       0 |       4.29 |        3.5 |    0.90 |      17% |  14% |       43 |       56 |       21 |         33% |        0 |
| lodging-vienna-arrival-westbahnhof |    3 | pass     |      185 | 113.8 |       0 |       4.21 |        6.3 |    0.82 |      19% |  37% |       77 |       95 |       22 |         33% |        0 |
| lodging-munich-departure-schwabing |    2 | pass     |      143 |  58.5 |       0 |       5.32 |        4.0 |    0.75 |       0% |  25% |       42 |       84 |       18 |         36% |        0 |
| vienna-first-timer-weekend         |    2 | pass     |      196 |  89.0 |       0 |       4.05 |        8.0 |    0.81 |       5% |  31% |       93 |      109 |          |         41% |        0 |
| vienna-history-monday              |    2 | pass     |      193 | 123.8 |       0 |       5.63 |        8.0 |    0.81 |       5% |  25% |       75 |       86 |          |         50% |        0 |
| vienna-food-offbeat                |    2 | pass     |       64 |  38.0 |       0 |       4.22 |        2.0 |    0.50 |      89% |   0% |       39 |       53 |          |         22% |        0 |
| vienna-pins                        |    3 | pass     |      234 | 101.8 |       0 |       3.63 |        6.3 |    0.83 |      21% |  32% |       80 |      104 |          |         43% |        0 |
| salzburg-first-timer-weekend       |    2 | pass     |      144 |  73.0 |       0 |       3.32 |        8.0 |    0.75 |      18% |  31% |       68 |       97 |          |         45% |        0 |
| salzburg-history-monday            |    2 | pass     |      163 |  97.5 |       0 |       4.43 |        8.0 |    0.56 |      14% |  25% |       60 |       73 |          |         55% |        0 |
| salzburg-food-offbeat              |    2 | pass     |       34 |  42.8 |       0 |       3.89 |        2.5 |    0.75 |     100% |   0% |       23 |       27 |          |         18% |        0 |
| salzburg-pins                      |    3 | pass     |      202 |  96.3 |       0 |       3.01 |        7.7 |    0.78 |      41% |  13% |       91 |      129 |          |         56% |        0 |
| munich-first-timer-weekend         |    2 | pass     |      184 |  82.0 |       0 |       3.90 |        7.5 |    0.67 |       5% |  33% |       85 |       89 |          |         43% |        0 |
| munich-history-monday              |    2 | pass     |      200 | 116.5 |       0 |       5.30 |        8.0 |    0.75 |       5% |  19% |       73 |       78 |          |         59% |        0 |
| munich-food-offbeat                |    2 | pass     |       59 |  42.8 |       0 |       4.28 |        2.0 |    0.75 |      70% |   0% |       33 |       42 |          |         40% |        0 |
| munich-pins                        |    3 | pass     |      231 | 100.3 |       0 |       3.71 |        6.0 |    0.88 |      22% |  39% |       62 |       83 |          |         48% |        0 |
| new-york-first-timer-weekend       |    2 | pass     |      215 |  73.5 |       0 |       3.34 |        8.0 |    0.75 |      14% |  19% |       96 |      106 |          |         36% |        0 |
| new-york-history-monday            |    2 | pass     |      205 |  87.3 |       0 |       4.15 |        7.5 |    0.67 |      14% |  27% |      133 |      134 |          |         62% |        0 |
| new-york-food-offbeat              |    2 | pass     |       99 |  38.8 |       0 |       4.31 |        1.5 |    0.67 |     100% |   0% |       14 |       18 |          |         22% |        0 |
| new-york-pins                      |    3 | pass     |      336 | 118.3 |       0 |       3.58 |        8.0 |    0.79 |      12% |  17% |      104 |      116 |          |         39% |        1 |
| new-york-ferry-sight               |    2 | pass     |      277 |  61.8 |       0 |       2.94 |        7.5 |    0.80 |      33% |  13% |      107 |      111 |          |         57% |        0 |

## Failures

- packed-5d: solve took 1215 ms
- week-long: solve took 1197 ms
