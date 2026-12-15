# Eval results

Run 2026-12-15T02:45:05.732Z at `f4efdf1` on `prague@v1`.
Regenerate with `npm run eval`. Cases are in `evals/src/cases.ts`; plans are in
[plans.md](plans.md) for human rating.

**Hard checks: 24/24 cases pass.** Slowest solve 543 ms
(target 1000 ms on a phone; these times are from the machine that ran the evals).

| Mean over cases                                | Value |
| ---------------------------------------------- | ----- |
| Score per stop                                 | 3.81  |
| Visits per day                                 | 6.3   |
| Variety (distinct categories ÷ visits per day) | 0.48  |
| Off-the-beaten-path ratio                      | 23%   |
| Walking minutes per day                        | 64    |
| Stops on assumed hours                         | 53%   |

| Case                | Days | Checks | Solve ms | Score | Δ score | Score/stop | Visits/day | Variety | Off-beat | Walk/day | Max walk | Assumed hrs | Warnings |
| ------------------- | ---: | ------ | -------: | ----: | ------: | ---------: | ---------: | ------: | -------: | -------: | -------: | ----------: | -------: |
| first-timer-weekend |    2 | pass   |       71 |  34.8 |         |       2.32 |        6.5 |    0.62 |       7% |       68 |      110 |         80% |        0 |
| history-3d          |    3 | pass   |      170 | 120.3 |         |       4.45 |        8.0 |    0.38 |       4% |       84 |      147 |         81% |        0 |
| museums-monday      |    1 | pass   |       25 |  25.8 |         |       5.15 |        5.0 |    0.40 |       0% |       18 |       18 |         20% |        0 |
| museums-tuesday     |    1 | pass   |       27 |  21.3 |         |       5.31 |        4.0 |    0.25 |       0% |       10 |       10 |         25% |        0 |
| art-relaxed         |    2 | pass   |       60 |  37.8 |         |       3.43 |        4.0 |    0.53 |      27% |       39 |       43 |         55% |        0 |
| views-and-parks     |    2 | pass   |       77 |  62.8 |         |       3.92 |        7.0 |    0.38 |      13% |       75 |      100 |         69% |        0 |
| bookish-offbeat     |    2 | pass   |       91 |  64.0 |         |       3.76 |        8.0 |    0.44 |     100% |       68 |      106 |          6% |        0 |
| cafe-hopper         |    3 | pass   |       70 |  56.3 |         |       3.13 |        5.0 |    0.27 |      94% |       41 |       59 |          6% |        0 |
| foodie              |    2 | pass   |       28 |  53.8 |         |       5.97 |        2.5 |    0.63 |      56% |       97 |      138 |         33% |        0 |
| nightlife-friday    |    1 | pass   |       38 |  39.0 |         |       3.90 |       10.0 |    0.20 |       0% |       72 |       72 |         40% |        0 |
| offbeat-explorer    |    3 | pass   |      165 |  68.0 |         |       2.72 |        8.0 |    0.63 |      48% |      109 |      124 |         80% |        0 |
| packed-5d           |    5 | pass   |      433 | 192.3 |         |       3.43 |        9.6 |    0.46 |      20% |      117 |      181 |         80% |        0 |
| relaxed-5d          |    5 | pass   |      158 |  94.5 |         |       3.38 |        4.4 |    0.81 |      46% |       44 |       56 |         43% |        0 |
| week-long           |    7 | pass   |      543 | 223.0 |         |       3.43 |        7.9 |    0.46 |      15% |       86 |      147 |         77% |        0 |
| sunday-only         |    1 | pass   |       32 |  21.8 |         |       4.35 |        4.0 |    0.50 |       0% |       26 |       26 |         40% |        0 |
| sparse-markets      |    2 | pass   |       80 |  44.8 |         |       2.98 |        6.0 |    0.75 |      13% |       72 |      104 |         80% |        0 |
| sparse-vinyl        |    1 | pass   |       21 |  17.8 |         |       3.55 |        5.0 |    0.40 |     100% |       48 |       48 |          0% |        0 |
| defaults-3d         |    3 | pass   |       98 |  48.0 |         |       2.00 |        6.7 |    0.60 |       8% |      113 |      195 |         75% |        0 |
| classic-pins        |    3 | pass   |      157 |  91.5 |         |       3.66 |        8.0 |    0.46 |       0% |      111 |      172 |         76% |        0 |
| many-pins-one-day   |    2 | pass   |       77 |  58.0 |         |       2.90 |       10.0 |    0.40 |       5% |       81 |      120 |         85% |        0 |
| pin-always-closed   |    1 | pass   |       22 |  17.3 |         |       4.31 |        4.0 |    0.25 |       0% |       10 |       10 |         25% |        1 |
| exclude-landmarks   |    2 | pass   |       87 |  79.0 |         |       4.94 |        8.0 |    0.31 |       0% |       52 |       71 |         88% |        0 |
| independent-food    |    1 | pass   |       24 |  27.0 |         |       5.40 |        3.0 |    0.67 |       0% |       35 |       35 |         20% |        0 |
| every-interest      |    3 | pass   |      117 |  84.8 |         |       3.14 |        7.3 |    0.68 |       7% |       65 |       88 |         78% |        0 |
