# Eval results

Run 2026-12-16T02:13:34.097Z at `16afd02-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 49/49 cases pass.** Slowest solve 712 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.16  |
| Visits per day                                 | 6.8   |
| Variety (distinct categories ÷ visits per day) | 0.76  |
| Off-the-beaten-path ratio                      | 24%   |
| Visits with paid entry (tagged or by category) | 21%   |
| Walking minutes per day                        | 71    |
| Stops on assumed hours                         | 49%   |

| Case                         | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Assumed hrs | Warnings |
| ---------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | ----------: | -------: |
| first-timer-weekend          |    2 | pass   |      244 |  87.5 |       0 |       3.98 |        8.0 |    0.69 |       9% |  38% |       70 |       75 |         55% |        0 |
| history-3d                   |    3 | pass   |      221 | 159.5 |       0 |       4.83 |        8.0 |    0.79 |       9% |  25% |       86 |      112 |         64% |        0 |
| museums-monday               |    1 | pass   |       67 |  55.0 |       0 |       5.00 |        8.0 |    0.75 |       0% |  25% |       97 |       97 |         55% |        0 |
| museums-tuesday              |    1 | pass   |       69 |  54.3 |       0 |       4.93 |        8.0 |    0.50 |       0% |  38% |       96 |       96 |         55% |        0 |
| art-relaxed                  |    2 | pass   |       86 |  43.8 |       0 |       3.37 |        3.5 |    0.71 |      31% |  14% |       41 |       44 |         38% |        0 |
| views-and-parks              |    2 | pass   |      212 | 103.3 |       0 |       4.69 |        8.0 |    0.63 |       9% |  25% |       74 |       77 |         59% |        0 |
| bookish-offbeat              |    2 | pass   |      130 |  69.8 |       0 |       3.17 |        8.0 |    0.44 |      91% |   0% |       56 |       59 |          9% |        0 |
| cafe-hopper                  |    3 | pass   |       62 |  39.0 |       0 |       3.25 |        1.0 |    1.00 |     100% |   0% |       10 |       14 |          0% |        0 |
| foodie                       |    2 | pass   |      134 | 112.3 |       0 |       5.10 |        8.0 |    0.69 |      14% |  25% |      100 |      113 |         55% |        0 |
| nightlife-friday             |    1 | pass   |       71 |  63.8 |       0 |       4.90 |       10.0 |    0.80 |       0% |  30% |      139 |      139 |         54% |        0 |
| offbeat-explorer             |    3 | pass   |      230 |  69.5 |       0 |       2.11 |        8.0 |    0.67 |      58% |   4% |       82 |      116 |         55% |        0 |
| packed-5d                    |    5 | pass   |      712 | 289.0 |       0 |       4.45 |       10.0 |    0.64 |      14% |  26% |       62 |       72 |         60% |        0 |
| relaxed-5d                   |    5 | pass   |      126 | 116.5 |       0 |       3.76 |        3.2 |    0.90 |      39% |  31% |       34 |       54 |         48% |        0 |
| week-long                    |    7 | pass   |      614 | 321.3 |       0 |       4.17 |        8.0 |    0.73 |      18% |  20% |       69 |      101 |         58% |        0 |
| sunday-only                  |    1 | pass   |       58 |  51.8 |       0 |       4.70 |        8.0 |    0.75 |       9% |  50% |       91 |       91 |         64% |        0 |
| sparse-markets               |    2 | pass   |      102 |  90.3 |       0 |       4.10 |        8.0 |    0.75 |      18% |  31% |      110 |      129 |         55% |        0 |
| sparse-vinyl                 |    1 | pass   |       29 |  15.8 |       0 |       2.25 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |         14% |        0 |
| defaults-3d                  |    3 | pass   |      217 | 118.0 |       0 |       3.58 |        8.0 |    0.75 |      12% |  25% |       73 |       94 |         55% |        0 |
| classic-pins                 |    3 | pass   |      203 | 146.5 |       0 |       4.44 |        8.0 |    0.75 |       9% |  17% |       72 |      102 |         61% |        0 |
| must-see-picks               |    3 | pass   |      178 | 121.0 |       0 |       3.67 |        8.0 |    0.75 |      12% |  29% |       75 |       95 |         58% |        0 |
| many-pins-one-day            |    2 | pass   |      126 |  97.5 |       0 |       4.24 |        9.0 |    0.66 |       9% |  22% |      103 |      111 |         70% |        0 |
| pin-closed-church            |    1 | pass   |       58 |  52.8 |       0 |       4.80 |        8.0 |    0.63 |       0% |  25% |       97 |       97 |         45% |        1 |
| exclude-landmarks            |    2 | pass   |      132 | 106.3 |       0 |       4.83 |        8.0 |    0.75 |       9% |  13% |       64 |       70 |         68% |        0 |
| independent-food             |    1 | pass   |       30 |  39.0 |       0 |       5.57 |        4.0 |    1.00 |      14% |   0% |       48 |       48 |         57% |        0 |
| every-interest               |    3 | pass   |      171 | 145.5 |       0 |       4.41 |        8.0 |    0.83 |      15% |  25% |       92 |      125 |         58% |        0 |
| budget-free-3d               |    3 | pass   |      213 | 117.5 |       0 |       3.56 |        8.0 |    0.92 |       9% |  13% |       87 |      122 |         58% |        0 |
| budget-free-museums          |    3 | pass   |      199 | 156.0 |       0 |       4.73 |        8.0 |    0.75 |       9% |   4% |      105 |      141 |         67% |        0 |
| budget-splurge-3d            |    3 | pass   |      242 | 123.5 |       0 |       3.74 |        8.0 |    0.63 |      12% |  42% |       81 |      113 |         48% |        0 |
| route-prague-early-train-out |    3 | pass   |      156 |  97.8 |       0 |       4.44 |        5.3 |    0.75 |       9% |  31% |       41 |       69 |         68% |        0 |
| route-vienna-early-train-in  |    3 | pass   |       96 |  88.5 |       0 |       4.42 |        4.7 |    0.96 |      10% |  36% |       55 |       90 |         40% |        0 |
| route-vienna-late-train-in   |    2 | pass   |       84 |  55.5 |       0 |       5.05 |        4.0 |    0.88 |       0% |  50% |       37 |       73 |         45% |        0 |
| route-salzburg-short-trains  |    3 | pass   |       21 |  72.5 |       0 |       4.26 |        4.0 |    0.78 |      18% |   8% |       25 |       34 |         53% |        0 |
| route-munich-afternoon-in    |    3 | pass   |      165 | 126.3 |       0 |       3.95 |        8.3 |    0.80 |       6% |   8% |      103 |      165 |         53% |        0 |
| vienna-first-timer-weekend   |    2 | pass   |      105 |  88.8 |       0 |       4.03 |        8.0 |    0.81 |       5% |  25% |       76 |       83 |         50% |        0 |
| vienna-history-monday        |    2 | pass   |      115 | 124.3 |       0 |       5.65 |        8.0 |    0.81 |       5% |  19% |       72 |       81 |         59% |        0 |
| vienna-food-offbeat          |    2 | pass   |       55 |  42.5 |       0 |       4.25 |        2.0 |    0.83 |      90% |   0% |       31 |       36 |         10% |        0 |
| vienna-pins                  |    3 | pass   |      145 |  99.8 |       0 |       4.34 |        5.7 |    0.83 |       9% |  41% |       50 |       78 |         52% |        0 |
| salzburg-first-timer-weekend |    2 | pass   |       74 |  70.0 |       0 |       3.18 |        8.0 |    0.88 |      23% |  31% |       59 |       78 |         55% |        0 |
| salzburg-history-monday      |    2 | pass   |       80 |  99.0 |       0 |       4.50 |        8.0 |    0.56 |      18% |  31% |       78 |      105 |         64% |        0 |
| salzburg-food-offbeat        |    2 | pass   |       31 |  47.0 |       0 |       3.62 |        3.5 |    0.83 |     100% |   0% |       32 |       32 |         31% |        0 |
| salzburg-pins                |    3 | pass   |      101 |  94.3 |       0 |       2.95 |        7.7 |    0.74 |      41% |  22% |       77 |      105 |         53% |        0 |
| munich-first-timer-weekend   |    2 | pass   |       95 |  82.0 |       0 |       3.73 |        8.0 |    0.81 |       5% |  13% |       98 |      118 |         50% |        0 |
| munich-history-monday        |    2 | pass   |      124 | 115.0 |       0 |       5.23 |        8.0 |    0.75 |       5% |  19% |       78 |       89 |         59% |        0 |
| munich-food-offbeat          |    2 | pass   |       32 |  35.5 |       0 |       4.44 |        1.5 |    1.00 |      75% |   0% |       30 |       35 |         13% |        0 |
| munich-pins                  |    3 | pass   |      138 |  95.8 |       0 |       4.16 |        5.7 |    0.92 |      13% |  35% |       44 |       69 |         52% |        0 |
| new-york-first-timer-weekend |    2 | pass   |      135 |  69.5 |       0 |       3.31 |        7.5 |    0.73 |      10% |  20% |      108 |      110 |         29% |        0 |
| new-york-history-monday      |    2 | pass   |      102 |  90.8 |       0 |       4.13 |        8.0 |    0.63 |      14% |  19% |      110 |      111 |         64% |        0 |
| new-york-food-offbeat        |    2 | pass   |       67 |  53.3 |       0 |       4.44 |        3.0 |    0.67 |     100% |   0% |       22 |       28 |         25% |        0 |
| new-york-pins                |    3 | pass   |      174 | 116.3 |       0 |       3.52 |        8.0 |    0.83 |      15% |  13% |      112 |      144 |         39% |        1 |
