# Eval results

Run 2026-12-16T01:12:56.940Z at `46f08b6-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 43/43 cases pass.** Slowest solve 366 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.22  |
| Visits per day                                 | 6.8   |
| Variety (distinct categories ÷ visits per day) | 0.69  |
| Off-the-beaten-path ratio                      | 24%   |
| Visits with paid entry (tagged or by category) | 13%   |
| Walking minutes per day                        | 53    |
| Stops on assumed hours                         | 59%   |

| Case                         | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Assumed hrs | Warnings |
| ---------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | ----------: | -------: |
| first-timer-weekend          |    2 | pass   |       88 |  76.5 |       0 |       3.83 |        8.0 |    0.56 |       5% |  19% |       57 |       58 |         75% |        0 |
| history-3d                   |    3 | pass   |      115 | 148.5 |       0 |       4.95 |        8.0 |    0.67 |       3% |  13% |       43 |       51 |         70% |        0 |
| museums-monday               |    1 | pass   |       41 |  42.5 |       0 |       5.31 |        6.0 |    0.83 |       0% |  17% |       64 |       64 |         50% |        0 |
| museums-tuesday              |    1 | pass   |       40 |  42.8 |       0 |       5.34 |        6.0 |    0.83 |       0% |  17% |       62 |       62 |         50% |        0 |
| art-relaxed                  |    2 | pass   |       35 |  51.0 |       0 |       3.92 |        5.0 |    0.70 |       8% |  20% |       44 |       44 |         54% |        0 |
| views-and-parks              |    2 | pass   |       67 |  96.0 |       0 |       4.80 |        8.0 |    0.56 |      10% |  38% |       53 |       59 |         65% |        0 |
| bookish-offbeat              |    2 | pass   |       84 |  62.8 |       0 |       3.49 |        8.0 |    0.50 |     100% |   0% |       45 |       57 |          0% |        0 |
| cafe-hopper                  |    3 | pass   |       41 |  42.0 |       0 |       2.80 |        4.0 |    0.25 |     100% |   0% |       14 |       22 |          0% |        0 |
| foodie                       |    2 | pass   |       60 |  98.5 |       0 |       4.92 |        8.0 |    0.63 |      10% |  19% |       59 |       60 |         60% |        0 |
| nightlife-friday             |    1 | pass   |       41 |  56.8 |    -2.5 |       4.73 |       10.0 |    0.70 |       8% |  20% |       91 |       91 |         67% |        0 |
| offbeat-explorer             |    3 | pass   |       90 |  62.0 |       0 |       2.30 |        8.0 |    0.71 |      56% |   4% |       54 |       80 |         59% |        0 |
| packed-5d                    |    5 | pass   |      337 | 270.0 |       0 |       4.66 |        9.6 |    0.66 |       7% |  19% |       63 |      101 |         72% |        0 |
| relaxed-5d                   |    5 | pass   |       74 | 130.3 |       0 |       4.34 |        4.8 |    0.88 |      20% |  25% |       29 |       53 |         67% |        0 |
| week-long                    |    7 | pass   |      366 | 282.5 |       0 |       4.22 |        7.6 |    0.64 |      10% |  19% |       43 |       58 |         69% |        0 |
| sunday-only                  |    1 | pass   |       30 |  36.0 |       0 |       4.50 |        6.0 |    0.67 |      25% |  17% |       71 |       71 |         63% |        0 |
| sparse-markets               |    2 | pass   |       60 |  70.8 |       0 |       3.93 |        7.0 |    0.64 |      17% |  36% |       64 |       65 |         61% |        0 |
| sparse-vinyl                 |    1 | pass   |       24 |  14.5 |       0 |       2.42 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |         33% |        0 |
| defaults-3d                  |    3 | pass   |      114 | 110.3 |       0 |       3.67 |        8.0 |    0.71 |       3% |  17% |       48 |       55 |         63% |        0 |
| classic-pins                 |    3 | pass   |      115 | 134.8 |       0 |       4.49 |        8.0 |    0.67 |       3% |  17% |       64 |       76 |         67% |        0 |
| many-pins-one-day            |    2 | pass   |       77 |  92.3 |       0 |       4.39 |        9.0 |    0.72 |       5% |  22% |       80 |       95 |         71% |        0 |
| pin-always-closed            |    1 | pass   |       38 |  43.3 |       0 |       4.81 |        7.0 |    0.71 |       0% |   0% |       63 |       63 |         56% |        1 |
| exclude-landmarks            |    2 | pass   |       73 | 101.5 |       0 |       5.08 |        8.0 |    0.81 |       5% |  13% |       47 |       48 |         75% |        0 |
| independent-food             |    1 | pass   |       29 |  41.5 |       0 |       5.93 |        5.0 |    0.80 |       0% |   0% |       48 |       48 |         57% |        0 |
| every-interest               |    3 | pass   |      143 | 132.5 |       0 |       4.42 |        8.0 |    0.71 |       7% |  21% |       54 |       76 |         67% |        0 |
| budget-free-3d               |    3 | pass   |      130 | 105.0 |       0 |       3.75 |        7.7 |    0.78 |       7% |   9% |       76 |      102 |         75% |        0 |
| budget-free-museums          |    3 | pass   |      124 | 149.8 |       0 |       4.99 |        8.0 |    0.71 |      10% |   0% |       57 |       63 |         67% |        0 |
| budget-splurge-3d            |    3 | pass   |      119 | 111.3 |       0 |       3.84 |        7.7 |    0.74 |       7% |  35% |       41 |       47 |         59% |        0 |
| vienna-first-timer-weekend   |    2 | pass   |       70 |  74.0 |       0 |       3.89 |        8.0 |    0.81 |       5% |  19% |       54 |       61 |         58% |        0 |
| vienna-history-monday        |    2 | pass   |       73 | 108.8 |       0 |       5.44 |        8.0 |    0.69 |       5% |  13% |       55 |       58 |         75% |        0 |
| vienna-food-offbeat          |    2 | pass   |       39 |  45.5 |       0 |       4.55 |        3.0 |    0.67 |     100% |   0% |       32 |       36 |         50% |        0 |
| vienna-pins                  |    3 | pass   |       87 |  83.3 |    -1.8 |       4.16 |        5.3 |    0.91 |      10% |  19% |       43 |       67 |         70% |        0 |
| salzburg-first-timer-weekend |    2 | pass   |       39 |  61.0 |       0 |       3.59 |        6.5 |    0.92 |      18% |  31% |       34 |       36 |         65% |        0 |
| salzburg-history-monday      |    2 | pass   |       36 |  76.8 |       0 |       4.51 |        6.5 |    0.57 |      18% |  15% |       49 |       55 |         82% |        0 |
| salzburg-food-offbeat        |    2 | pass   |       17 |  44.0 |       0 |       3.67 |        4.0 |    0.63 |     100% |   0% |       43 |       63 |         33% |        0 |
| salzburg-pins                |    3 | pass   |       53 |  82.5 |       0 |       3.06 |        7.0 |    0.88 |      44% |  10% |       60 |      106 |         70% |        0 |
| munich-first-timer-weekend   |    2 | pass   |       57 |  72.8 |       0 |       3.83 |        7.5 |    0.74 |       0% |   7% |       70 |       94 |         63% |        0 |
| munich-history-monday        |    2 | pass   |       68 | 105.5 |       0 |       5.28 |        8.0 |    0.63 |       0% |   0% |       59 |       78 |         80% |        0 |
| munich-food-offbeat          |    2 | pass   |       30 |  40.0 |       0 |       3.64 |        4.0 |    0.50 |      82% |   0% |       41 |       52 |          9% |        0 |
| munich-pins                  |    3 | pass   |       77 |  85.8 |       0 |       4.08 |        5.7 |    0.88 |      10% |  24% |       32 |       57 |         67% |        0 |
| new-york-first-timer-weekend |    2 | pass   |       80 |  54.8 |       0 |       3.22 |        6.5 |    0.70 |       0% |   8% |       75 |       76 |         53% |        0 |
| new-york-history-monday      |    2 | pass   |       88 |  84.0 |       0 |       4.42 |        7.5 |    0.60 |       5% |  13% |       83 |      103 |         84% |        0 |
| new-york-food-offbeat        |    2 | pass   |       63 |  48.8 |       0 |       4.43 |        3.5 |    0.58 |     100% |   0% |       20 |       24 |         18% |        0 |
| new-york-pins                |    3 | pass   |       94 | 102.5 |       0 |       3.80 |        7.3 |    0.78 |      15% |   9% |       73 |       96 |         70% |        0 |
