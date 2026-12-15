# Eval results

Run 2026-12-15T02:58:42.439Z at `c0c9094-dirty` on `prague@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 24/24 cases pass.** Slowest solve 545 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 4.30  |
| Visits per day                                 | 7.1   |
| Variety (distinct categories ÷ visits per day) | 0.67  |
| Off-the-beaten-path ratio                      | 21%   |
| Walking minutes per day                        | 53    |
| Stops on assumed hours                         | 56%   |

| Case                | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Walk/day | Max walk | Assumed hrs | Warnings |
| ------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | -------: | -------: | ----------: | -------: |
| first-timer-weekend |    2 | pass   |      114 |  76.5 |   +20.8 |       3.83 |        8.0 |    0.56 |       5% |       57 |       58 |         75% |        0 |
| history-3d          |    3 | pass   |      156 | 148.5 |   +19.0 |       4.95 |        8.0 |    0.67 |       3% |       43 |       51 |         70% |        0 |
| museums-monday      |    1 | pass   |       55 |  42.5 |   +18.3 |       5.31 |        6.0 |    0.83 |       0% |       64 |       64 |         50% |        0 |
| museums-tuesday     |    1 | pass   |       66 |  42.8 |   +18.3 |       5.34 |        6.0 |    0.83 |       0% |       62 |       62 |         50% |        0 |
| art-relaxed         |    2 | pass   |       54 |  51.0 |    +6.5 |       3.92 |        5.0 |    0.70 |       8% |       44 |       44 |         54% |        0 |
| views-and-parks     |    2 | pass   |      113 |  96.0 |   +14.8 |       4.80 |        8.0 |    0.56 |      10% |       53 |       59 |         65% |        0 |
| bookish-offbeat     |    2 | pass   |      114 |  62.8 |       0 |       3.49 |        8.0 |    0.50 |     100% |       45 |       57 |          0% |        0 |
| cafe-hopper         |    3 | pass   |       61 |  42.0 |       0 |       2.80 |        4.0 |    0.25 |     100% |       14 |       22 |          0% |        0 |
| foodie              |    2 | pass   |       86 |  98.5 |   +15.3 |       4.92 |        8.0 |    0.63 |      10% |       59 |       60 |         60% |        0 |
| nightlife-friday    |    1 | pass   |       70 |  57.0 |   +14.3 |       4.75 |       10.0 |    0.70 |       8% |       71 |       71 |         50% |        0 |
| offbeat-explorer    |    3 | pass   |      134 |  62.0 |       0 |       2.30 |        8.0 |    0.71 |      56% |       54 |       80 |         59% |        0 |
| packed-5d           |    5 | pass   |      487 | 270.0 |   +23.3 |       4.66 |        9.6 |    0.66 |       7% |       63 |      101 |         72% |        0 |
| relaxed-5d          |    5 | pass   |      119 | 130.3 |   +17.3 |       4.34 |        4.8 |    0.88 |      20% |       29 |       53 |         67% |        0 |
| week-long           |    7 | pass   |      545 | 282.5 |   +23.5 |       4.22 |        7.6 |    0.64 |      10% |       43 |       58 |         69% |        0 |
| sunday-only         |    1 | pass   |       46 |  36.0 |   +15.0 |       4.50 |        6.0 |    0.67 |      25% |       71 |       71 |         63% |        0 |
| sparse-markets      |    2 | pass   |       87 |  70.8 |   +16.3 |       3.93 |        7.0 |    0.64 |      17% |       64 |       65 |         61% |        0 |
| sparse-vinyl        |    1 | pass   |       40 |  14.5 |       0 |       2.42 |        4.0 |    0.50 |     100% |       40 |       40 |         33% |        0 |
| defaults-3d         |    3 | pass   |      150 | 110.3 |   +22.5 |       3.67 |        8.0 |    0.71 |       3% |       48 |       55 |         63% |        0 |
| classic-pins        |    3 | pass   |      149 | 134.8 |   +27.3 |       4.49 |        8.0 |    0.67 |       3% |       64 |       76 |         67% |        0 |
| many-pins-one-day   |    2 | pass   |      111 |  92.3 |   +20.5 |       4.39 |        9.0 |    0.72 |       5% |       80 |       95 |         71% |        0 |
| pin-always-closed   |    1 | pass   |       57 |  43.3 |   +15.3 |       4.81 |        7.0 |    0.71 |       0% |       63 |       63 |         56% |        1 |
| exclude-landmarks   |    2 | pass   |      103 | 101.5 |   +13.8 |       5.08 |        8.0 |    0.81 |       5% |       47 |       48 |         75% |        0 |
| independent-food    |    1 | pass   |       44 |  41.5 |   +14.3 |       5.93 |        5.0 |    0.80 |       0% |       48 |       48 |         57% |        0 |
| every-interest      |    3 | pass   |      161 | 132.5 |   +20.5 |       4.42 |        8.0 |    0.71 |       7% |       53 |       76 |         67% |        0 |
