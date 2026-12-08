# Token Radar v2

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
