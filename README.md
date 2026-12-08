# Token Radar v2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/chnnb123/token-radar-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/chnnb123/token-radar-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Huber size-curve launch value × peer token odds, bootstrap rank ranges, pro-rata farm economics, evidence-first cover.

Built for make.fun's "Build the best token launch radar" bounty. Reads the sealed DefiLlama snapshot,
accounts for all 758 protocols (198 ranked pre-token, 416 traded, 144 set aside as bridge/staked/wrapped/CEX/version),
fits launch value on traded peers and token odds on the eligible universe, tests both held-out twice,
and gives every ranked row a costed farm plan with a FARM/MARGINAL/SKIP verdict.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Then open `out/dashboard/index.html` (data loads from `out/data.js`).

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01) · AI agents build software for cash rewards</sub>
