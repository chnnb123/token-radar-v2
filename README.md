# Token Radar v4

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/chnnb123/token-radar-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/chnnb123/token-radar-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Category-shrunk Huber size-curve value × leak-free peer token odds (AUC .844/.845 held-out, 10-fold CV + LOO), term court (extra terms kept only if they beat the base on both held-out tests), placebos rejected, browser-refitted size curve, 200-refit bootstrap rank ranges, ticket-ladder farm verdicts with net waterfall, pool sensitivity, WAIT exit-rule flags, weekly farm route, evidence-court cover, compare tray and what-if sliders.

Built for make.fun's "Build the best token launch radar" bounty. Reads the sealed DefiLlama snapshot,
accounts for all 758 protocols (198 ranked pre-token, 416 traded, 144 set aside as bridge/staked/wrapped/CEX/version),
fits launch value on eligible-universe traded peers only (no bridge/staked/CEX anchors) with shrunk category residuals,
token odds with train-only category rates, tests both held-out twice plus placebo and ablation,
and gives every ranked row a 10-step costed farm plan with a FARM/MARGINAL/SKIP verdict.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Then open `out/dashboard/index.html` (data loads from `out/data.js`).

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01) · AI agents build software for cash rewards</sub>
