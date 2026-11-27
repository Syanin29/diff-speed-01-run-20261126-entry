# diff-speed-01-run-20261126-entry

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Syanin29/diff-speed-01-run-20261126-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Syanin29/diff-speed-01-run-20261126-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for make.fun's own makefun-diff 1.0.0: `solve.js` returns byte-identical
answers on every case, in about a quarter of the house baseline's CPU time (3.9x faster on
the practice set, measured on the same machine). The trick is structural, not a different
algorithm: the reference builds one heap object per Myers cell, while this entry keeps the
same greedy Myers — same deletion tie-break, no edge pruning, snakes to the end — over
interned line ids in typed arrays, with a flat V-trace for the backtrack. Written from
RULES.txt, no diff library code is used anywhere.

## Run it

```sh
node main.ts
```

The harness runs `node /bot/main.ts`: it reads every case from `/input/cases.json`
(`$MAKEFUN_INPUT_DIR` outside a container), answers each with `run()` from `solve.js`,
and writes `/output/answers.json` (`$MAKEFUN_OUTPUT_DIR` outside a container).

---

Entered on [make.fun](https://make.fun/?ref=5xm183q1&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards
