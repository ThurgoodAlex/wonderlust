# Eval results

Run 2026-12-15T02:47:18.894Z at `e90ed53` on `prague@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 24/24 cases pass.** Slowest solve 577 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 3.82  |
| Visits per day                                 | 6.4   |
| Variety (distinct categories ÷ visits per day) | 0.58  |
| Off-the-beaten-path ratio                      | 23%   |
| Walking minutes per day                        | 54    |
| Stops on assumed hours                         | 53%   |

| Case                | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Walk/day | Max walk | Assumed hrs | Warnings |
| ------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | -------: | -------: | ----------: | -------: |
| first-timer-weekend |    2 | pass   |      135 |  55.8 |   +21.0 |       3.10 |        7.0 |    0.88 |       6% |       48 |       52 |         56% |        0 |
| history-3d          |    3 | pass   |      182 | 125.0 |    +4.8 |       4.46 |        7.3 |    0.36 |       4% |       47 |       58 |         75% |        0 |
| museums-monday      |    1 | pass   |       48 |  24.3 |    -1.5 |       4.85 |        3.0 |    0.33 |       0% |       30 |       30 |         60% |        0 |
| museums-tuesday     |    1 | pass   |       49 |  24.5 |    +3.3 |       4.90 |        3.0 |    0.33 |       0% |       32 |       32 |         40% |        0 |
| art-relaxed         |    2 | pass   |       71 |  41.5 |    +3.8 |       3.77 |        3.5 |    0.90 |       9% |       52 |       74 |         45% |        0 |
| views-and-parks     |    2 | pass   |      130 |  76.8 |   +14.0 |       4.04 |        7.5 |    0.53 |       5% |       46 |       52 |         58% |        0 |
| bookish-offbeat     |    2 | pass   |      107 |  62.5 |    -1.5 |       3.47 |        8.0 |    0.50 |     100% |       89 |      137 |          0% |        0 |
| cafe-hopper         |    3 | pass   |       75 |  42.0 |   -14.3 |       2.80 |        4.0 |    0.25 |     100% |       16 |       22 |          0% |        0 |
| foodie              |    2 | pass   |      103 |  82.3 |   +28.5 |       4.33 |        7.5 |    0.74 |      11% |       72 |       76 |         58% |        0 |
| nightlife-friday    |    1 | pass   |       73 |  42.8 |    +3.8 |       3.89 |        9.0 |    0.44 |       9% |       87 |       87 |         55% |        0 |
| offbeat-explorer    |    3 | pass   |      135 |  53.5 |   -14.5 |       2.23 |        7.0 |    0.55 |      63% |      109 |      175 |         71% |        0 |
| packed-5d           |    5 | pass   |      501 | 243.5 |   +51.3 |       4.20 |        9.6 |    0.60 |       9% |       64 |       87 |         69% |        0 |
| relaxed-5d          |    5 | pass   |      161 | 116.5 |   +22.0 |       3.88 |        4.4 |    0.86 |      20% |       36 |       66 |         40% |        0 |
| week-long           |    7 | pass   |      577 | 260.8 |   +37.8 |       3.95 |        7.4 |    0.66 |       9% |       49 |       74 |         71% |        0 |
| sunday-only         |    1 | pass   |       50 |  28.3 |    +6.5 |       4.04 |        5.0 |    0.60 |      29% |       49 |       49 |         71% |        0 |
| sparse-markets      |    2 | pass   |      104 |  67.3 |   +22.5 |       3.36 |        8.0 |    0.81 |      15% |       69 |       71 |         60% |        0 |
| sparse-vinyl        |    1 | pass   |       44 |  16.0 |    -1.8 |       2.67 |        4.0 |    0.50 |     100% |       64 |       64 |         17% |        0 |
| defaults-3d         |    3 | pass   |      166 |  88.0 |   +40.0 |       3.03 |        7.7 |    0.82 |       3% |       46 |       57 |         62% |        0 |
| classic-pins        |    3 | pass   |      162 | 104.3 |   +12.8 |       3.86 |        7.0 |    0.63 |       4% |       48 |       54 |         70% |        0 |
| many-pins-one-day   |    2 | pass   |      140 |  73.3 |   +15.3 |       3.49 |        9.0 |    0.68 |       5% |       77 |      105 |         71% |        0 |
| pin-always-closed   |    1 | pass   |       48 |  28.0 |   +10.8 |       4.00 |        5.0 |    0.60 |       0% |       52 |       52 |         57% |        1 |
| exclude-landmarks   |    2 | pass   |      120 |  87.8 |    +8.8 |       4.62 |        7.5 |    0.39 |       5% |       30 |       31 |         79% |        0 |
| independent-food    |    1 | pass   |       48 |  29.3 |    +2.3 |       4.88 |        4.0 |    0.25 |      33% |       34 |       34 |         17% |        0 |
| every-interest      |    3 | pass   |      197 | 112.3 |   +27.5 |       3.87 |        7.7 |    0.78 |       7% |       47 |       62 |         62% |        0 |
