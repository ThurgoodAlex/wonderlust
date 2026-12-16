# Eval results

Run 2026-12-16T01:31:39.702Z at `d6c1e22-dirty` on `prague@v1`, `vienna@v1`, `salzburg@v1`, `munich@v1`, `new-york@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 43/43 cases pass.** Slowest solve 554 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 3.97  |
| Visits per day                                 | 6.2   |
| Variety (distinct categories ÷ visits per day) | 0.72  |
| Off-the-beaten-path ratio                      | 27%   |
| Visits with paid entry (tagged or by category) | 14%   |
| Walking minutes per day                        | 56    |
| Stops on assumed hours                         | 50%   |

| Case                         | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Assumed hrs | Warnings |
| ---------------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | ----------: | -------: |
| first-timer-weekend          |    2 | pass   |      154 |  77.5 |    +1.0 |       3.69 |        7.5 |    0.67 |      10% |  27% |       52 |       65 |         62% |        0 |
| history-3d                   |    3 | pass   |      180 | 147.3 |    -2.8 |       4.60 |        7.7 |    0.65 |       9% |  13% |       51 |       58 |         66% |        0 |
| museums-monday               |    1 | pass   |       47 |  40.3 |    -2.3 |       5.03 |        5.0 |    1.00 |       0% |  20% |       72 |       72 |         38% |        0 |
| museums-tuesday              |    1 | pass   |       45 |  44.3 |    +1.5 |       4.92 |        6.0 |    0.67 |       0% |  17% |       66 |       66 |         44% |        0 |
| art-relaxed                  |    2 | pass   |       51 |  43.8 |    -7.3 |       3.37 |        3.5 |    0.71 |      31% |  14% |       41 |       44 |         38% |        0 |
| views-and-parks              |    2 | pass   |      112 |  98.3 |    +2.8 |       4.47 |        8.0 |    0.50 |      14% |  38% |       59 |       68 |         59% |        0 |
| bookish-offbeat              |    2 | pass   |      105 |  64.5 |    +1.8 |       3.23 |        7.0 |    0.44 |     100% |   0% |       48 |       54 |         15% |        0 |
| cafe-hopper                  |    3 | pass   |       34 |  39.0 |    -3.0 |       3.25 |        1.0 |    1.00 |     100% |   0% |       10 |       14 |          0% |        0 |
| foodie                       |    2 | pass   |      103 |  95.3 |    -3.3 |       5.01 |        6.5 |    0.70 |      16% |  23% |       63 |       66 |         47% |        0 |
| nightlife-friday             |    1 | pass   |       47 |  57.3 |    +0.5 |       4.40 |       10.0 |    0.60 |       0% |  10% |       89 |       89 |         54% |        0 |
| offbeat-explorer             |    3 | pass   |      143 |  59.5 |    -2.5 |       1.92 |        7.3 |    0.59 |      52% |   0% |       46 |       55 |         58% |        0 |
| packed-5d                    |    5 | pass   |      535 | 271.8 |    +1.8 |       4.31 |        9.6 |    0.64 |      11% |  19% |       71 |       99 |         65% |        0 |
| relaxed-5d                   |    5 | pass   |      101 | 116.5 |   -14.3 |       3.76 |        3.2 |    0.90 |      39% |  31% |       34 |       54 |         48% |        0 |
| week-long                    |    7 | pass   |      554 | 281.0 |    +0.8 |       3.96 |        7.1 |    0.66 |      18% |  14% |       53 |       66 |         65% |        0 |
| sunday-only                  |    1 | pass   |       94 |  43.0 |    +7.0 |       4.30 |        7.0 |    0.57 |       0% |  43% |       93 |       93 |         80% |        0 |
| sparse-markets               |    2 | pass   |      111 |  68.8 |    -2.0 |       3.62 |        6.5 |    0.62 |      26% |  38% |       65 |       69 |         53% |        0 |
| sparse-vinyl                 |    1 | pass   |       32 |  15.8 |    +1.0 |       2.25 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |         14% |        0 |
| defaults-3d                  |    3 | pass   |      177 | 109.8 |    -1.5 |       3.43 |        7.7 |    0.69 |       9% |  13% |       55 |       60 |         59% |        0 |
| classic-pins                 |    3 | pass   |      169 | 128.8 |    -6.0 |       4.15 |        7.3 |    0.64 |      10% |  14% |       55 |       63 |         61% |        0 |
| many-pins-one-day            |    2 | pass   |       98 |  91.8 |    -0.5 |       4.17 |        8.5 |    0.66 |       9% |  18% |       85 |       94 |         64% |        0 |
| pin-closed-church            |    1 | pass   |       50 |  44.8 |    +1.5 |       4.47 |        7.0 |    0.57 |       0% |  14% |       86 |       86 |         50% |        1 |
| exclude-landmarks            |    2 | pass   |      109 | 101.8 |    +1.3 |       4.63 |        8.0 |    0.69 |       9% |  19% |       46 |       49 |         73% |        0 |
| independent-food             |    1 | pass   |       35 |  39.0 |    -2.5 |       5.57 |        4.0 |    1.00 |      14% |   0% |       48 |       48 |         57% |        0 |
| every-interest               |    3 | pass   |      179 | 134.8 |    +4.5 |       4.21 |        7.7 |    0.69 |      16% |  13% |       62 |       69 |         56% |        0 |
| budget-free-3d               |    3 | pass   |      182 | 105.0 |       0 |       3.39 |        7.3 |    0.78 |      16% |   9% |       75 |       95 |         68% |        0 |
| budget-free-museums          |    3 | pass   |      203 | 139.5 |   -10.3 |       4.36 |        7.7 |    0.57 |      16% |   0% |       72 |       77 |         63% |        0 |
| budget-splurge-3d            |    3 | pass   |      203 | 112.0 |    +1.8 |       3.50 |        7.7 |    0.74 |       9% |  30% |       53 |       63 |         56% |        0 |
| vienna-first-timer-weekend   |    2 | pass   |       99 |  70.0 |    -2.3 |       3.89 |        6.0 |    0.92 |       6% |  17% |       49 |       52 |         50% |        0 |
| vienna-history-monday        |    2 | pass   |      127 | 112.8 |    +4.8 |       5.13 |        8.0 |    0.69 |       5% |   6% |       68 |       70 |         68% |        0 |
| vienna-food-offbeat          |    2 | pass   |       54 |  42.5 |    +1.8 |       4.25 |        2.0 |    0.83 |      90% |   0% |       31 |       36 |         10% |        0 |
| vienna-pins                  |    3 | pass   |      149 |  85.8 |    +2.3 |       3.90 |        5.3 |    0.87 |      14% |  19% |       40 |       64 |         64% |        0 |
| salzburg-first-timer-weekend |    2 | pass   |       83 |  61.8 |    +1.8 |       2.81 |        8.0 |    0.88 |      23% |  13% |       43 |       45 |         55% |        0 |
| salzburg-history-monday      |    2 | pass   |       77 |  74.0 |    -6.5 |       4.35 |        5.5 |    0.61 |      24% |  18% |       57 |       64 |         59% |        0 |
| salzburg-food-offbeat        |    2 | pass   |       29 |  47.0 |    +3.0 |       3.62 |        3.5 |    0.83 |     100% |   0% |       32 |       32 |         31% |        0 |
| salzburg-pins                |    3 | pass   |       80 |  83.0 |       0 |       2.96 |        6.3 |    0.79 |      39% |  11% |       59 |       94 |         57% |        0 |
| munich-first-timer-weekend   |    2 | pass   |       78 |  66.8 |    -4.8 |       3.51 |        6.5 |    0.77 |       5% |   0% |       71 |       96 |         58% |        0 |
| munich-history-monday        |    2 | pass   |       83 | 104.5 |    +1.3 |       4.75 |        8.0 |    0.63 |       5% |   0% |       60 |       65 |         73% |        0 |
| munich-food-offbeat          |    2 | pass   |       36 |  35.5 |    -5.0 |       4.44 |        1.5 |    1.00 |      75% |   0% |       30 |       35 |         13% |        0 |
| munich-pins                  |    3 | pass   |      114 |  85.3 |       0 |       3.88 |        5.3 |    0.83 |      18% |  31% |       32 |       55 |         59% |        0 |
| new-york-first-timer-weekend |    2 | pass   |      104 |  46.5 |    -9.5 |       3.10 |        4.5 |    0.88 |      13% |  22% |       70 |       73 |         40% |        0 |
| new-york-history-monday      |    2 | pass   |      123 |  76.8 |    -7.8 |       4.04 |        6.5 |    0.54 |      11% |  15% |       80 |       88 |         63% |        0 |
| new-york-food-offbeat        |    2 | pass   |      100 |  53.3 |    +2.0 |       4.44 |        3.0 |    0.67 |     100% |   0% |       22 |       28 |         25% |        0 |
| new-york-pins                |    3 | pass   |      193 |  94.0 |   -10.3 |       3.48 |        6.3 |    0.86 |      19% |   5% |       78 |       86 |         33% |        1 |
