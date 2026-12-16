# Eval results

Run 2026-12-15T07:05:20.150Z at `df07a8d-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 43/43 cases pass.** Slowest solve 454 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.23  |
| Visits per day                                 | 6.8   |
| Variety (distinct categories ÷ visits per day) | 0.69  |
| Off-the-beaten-path ratio                      | 24%   |
| Visits with paid entry (tagged or by category) | 14%   |
| Walking minutes per day                        | 52    |
| Stops on assumed hours                         | 58%   |

| Case                         | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Assumed hrs | Warnings |
| ---------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | ----------: | -------: |
| first-timer-weekend          |    2 | pass   |       85 |  76.5 |       0 |       3.83 |        8.0 |    0.56 |       5% |  19% |       57 |       58 |         75% |        0 |
| history-3d                   |    3 | pass   |      116 | 148.5 |       0 |       4.95 |        8.0 |    0.67 |       3% |  13% |       43 |       51 |         70% |        0 |
| museums-monday               |    1 | pass   |       42 |  42.5 |       0 |       5.31 |        6.0 |    0.83 |       0% |  17% |       64 |       64 |         50% |        0 |
| museums-tuesday              |    1 | pass   |       50 |  42.8 |       0 |       5.34 |        6.0 |    0.83 |       0% |  17% |       62 |       62 |         50% |        0 |
| art-relaxed                  |    2 | pass   |       42 |  51.0 |       0 |       3.92 |        5.0 |    0.70 |       8% |  20% |       44 |       44 |         54% |        0 |
| views-and-parks              |    2 | pass   |       82 |  96.0 |       0 |       4.80 |        8.0 |    0.56 |      10% |  38% |       53 |       59 |         65% |        0 |
| bookish-offbeat              |    2 | pass   |      101 |  62.8 |       0 |       3.49 |        8.0 |    0.50 |     100% |   0% |       45 |       57 |          0% |        0 |
| cafe-hopper                  |    3 | pass   |       49 |  42.0 |       0 |       2.80 |        4.0 |    0.25 |     100% |   0% |       14 |       22 |          0% |        0 |
| foodie                       |    2 | pass   |       73 |  98.5 |       0 |       4.92 |        8.0 |    0.63 |      10% |  19% |       59 |       60 |         60% |        0 |
| nightlife-friday             |    1 | pass   |       64 |  57.0 |       0 |       4.75 |       10.0 |    0.70 |       8% |   0% |       71 |       71 |         50% |        0 |
| offbeat-explorer             |    3 | pass   |      140 |  62.0 |       0 |       2.30 |        8.0 |    0.71 |      56% |   4% |       54 |       80 |         59% |        0 |
| packed-5d                    |    5 | pass   |      450 | 270.0 |       0 |       4.66 |        9.6 |    0.66 |       7% |  19% |       63 |      101 |         72% |        0 |
| relaxed-5d                   |    5 | pass   |       88 | 130.3 |       0 |       4.34 |        4.8 |    0.88 |      20% |  25% |       29 |       53 |         67% |        0 |
| week-long                    |    7 | pass   |      454 | 282.5 |       0 |       4.22 |        7.6 |    0.64 |      10% |  19% |       43 |       58 |         69% |        0 |
| sunday-only                  |    1 | pass   |       39 |  36.0 |       0 |       4.50 |        6.0 |    0.67 |      25% |  17% |       71 |       71 |         63% |        0 |
| sparse-markets               |    2 | pass   |       86 |  70.8 |       0 |       3.93 |        7.0 |    0.64 |      17% |  36% |       64 |       65 |         61% |        0 |
| sparse-vinyl                 |    1 | pass   |       33 |  14.5 |       0 |       2.42 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |         33% |        0 |
| defaults-3d                  |    3 | pass   |      138 | 110.3 |       0 |       3.67 |        8.0 |    0.71 |       3% |  17% |       48 |       55 |         63% |        0 |
| classic-pins                 |    3 | pass   |      117 | 134.8 |       0 |       4.49 |        8.0 |    0.67 |       3% |  17% |       64 |       76 |         67% |        0 |
| many-pins-one-day            |    2 | pass   |       84 |  92.3 |       0 |       4.39 |        9.0 |    0.72 |       5% |  22% |       80 |       95 |         71% |        0 |
| pin-always-closed            |    1 | pass   |       41 |  43.3 |       0 |       4.81 |        7.0 |    0.71 |       0% |   0% |       63 |       63 |         56% |        1 |
| exclude-landmarks            |    2 | pass   |       75 | 101.5 |       0 |       5.08 |        8.0 |    0.81 |       5% |  13% |       47 |       48 |         75% |        0 |
| independent-food             |    1 | pass   |       32 |  41.5 |       0 |       5.93 |        5.0 |    0.80 |       0% |   0% |       48 |       48 |         57% |        0 |
| every-interest               |    3 | pass   |      142 | 132.5 |       0 |       4.42 |        8.0 |    0.71 |       7% |  21% |       53 |       76 |         67% |        0 |
| budget-free-3d               |    3 | pass   |      132 | 103.8 |       0 |       3.71 |        7.7 |    0.74 |       7% |   9% |       70 |       86 |         75% |        0 |
| budget-free-museums          |    3 | pass   |      131 | 149.8 |       0 |       4.99 |        8.0 |    0.71 |      10% |   0% |       57 |       63 |         67% |        0 |
| budget-splurge-3d            |    3 | pass   |      122 | 111.3 |       0 |       3.84 |        7.7 |    0.74 |       7% |  35% |       41 |       47 |         59% |        0 |
| vienna-first-timer-weekend   |    2 | pass   |       73 |  76.3 |         |       4.01 |        8.0 |    0.88 |       5% |  19% |       50 |       53 |         58% |        0 |
| vienna-history-monday        |    2 | pass   |       78 | 110.3 |         |       5.51 |        8.0 |    0.69 |       5% |  13% |       58 |       58 |         75% |        0 |
| vienna-food-offbeat          |    2 | pass   |       39 |  45.5 |         |       4.55 |        3.0 |    0.67 |     100% |   0% |       32 |       36 |         50% |        0 |
| vienna-pins                  |    3 | pass   |      100 |  83.8 |         |       4.41 |        5.3 |    0.91 |       5% |  31% |       30 |       47 |         63% |        0 |
| salzburg-first-timer-weekend |    2 | pass   |       40 |  61.0 |         |       3.59 |        6.5 |    0.92 |      18% |  31% |       34 |       36 |         65% |        0 |
| salzburg-history-monday      |    2 | pass   |       40 |  76.8 |         |       4.51 |        6.5 |    0.57 |      18% |  15% |       49 |       55 |         82% |        0 |
| salzburg-food-offbeat        |    2 | pass   |       18 |  44.0 |         |       3.67 |        4.0 |    0.63 |     100% |   0% |       43 |       63 |         33% |        0 |
| salzburg-pins                |    3 | pass   |       51 |  82.5 |         |       3.06 |        7.0 |    0.88 |      44% |  10% |       60 |      106 |         70% |        0 |
| munich-first-timer-weekend   |    2 | pass   |       55 |  73.3 |         |       3.86 |        7.5 |    0.80 |       0% |   7% |       67 |       94 |         63% |        0 |
| munich-history-monday        |    2 | pass   |       69 | 105.5 |         |       5.28 |        8.0 |    0.69 |       0% |   0% |       64 |       78 |         80% |        0 |
| munich-food-offbeat          |    2 | pass   |       35 |  40.0 |         |       3.64 |        4.0 |    0.50 |      82% |   0% |       41 |       52 |          9% |        0 |
| munich-pins                  |    3 | pass   |       70 |  85.5 |         |       4.07 |        5.7 |    0.83 |      14% |  35% |       27 |       49 |         62% |        0 |
| new-york-first-timer-weekend |    2 | pass   |       82 |  54.8 |         |       3.22 |        6.5 |    0.70 |       0% |   8% |       75 |       76 |         53% |        0 |
| new-york-history-monday      |    2 | pass   |      103 |  84.0 |         |       4.42 |        7.5 |    0.60 |       5% |  13% |       83 |      103 |         84% |        0 |
| new-york-food-offbeat        |    2 | pass   |       84 |  48.8 |         |       4.43 |        3.5 |    0.58 |     100% |   0% |       20 |       24 |         18% |        0 |
| new-york-pins                |    3 | pass   |      115 | 101.5 |         |       3.76 |        7.3 |    0.73 |      15% |   9% |       72 |       96 |         70% |        0 |
