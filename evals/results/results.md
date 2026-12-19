# Eval results

Run 2026-12-19T02:22:43.092Z at `dffc66c-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 53/53 cases pass.** Slowest solve 771 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.23  |
| Visits per day                                 | 6.7   |
| Variety (distinct categories ÷ visits per day) | 0.73  |
| Off-the-beaten-path ratio                      | 22%   |
| Visits with paid entry (tagged or by category) | 22%   |
| Walking minutes per day                        | 72    |
| Stops on assumed hours                         | 48%   |

| Case                               | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Home/day | Assumed hrs | Warnings |
| ---------------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | -------: | ----------: | -------: |
| first-timer-weekend                |    2 | pass   |      173 |  84.5 |    +0.5 |       3.84 |        8.0 |    0.69 |       9% |  44% |       78 |      101 |          |         55% |        0 |
| history-3d                         |    3 | pass   |      240 | 165.8 |    -2.0 |       5.02 |        8.0 |    0.71 |       9% |  25% |       60 |       74 |          |         64% |        0 |
| museums-monday                     |    1 | pass   |       76 |  54.3 |    +0.3 |       4.93 |        8.0 |    0.50 |       0% |  38% |      115 |      115 |          |         64% |        0 |
| museums-tuesday                    |    1 | pass   |       77 |  50.8 |    -1.0 |       5.08 |        7.0 |    0.57 |       0% |  43% |      109 |      109 |          |         50% |        0 |
| art-relaxed                        |    2 | pass   |       53 |  63.5 |   +16.3 |       4.23 |        5.0 |    0.80 |       7% |  10% |       40 |       42 |          |         53% |        0 |
| views-and-parks                    |    2 | pass   |      133 | 104.8 |    -0.3 |       4.76 |        8.0 |    0.69 |       5% |  25% |       87 |       94 |          |         55% |        0 |
| bookish-offbeat                    |    2 | pass   |      133 |  69.8 |    -0.8 |       3.17 |        8.0 |    0.50 |      91% |   0% |       70 |       71 |          |          9% |        0 |
| cafe-hopper                        |    3 | pass   |       46 |  39.0 |       0 |       3.25 |        1.0 |    1.00 |     100% |   0% |        9 |       14 |          |          0% |        0 |
| foodie                             |    2 | pass   |      111 | 108.5 |    +4.3 |       4.93 |        8.0 |    0.75 |      14% |  31% |       98 |      106 |          |         55% |        0 |
| nightlife-friday                   |    1 | pass   |       73 |  59.8 |    +2.0 |       4.60 |       10.0 |    0.70 |       0% |  20% |      155 |      155 |          |         62% |        0 |
| offbeat-explorer                   |    3 | pass   |      223 |  72.3 |    +2.8 |       2.19 |        8.0 |    0.75 |      58% |   8% |       79 |       95 |          |         55% |        0 |
| packed-5d                          |    5 | pass   |      687 | 284.0 |    -1.3 |       4.37 |       10.0 |    0.64 |      15% |  24% |       89 |      121 |          |         68% |        0 |
| relaxed-5d                         |    5 | pass   |      133 | 123.8 |    -6.5 |       3.99 |        3.2 |    0.83 |      26% |  25% |       33 |       43 |          |         45% |        0 |
| week-long                          |    7 | pass   |      771 | 329.5 |    +3.8 |       4.28 |        8.0 |    0.71 |      18% |  25% |       74 |       93 |          |         60% |        0 |
| sunday-only                        |    1 | pass   |       63 |  53.5 |    +1.3 |       4.86 |        8.0 |    0.63 |       0% |  38% |      126 |      126 |          |         45% |        0 |
| sparse-markets                     |    2 | pass   |      129 |  88.0 |    -0.3 |       4.00 |        8.0 |    0.75 |      14% |  31% |       88 |      101 |          |         59% |        0 |
| sparse-vinyl                       |    1 | pass   |       43 |  16.0 |    +0.3 |       2.29 |        4.0 |    0.50 |     100% |   0% |       38 |       38 |          |         29% |        0 |
| defaults-3d                        |    3 | pass   |      229 | 122.0 |    -1.8 |       3.70 |        8.0 |    0.71 |       9% |  38% |       67 |       82 |          |         52% |        0 |
| classic-pins                       |    3 | pass   |      207 | 142.5 |    +0.5 |       4.32 |        8.0 |    0.63 |       9% |  21% |       83 |      112 |          |         64% |        0 |
| must-see-picks                     |    3 | pass   |      213 | 114.8 |    -1.0 |       3.48 |        8.0 |    0.67 |      12% |  33% |       78 |       98 |          |         55% |        0 |
| many-pins-one-day                  |    2 | pass   |      133 | 102.0 |    +0.5 |       4.08 |        9.5 |    0.64 |       8% |  26% |      157 |      160 |          |         68% |        0 |
| pin-closed-church                  |    1 | pass   |       66 |  53.3 |       0 |       4.84 |        8.0 |    0.63 |       0% |  38% |      114 |      114 |          |         45% |        1 |
| exclude-landmarks                  |    2 | pass   |      144 | 109.8 |    -2.5 |       4.99 |        8.0 |    0.69 |       9% |  19% |       60 |       62 |          |         73% |        0 |
| independent-food                   |    1 | pass   |       46 |  40.5 |   +10.0 |       5.79 |        5.0 |    0.80 |       0% |   0% |       48 |       48 |          |         57% |        0 |
| every-interest                     |    3 | pass   |      248 | 154.0 |    +0.8 |       4.67 |        8.0 |    0.79 |       9% |  33% |       90 |      109 |          |         58% |        0 |
| budget-free-3d                     |    3 | pass   |      240 | 118.3 |    -2.5 |       3.58 |        8.0 |    0.75 |       9% |  17% |       66 |       81 |          |         58% |        0 |
| budget-free-museums                |    3 | pass   |      242 | 163.5 |    -1.0 |       4.95 |        8.0 |    0.58 |       9% |   4% |       73 |       83 |          |         70% |        0 |
| budget-splurge-3d                  |    3 | pass   |      227 | 126.5 |    -2.0 |       3.83 |        8.0 |    0.75 |       9% |  46% |       69 |       74 |          |         52% |        0 |
| route-prague-early-train-out       |    3 | pass   |      189 | 101.5 |    -1.8 |       4.61 |        5.3 |    0.75 |       9% |  31% |       42 |       75 |          |         68% |        0 |
| route-vienna-early-train-in        |    3 | pass   |       93 |  90.5 |       0 |       4.53 |        4.7 |    0.92 |      10% |  43% |       43 |       70 |          |         35% |        0 |
| route-vienna-late-train-in         |    2 | pass   |       74 |  58.0 |       0 |       5.27 |        4.0 |    0.75 |       0% |  50% |       35 |       70 |          |         27% |        0 |
| route-salzburg-short-trains        |    3 | pass   |       21 |  77.3 |    +2.5 |       4.54 |        4.3 |    0.87 |      18% |  15% |       26 |       36 |          |         53% |        0 |
| route-munich-afternoon-in          |    3 | pass   |      177 | 126.5 |    -1.0 |       3.95 |        8.3 |    0.80 |       3% |  12% |       85 |      104 |          |         50% |        0 |
| lodging-prague-vinohrady           |    3 | pass   |      254 | 158.3 |       0 |       4.80 |        8.0 |    0.71 |       9% |  21% |       89 |      111 |       30 |         61% |        0 |
| lodging-salzburg-nonntal-relaxed   |    2 | pass   |       36 |  51.5 |    +4.5 |       4.29 |        3.5 |    0.90 |      17% |  14% |       43 |       56 |       21 |         33% |        0 |
| lodging-vienna-arrival-westbahnhof |    3 | pass   |      125 | 110.3 |    -3.8 |       4.08 |        6.3 |    0.74 |      22% |  21% |       82 |      111 |       22 |         44% |        0 |
| lodging-munich-departure-schwabing |    2 | pass   |       65 |  53.8 |    -4.8 |       5.38 |        3.5 |    0.71 |       0% |  29% |       32 |       65 |       17 |         30% |        0 |
| vienna-first-timer-weekend         |    2 | pass   |      143 |  87.8 |       0 |       3.99 |        8.0 |    0.75 |       5% |  19% |       76 |       86 |          |         45% |        0 |
| vienna-history-monday              |    2 | pass   |      155 | 123.5 |    +0.5 |       5.61 |        8.0 |    0.75 |       5% |  19% |       59 |       65 |          |         55% |        0 |
| vienna-food-offbeat                |    2 | pass   |       52 |  39.8 |    -2.8 |       4.42 |        1.5 |    0.75 |      89% |   0% |       43 |       57 |          |         11% |        0 |
| vienna-pins                        |    3 | pass   |      187 | 105.0 |    +2.8 |       3.75 |        6.3 |    0.88 |      25% |  37% |       73 |       88 |          |         39% |        0 |
| salzburg-first-timer-weekend       |    2 | pass   |       87 |  73.0 |    -0.3 |       3.32 |        8.0 |    0.75 |      18% |  31% |       68 |       97 |          |         45% |        0 |
| salzburg-history-monday            |    2 | pass   |       92 |  95.3 |    +3.0 |       4.33 |        8.0 |    0.56 |      18% |  19% |       60 |       73 |          |         59% |        0 |
| salzburg-food-offbeat              |    2 | pass   |       27 |  46.3 |    -0.8 |       3.85 |        3.0 |    0.83 |      92% |   0% |       21 |       22 |          |         17% |        0 |
| salzburg-pins                      |    3 | pass   |      135 |  96.3 |    +1.0 |       3.01 |        7.7 |    0.78 |      41% |  13% |       92 |      129 |          |         56% |        0 |
| munich-first-timer-weekend         |    2 | pass   |      124 |  84.5 |       0 |       3.84 |        8.0 |    0.69 |       5% |  25% |       77 |       89 |          |         50% |        0 |
| munich-history-monday              |    2 | pass   |      141 | 119.3 |    +2.8 |       5.42 |        8.0 |    0.75 |       5% |  25% |       82 |       84 |          |         50% |        0 |
| munich-food-offbeat                |    2 | pass   |       54 |  46.3 |   +10.8 |       4.20 |        2.5 |    0.83 |      73% |   0% |       33 |       42 |          |         36% |        0 |
| munich-pins                        |    3 | pass   |      158 |  99.0 |    -2.0 |       3.67 |        6.0 |    0.88 |      26% |  39% |       66 |       87 |          |         48% |        0 |
| new-york-first-timer-weekend       |    2 | pass   |      140 |  71.8 |    -1.5 |       3.26 |        8.0 |    0.75 |      18% |  19% |       85 |       87 |          |         41% |        0 |
| new-york-history-monday            |    2 | pass   |      155 |  92.0 |    +1.8 |       4.18 |        8.0 |    0.69 |      14% |  19% |      119 |      122 |          |         73% |        0 |
| new-york-food-offbeat              |    2 | pass   |       75 |  42.3 |   -11.0 |       4.22 |        2.0 |    0.83 |     100% |   0% |       14 |       17 |          |         20% |        0 |
| new-york-pins                      |    3 | pass   |      214 | 117.3 |    -0.5 |       3.55 |        8.0 |    0.79 |      15% |  17% |       96 |      115 |          |         42% |        1 |
