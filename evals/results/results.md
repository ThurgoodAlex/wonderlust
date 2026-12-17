# Eval results

Run 2026-12-17T00:49:05.172Z at `631afc7-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 53/53 cases pass.** Slowest solve 645 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.14  |
| Visits per day                                 | 6.6   |
| Variety (distinct categories ÷ visits per day) | 0.75  |
| Off-the-beaten-path ratio                      | 24%   |
| Visits with paid entry (tagged or by category) | 22%   |
| Walking minutes per day                        | 73    |
| Stops on assumed hours                         | 49%   |

| Case                               | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Home/day | Assumed hrs | Warnings |
| ---------------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | -------: | ----------: | -------: |
| first-timer-weekend                |    2 | pass   |      141 |  84.0 |       0 |       3.82 |        8.0 |    0.69 |       9% |  38% |       72 |       93 |          |         59% |        0 |
| history-3d                         |    3 | pass   |      216 | 162.8 |       0 |       4.93 |        8.0 |    0.67 |      12% |  29% |       92 |      120 |          |         64% |        0 |
| museums-monday                     |    1 | pass   |       52 |  50.3 |       0 |       5.03 |        7.0 |    0.57 |       0% |  43% |       95 |       95 |          |         60% |        0 |
| museums-tuesday                    |    1 | pass   |       54 |  50.8 |       0 |       5.08 |        7.0 |    0.57 |       0% |  43% |       95 |       95 |          |         50% |        0 |
| art-relaxed                        |    2 | pass   |       45 |  46.0 |       0 |       3.29 |        4.0 |    0.73 |      29% |  13% |       41 |       45 |          |         50% |        0 |
| views-and-parks                    |    2 | pass   |      107 | 102.8 |       0 |       4.67 |        8.0 |    0.75 |       9% |  31% |       82 |      107 |          |         50% |        0 |
| bookish-offbeat                    |    2 | pass   |      112 |  69.8 |       0 |       3.17 |        8.0 |    0.44 |      91% |   0% |       56 |       59 |          |          9% |        0 |
| cafe-hopper                        |    3 | pass   |       43 |  39.0 |       0 |       3.25 |        1.0 |    1.00 |     100% |   0% |       10 |       14 |          |          0% |        0 |
| foodie                             |    2 | pass   |      110 | 108.0 |       0 |       4.91 |        8.0 |    0.75 |      14% |  31% |       90 |      108 |          |         59% |        0 |
| nightlife-friday                   |    1 | pass   |       66 |  60.3 |       0 |       4.63 |       10.0 |    0.70 |       0% |  30% |      130 |      130 |          |         62% |        0 |
| offbeat-explorer                   |    3 | pass   |      170 |  69.5 |       0 |       2.11 |        8.0 |    0.67 |      58% |   4% |       82 |      116 |          |         55% |        0 |
| packed-5d                          |    5 | pass   |      604 | 283.5 |       0 |       4.36 |       10.0 |    0.66 |      14% |  24% |       95 |      137 |          |         62% |        0 |
| relaxed-5d                         |    5 | pass   |      120 | 116.8 |       0 |       3.77 |        3.2 |    0.78 |      29% |  38% |       41 |       52 |          |         48% |        0 |
| week-long                          |    7 | pass   |      645 | 324.3 |       0 |       4.21 |        8.0 |    0.73 |      18% |  21% |       68 |       98 |          |         61% |        0 |
| sunday-only                        |    1 | pass   |       65 |  52.3 |       0 |       4.75 |        8.0 |    0.75 |       0% |  50% |      125 |      125 |          |         64% |        0 |
| sparse-markets                     |    2 | pass   |      107 |  85.0 |       0 |       3.86 |        8.0 |    0.81 |      18% |  31% |      106 |      119 |          |         64% |        0 |
| sparse-vinyl                       |    1 | pass   |       29 |  15.8 |       0 |       2.25 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |          |         14% |        0 |
| defaults-3d                        |    3 | pass   |      186 | 117.0 |       0 |       3.55 |        8.0 |    0.75 |      12% |  25% |       87 |      113 |          |         58% |        0 |
| classic-pins                       |    3 | pass   |      180 | 142.0 |       0 |       4.30 |        8.0 |    0.71 |       6% |  21% |       72 |       97 |          |         61% |        0 |
| must-see-picks                     |    3 | pass   |      169 | 113.5 |       0 |       3.44 |        8.0 |    0.71 |      12% |  29% |       64 |       75 |          |         64% |        0 |
| many-pins-one-day                  |    2 | pass   |      133 | 102.8 |       0 |       3.95 |       10.0 |    0.70 |       8% |  30% |      125 |      139 |          |         58% |        0 |
| pin-closed-church                  |    1 | pass   |       58 |  51.8 |       0 |       4.70 |        8.0 |    0.63 |       0% |  25% |       86 |       86 |          |         45% |        1 |
| exclude-landmarks                  |    2 | pass   |      113 | 113.0 |       0 |       5.14 |        8.0 |    0.69 |       9% |  19% |      100 |      137 |          |         73% |        0 |
| independent-food                   |    1 | pass   |       37 |  39.0 |       0 |       5.57 |        4.0 |    1.00 |      14% |   0% |       48 |       48 |          |         57% |        0 |
| every-interest                     |    3 | pass   |      201 | 149.3 |       0 |       4.52 |        8.0 |    0.83 |      12% |  29% |      109 |      129 |          |         55% |        0 |
| budget-free-3d                     |    3 | pass   |      191 | 113.3 |       0 |       3.43 |        8.0 |    0.75 |      12% |  17% |       99 |      117 |          |         64% |        0 |
| budget-free-museums                |    3 | pass   |      191 | 152.3 |       0 |       4.61 |        8.0 |    0.54 |      12% |  17% |      104 |      128 |          |         73% |        0 |
| budget-splurge-3d                  |    3 | pass   |      205 | 122.5 |       0 |       3.71 |        8.0 |    0.67 |      12% |  42% |       92 |      113 |          |         52% |        0 |
| route-prague-early-train-out       |    3 | pass   |      158 | 102.8 |       0 |       4.67 |        5.3 |    0.75 |       9% |  31% |       60 |      124 |          |         73% |        0 |
| route-vienna-early-train-in        |    3 | pass   |       89 |  84.5 |       0 |       4.45 |        4.3 |    0.96 |      16% |  31% |       45 |       78 |          |         37% |        0 |
| route-vienna-late-train-in         |    2 | pass   |       81 |  56.0 |       0 |       5.09 |        4.0 |    0.88 |       9% |  38% |       39 |       78 |          |         27% |        0 |
| route-salzburg-short-trains        |    3 | pass   |       22 |  73.3 |       0 |       4.31 |        4.0 |    0.78 |      18% |  17% |       25 |       36 |          |         53% |        0 |
| route-munich-afternoon-in          |    3 | pass   |      141 | 122.3 |       0 |       4.08 |        7.7 |    0.93 |       3% |  13% |      101 |      163 |          |         53% |        0 |
| lodging-prague-vinohrady           |    3 | pass   |      219 | 158.8 |       0 |       4.81 |        8.0 |    0.75 |      12% |  21% |       85 |      105 |       33 |         67% |        0 |
| lodging-salzburg-nonntal-relaxed   |    2 | pass   |       26 |  43.3 |       0 |       3.33 |        3.5 |    0.88 |      23% |  14% |       38 |       44 |       18 |         31% |        0 |
| lodging-vienna-arrival-westbahnhof |    3 | pass   |      131 | 106.8 |       0 |       4.11 |        6.0 |    0.74 |      27% |  33% |       58 |       76 |       25 |         35% |        0 |
| lodging-munich-departure-schwabing |    2 | pass   |       66 |  55.8 |       0 |       5.07 |        4.0 |    0.88 |       0% |  13% |       45 |       90 |       17 |         45% |        0 |
| vienna-first-timer-weekend         |    2 | pass   |      134 |  87.5 |       0 |       3.98 |        8.0 |    0.75 |       5% |  25% |       61 |       61 |          |         41% |        0 |
| vienna-history-monday              |    2 | pass   |      139 | 123.5 |       0 |       5.61 |        8.0 |    0.75 |       5% |  19% |       62 |       64 |          |         55% |        0 |
| vienna-food-offbeat                |    2 | pass   |       40 |  42.5 |       0 |       4.25 |        2.0 |    0.83 |      90% |   0% |       31 |       36 |          |         10% |        0 |
| vienna-pins                        |    3 | pass   |      156 | 105.0 |       0 |       3.89 |        6.0 |    0.88 |      15% |  39% |       68 |      104 |          |         37% |        0 |
| salzburg-first-timer-weekend       |    2 | pass   |       69 |  70.8 |       0 |       3.22 |        8.0 |    0.81 |      23% |  25% |       60 |       74 |          |         55% |        0 |
| salzburg-history-monday            |    2 | pass   |       99 |  98.0 |       0 |       4.45 |        8.0 |    0.63 |      14% |  25% |       66 |       83 |          |         59% |        0 |
| salzburg-food-offbeat              |    2 | pass   |       33 |  47.0 |       0 |       3.62 |        3.5 |    0.83 |     100% |   0% |       32 |       32 |          |         31% |        0 |
| salzburg-pins                      |    3 | pass   |      110 |  97.5 |       0 |       3.05 |        7.7 |    0.74 |      34% |  22% |       91 |      114 |          |         53% |        0 |
| munich-first-timer-weekend         |    2 | pass   |      104 |  79.8 |       0 |       3.63 |        8.0 |    0.81 |       5% |  13% |       95 |      118 |          |         50% |        0 |
| munich-history-monday              |    2 | pass   |      128 | 114.8 |       0 |       5.22 |        8.0 |    0.75 |       5% |  19% |       74 |       88 |          |         59% |        0 |
| munich-food-offbeat                |    2 | pass   |       40 |  35.5 |       0 |       4.44 |        1.5 |    1.00 |      75% |   0% |       30 |       35 |          |         13% |        0 |
| munich-pins                        |    3 | pass   |      142 | 101.3 |       0 |       3.75 |        6.0 |    0.79 |      26% |  44% |       55 |       73 |          |         41% |        0 |
| new-york-first-timer-weekend       |    2 | pass   |      160 |  68.8 |       0 |       3.27 |        7.5 |    0.73 |      10% |  20% |      111 |      113 |          |         33% |        0 |
| new-york-history-monday            |    2 | pass   |      147 |  90.8 |       0 |       4.13 |        8.0 |    0.63 |      14% |  19% |      110 |      111 |          |         64% |        0 |
| new-york-food-offbeat              |    2 | pass   |       92 |  53.3 |       0 |       4.44 |        3.0 |    0.67 |     100% |   0% |       22 |       28 |          |         25% |        0 |
| new-york-pins                      |    3 | pass   |      178 | 113.8 |       0 |       3.45 |        8.0 |    0.83 |      15% |  13% |       94 |       99 |          |         42% |        1 |
