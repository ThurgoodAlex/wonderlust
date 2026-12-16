# Eval results

Run 2026-12-16T01:57:19.734Z at `2fd94d6-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 44/44 cases pass.** Slowest solve 673 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.11  |
| Visits per day                                 | 6.9   |
| Variety (distinct categories ÷ visits per day) | 0.73  |
| Off-the-beaten-path ratio                      | 26%   |
| Visits with paid entry (tagged or by category) | 20%   |
| Walking minutes per day                        | 68    |
| Stops on assumed hours                         | 48%   |

| Case                         | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Assumed hrs | Warnings |
| ---------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | ----------: | -------: |
| first-timer-weekend          |    2 | pass   |      142 |  87.8 |       0 |       3.99 |        8.0 |    0.69 |       9% |  38% |       71 |       84 |         55% |        0 |
| history-3d                   |    3 | pass   |      207 | 159.0 |       0 |       4.82 |        8.0 |    0.71 |      12% |  17% |       62 |       82 |         61% |        0 |
| museums-monday               |    1 | pass   |       59 |  51.5 |       0 |       5.15 |        7.0 |    0.71 |       0% |  14% |       87 |       87 |         40% |        0 |
| museums-tuesday              |    1 | pass   |       58 |  54.3 |       0 |       4.93 |        8.0 |    0.50 |       0% |  38% |       96 |       96 |         55% |        0 |
| art-relaxed                  |    2 | pass   |       56 |  43.8 |       0 |       3.37 |        3.5 |    0.71 |      31% |  14% |       41 |       44 |         38% |        0 |
| views-and-parks              |    2 | pass   |      114 | 103.8 |       0 |       4.72 |        8.0 |    0.63 |       9% |  38% |       68 |       77 |         55% |        0 |
| bookish-offbeat              |    2 | pass   |      130 |  70.8 |       0 |       3.22 |        8.0 |    0.50 |     100% |   0% |       55 |       60 |          0% |        0 |
| cafe-hopper                  |    3 | pass   |       45 |  39.0 |       0 |       3.25 |        1.0 |    1.00 |     100% |   0% |       10 |       14 |          0% |        0 |
| foodie                       |    2 | pass   |      107 | 111.8 |       0 |       5.08 |        8.0 |    0.69 |      18% |  25% |      100 |      113 |         59% |        0 |
| nightlife-friday             |    1 | pass   |       50 |  58.8 |       0 |       4.52 |       10.0 |    0.60 |       0% |  20% |      106 |      106 |         54% |        0 |
| offbeat-explorer             |    3 | pass   |      198 |  68.8 |       0 |       2.08 |        8.0 |    0.63 |      55% |   8% |       67 |      105 |         58% |        0 |
| packed-5d                    |    5 | pass   |      673 | 289.0 |       0 |       4.45 |       10.0 |    0.64 |      11% |  24% |       80 |      124 |         63% |        0 |
| relaxed-5d                   |    5 | pass   |      108 | 116.5 |       0 |       3.76 |        3.2 |    0.90 |      39% |  31% |       34 |       54 |         48% |        0 |
| week-long                    |    7 | pass   |      625 | 327.8 |       0 |       4.26 |        8.0 |    0.71 |      18% |  30% |       68 |       98 |         56% |        0 |
| sunday-only                  |    1 | pass   |       65 |  50.8 |       0 |       4.61 |        8.0 |    0.75 |       0% |  38% |       85 |       85 |         64% |        0 |
| sparse-markets               |    2 | pass   |      108 |  88.5 |       0 |       4.02 |        8.0 |    0.69 |      18% |  31% |       94 |      111 |         64% |        0 |
| sparse-vinyl                 |    1 | pass   |       31 |  15.8 |       0 |       2.25 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |         14% |        0 |
| defaults-3d                  |    3 | pass   |      186 | 120.3 |       0 |       3.64 |        8.0 |    0.71 |      12% |  25% |       80 |       96 |         48% |        0 |
| classic-pins                 |    3 | pass   |      168 | 146.3 |       0 |       4.43 |        8.0 |    0.75 |       9% |  17% |       74 |       96 |         61% |        0 |
| must-see-picks               |    3 | pass   |      151 | 118.5 |         |       3.59 |        8.0 |    0.71 |      12% |  25% |       75 |       87 |         58% |        0 |
| many-pins-one-day            |    2 | pass   |      120 |  95.5 |       0 |       4.15 |        9.0 |    0.66 |       9% |  22% |       85 |       95 |         70% |        0 |
| pin-closed-church            |    1 | pass   |       57 |  52.8 |       0 |       4.80 |        8.0 |    0.63 |       0% |  25% |       97 |       97 |         45% |        1 |
| exclude-landmarks            |    2 | pass   |      128 | 106.0 |       0 |       4.82 |        8.0 |    0.75 |       9% |  13% |       54 |       56 |         73% |        0 |
| independent-food             |    1 | pass   |       37 |  39.0 |       0 |       5.57 |        4.0 |    1.00 |      14% |   0% |       48 |       48 |         57% |        0 |
| every-interest               |    3 | pass   |      196 | 148.0 |       0 |       4.48 |        8.0 |    0.79 |      12% |  25% |       76 |       95 |         61% |        0 |
| budget-free-3d               |    3 | pass   |      194 | 115.3 |       0 |       3.49 |        8.0 |    0.88 |      12% |  13% |      101 |      118 |         58% |        0 |
| budget-free-museums          |    3 | pass   |      176 | 156.8 |       0 |       4.75 |        8.0 |    0.71 |      12% |   4% |       83 |       98 |         64% |        0 |
| budget-splurge-3d            |    3 | pass   |      181 | 126.5 |       0 |       3.83 |        8.0 |    0.75 |      12% |  46% |       60 |       84 |         48% |        0 |
| vienna-first-timer-weekend   |    2 | pass   |       87 |  86.5 |       0 |       3.93 |        8.0 |    0.75 |       5% |  31% |       67 |       72 |         45% |        0 |
| vienna-history-monday        |    2 | pass   |      114 | 125.8 |       0 |       5.72 |        8.0 |    0.75 |       5% |  19% |       67 |       69 |         55% |        0 |
| vienna-food-offbeat          |    2 | pass   |       33 |  42.5 |       0 |       4.25 |        2.0 |    0.83 |      90% |   0% |       31 |       36 |         10% |        0 |
| vienna-pins                  |    3 | pass   |      110 |  98.3 |       0 |       4.27 |        5.7 |    0.88 |       9% |  35% |       45 |       75 |         48% |        0 |
| salzburg-first-timer-weekend |    2 | pass   |       65 |  72.0 |       0 |       3.27 |        8.0 |    0.81 |      14% |  31% |       58 |       75 |         55% |        0 |
| salzburg-history-monday      |    2 | pass   |       62 |  90.8 |       0 |       4.32 |        7.5 |    0.53 |      19% |  33% |       73 |       97 |         62% |        0 |
| salzburg-food-offbeat        |    2 | pass   |       24 |  47.0 |       0 |       3.62 |        3.5 |    0.83 |     100% |   0% |       32 |       32 |         31% |        0 |
| salzburg-pins                |    3 | pass   |       90 |  94.0 |       0 |       2.94 |        7.7 |    0.78 |      41% |  26% |       64 |      105 |         56% |        0 |
| munich-first-timer-weekend   |    2 | pass   |       91 |  78.3 |       0 |       3.56 |        8.0 |    0.75 |       5% |   6% |       88 |      108 |         55% |        0 |
| munich-history-monday        |    2 | pass   |      101 | 114.5 |       0 |       5.20 |        8.0 |    0.75 |       5% |  13% |       71 |       75 |         59% |        0 |
| munich-food-offbeat          |    2 | pass   |       28 |  35.5 |       0 |       4.44 |        1.5 |    1.00 |      75% |   0% |       30 |       35 |         13% |        0 |
| munich-pins                  |    3 | pass   |      128 |  95.3 |       0 |       4.14 |        5.7 |    0.88 |      13% |  35% |       39 |       60 |         52% |        0 |
| new-york-first-timer-weekend |    2 | pass   |      117 |  61.0 |       0 |       2.90 |        7.5 |    0.67 |      10% |  27% |       98 |      100 |         48% |        0 |
| new-york-history-monday      |    2 | pass   |      125 |  92.8 |       0 |       4.22 |        8.0 |    0.63 |       9% |  25% |      113 |      113 |         59% |        0 |
| new-york-food-offbeat        |    2 | pass   |       75 |  53.3 |       0 |       4.44 |        3.0 |    0.67 |     100% |   0% |       22 |       28 |         25% |        0 |
| new-york-pins                |    3 | pass   |      149 | 116.3 |       0 |       3.52 |        8.0 |    0.79 |      15% |  13% |       96 |      129 |         36% |        1 |
