# Eval results

Run 2026-12-15T04:45:45.127Z at `b87d6f4-dirty` on `prague@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 27/27 cases pass.** Slowest solve 359 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.29  |
| Visits per day                                 | 7.2   |
| Variety (distinct categories ÷ visits per day) | 0.68  |
| Off-the-beaten-path ratio                      | 19%   |
| Visits with paid entry (tagged or by category) | 15%   |
| Walking minutes per day                        | 54    |
| Stops on assumed hours                         | 58%   |

| Case                | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Paid | Walk/day | Max walk | Assumed hrs | Warnings |
| ------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | ---: | -------: | -------: | ----------: | -------: |
| first-timer-weekend |    2 | pass   |       83 |  76.5 |       0 |       3.83 |        8.0 |    0.56 |       5% |  19% |       57 |       58 |         75% |        0 |
| history-3d          |    3 | pass   |      112 | 148.5 |       0 |       4.95 |        8.0 |    0.67 |       3% |  13% |       43 |       51 |         70% |        0 |
| museums-monday      |    1 | pass   |       36 |  42.5 |       0 |       5.31 |        6.0 |    0.83 |       0% |  17% |       64 |       64 |         50% |        0 |
| museums-tuesday     |    1 | pass   |       39 |  42.8 |       0 |       5.34 |        6.0 |    0.83 |       0% |  17% |       62 |       62 |         50% |        0 |
| art-relaxed         |    2 | pass   |       34 |  51.0 |       0 |       3.92 |        5.0 |    0.70 |       8% |  20% |       44 |       44 |         54% |        0 |
| views-and-parks     |    2 | pass   |       65 |  96.0 |       0 |       4.80 |        8.0 |    0.56 |      10% |  38% |       53 |       59 |         65% |        0 |
| bookish-offbeat     |    2 | pass   |       78 |  62.8 |       0 |       3.49 |        8.0 |    0.50 |     100% |   0% |       45 |       57 |          0% |        0 |
| cafe-hopper         |    3 | pass   |       39 |  42.0 |       0 |       2.80 |        4.0 |    0.25 |     100% |   0% |       14 |       22 |          0% |        0 |
| foodie              |    2 | pass   |       58 |  98.5 |       0 |       4.92 |        8.0 |    0.63 |      10% |  19% |       59 |       60 |         60% |        0 |
| nightlife-friday    |    1 | pass   |       45 |  57.0 |       0 |       4.75 |       10.0 |    0.70 |       8% |   0% |       71 |       71 |         50% |        0 |
| offbeat-explorer    |    3 | pass   |       88 |  62.0 |       0 |       2.30 |        8.0 |    0.71 |      56% |   4% |       54 |       80 |         59% |        0 |
| packed-5d           |    5 | pass   |      346 | 270.0 |       0 |       4.66 |        9.6 |    0.66 |       7% |  19% |       63 |      101 |         72% |        0 |
| relaxed-5d          |    5 | pass   |       84 | 130.3 |       0 |       4.34 |        4.8 |    0.88 |      20% |  25% |       29 |       53 |         67% |        0 |
| week-long           |    7 | pass   |      359 | 282.5 |       0 |       4.22 |        7.6 |    0.64 |      10% |  19% |       43 |       58 |         69% |        0 |
| sunday-only         |    1 | pass   |       32 |  36.0 |       0 |       4.50 |        6.0 |    0.67 |      25% |  17% |       71 |       71 |         63% |        0 |
| sparse-markets      |    2 | pass   |       67 |  70.8 |       0 |       3.93 |        7.0 |    0.64 |      17% |  36% |       64 |       65 |         61% |        0 |
| sparse-vinyl        |    1 | pass   |       20 |  14.5 |       0 |       2.42 |        4.0 |    0.50 |     100% |   0% |       40 |       40 |         33% |        0 |
| defaults-3d         |    3 | pass   |       98 | 110.3 |       0 |       3.67 |        8.0 |    0.71 |       3% |  17% |       48 |       55 |         63% |        0 |
| classic-pins        |    3 | pass   |       96 | 134.8 |       0 |       4.49 |        8.0 |    0.67 |       3% |  17% |       64 |       76 |         67% |        0 |
| many-pins-one-day   |    2 | pass   |       70 |  92.3 |       0 |       4.39 |        9.0 |    0.72 |       5% |  22% |       80 |       95 |         71% |        0 |
| pin-always-closed   |    1 | pass   |       34 |  43.3 |       0 |       4.81 |        7.0 |    0.71 |       0% |   0% |       63 |       63 |         56% |        1 |
| exclude-landmarks   |    2 | pass   |       71 | 101.5 |       0 |       5.08 |        8.0 |    0.81 |       5% |  13% |       47 |       48 |         75% |        0 |
| independent-food    |    1 | pass   |       28 |  41.5 |       0 |       5.93 |        5.0 |    0.80 |       0% |   0% |       48 |       48 |         57% |        0 |
| every-interest      |    3 | pass   |      117 | 132.5 |       0 |       4.42 |        8.0 |    0.71 |       7% |  21% |       53 |       76 |         67% |        0 |
| budget-free-3d      |    3 | pass   |      112 | 103.8 |         |       3.71 |        7.7 |    0.74 |       7% |   9% |       70 |       86 |         75% |        0 |
| budget-free-museums |    3 | pass   |      127 | 149.8 |         |       4.99 |        8.0 |    0.71 |      10% |   0% |       57 |       63 |         67% |        0 |
| budget-splurge-3d   |    3 | pass   |      120 | 111.3 |         |       3.84 |        7.7 |    0.74 |       7% |  35% |       41 |       47 |         59% |        0 |
