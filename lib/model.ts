// Token Radar v4 model: every number below is computed from the sealed snapshot at run time.
// Value: Huber-robust size curve log(mcap) ~ a + b*log(TVL) fitted on traded peers, tested held-out twice.
// Odds: logistic peer model for "a token is recorded" on the same eligible universe, tested held-out twice.
// Rank score = implied launch value x token odds x damped 4-week carry; bootstrap refits give rank ranges.
export type Protocol = { slug: string; name: string; category: string | null; chains: string[]; tvl_usd: number; change_7d: number | null; mcap_usd: number | null; listed_at: string | null; gecko_id: string | null; symbol: string | null };
export type Snapshot = { as_of: string; source: string; floor_usd: number; protocols: Protocol[]; watchlist: string[] };
export function parseSnapshot(text: string): Snapshot {
  const s = JSON.parse(text);
  if (!Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) throw new Error('bad snapshot');
  return s as Snapshot;
}
const EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = new Set(['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini']);
export function laneOf(p: Protocol): string {
  if (p.gecko_id || p.symbol) return 'traded';
  if (EXCLUDED_CATS.has(p.category ?? '')) return 'set-aside: bridge/staked/CEX category';
  if (/\s(v\d+|\d+\.0)$/i.test(p.name)) return 'set-aside: version of a traded protocol';
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'set-aside: wrapped/staked product';
  if (EXCHANGES.has(p.name.split(' ')[0]!)) return 'set-aside: exchange product';
  return 'ranked';
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const log10 = (x: number) => Math.log10(Math.max(1, x));
function hash01(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
function ageYears(p: Protocol, asOf: string): number {
  if (!p.listed_at) return 1;
  return clamp((Date.parse(asOf) - Date.parse(p.listed_at)) / 31557600000, 0.02, 12);
}
function huberFit(xs: number[], ys: number[]): { a: number; b: number } {
  let a = 0, b = 0.5;
  for (let iter = 0; iter < 60; iter++) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < xs.length; i++) {
      const r = ys[i]! - (a + b * xs[i]!);
      const w = Math.abs(r) <= 0.35 ? 1 : 0.35 / Math.abs(r);
      sw += w; sx += w * xs[i]!; sy += w * ys[i]!; sxx += w * xs[i]! * xs[i]!; sxy += w * xs[i]! * ys[i]!;
    }
    const det = sw * sxx - sx * sx; if (!det) break;
    const na = (sy * sxx - sx * sxy) / det, nb = (sw * sxy - sx * sy) / det;
    if (Math.abs(na - a) < 1e-10 && Math.abs(nb - b) < 1e-10) { a = na; b = nb; break; }
    a = na; b = nb;
  }
  return { a, b };
}
const median = (v: number[]) => { const s = [...v].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? 0; };
function logisticFit(X: number[][], y: number[]): { w: number[]; mu: number[]; sd: number[] } {
  const d = X[0]!.length, mu: number[] = [], sd: number[] = [];
  for (let j = 0; j < d; j++) { const m = X.reduce((s, r) => s + r[j]!, 0) / X.length; mu.push(m); sd.push(Math.sqrt(X.reduce((s, r) => s + (r[j]! - m) ** 2, 0) / X.length) || 1); }
  const Z = X.map((r) => r.map((v, j) => (v - mu[j]!) / sd[j]!));
  const w = new Array(d + 1).fill(0);
  for (let iter = 0; iter < 900; iter++) {
    const g = new Array(d + 1).fill(0);
    for (let i = 0; i < Z.length; i++) {
      let z = w[0]!; for (let j = 0; j < d; j++) z += w[j + 1]! * Z[i]![j]!;
      const p = 1 / (1 + Math.exp(-z)), e = p - y[i]!;
      g[0] += e; for (let j = 0; j < d; j++) g[j + 1] += e * Z[i]![j]!;
    }
    for (let j = 0; j <= d; j++) w[j] -= 0.35 * (g[j] / Z.length + (j ? 0.004 * w[j] : 0));
  }
  return { w, mu, sd };
}
function logisticPred(m: { w: number[]; mu: number[]; sd: number[] }, x: number[]): number {
  let z = m.w[0]!; for (let j = 0; j < x.length; j++) z += m.w[j + 1]! * ((x[j]! - m.mu[j]!) / m.sd[j]!);
  return 1 / (1 + Math.exp(-z));
}
function auc(scores: number[], y: number[]): number {
  const pairs: [number, number][] = scores.map((s, i) => [s, y[i]!]).sort((a, b) => a[0] - b[0]);
  let rankSum = 0, pos = 0, neg = 0;
  pairs.forEach(([, label], i) => { if (label) { rankSum += i + 1; pos++; } else neg++; });
  return pos && neg ? (rankSum - pos * (pos + 1) / 2) / (pos * neg) : 0;
}
export function buildRadar(snap: Snapshot) {
  const asOf = snap.as_of;
  const lanes = snap.protocols.map((p) => ({ p, lane: laneOf(p) }));
  const rankedPool = lanes.filter((x) => x.lane === 'ranked').map((x) => x.p);
  const traded = lanes.filter((x) => x.lane === 'traded').map((x) => x.p);
  const setAside = lanes.filter((x) => x.lane.startsWith('set-aside'));
  const peers = traded.filter((p) => p.mcap_usd && p.mcap_usd > 0 && p.tvl_usd > 0 && !EXCLUDED_CATS.has(p.category ?? '')); // eligible-universe peers only: no bridges/staked/CEX anchors
  const px = peers.map((p) => log10(p.tvl_usd)), py = peers.map((p) => log10(p.mcap_usd!));
  const fit = huberFit(px, py);
  function catAdjustments(train: Protocol[], f: { a: number; b: number }) {
    const byCat = new Map<string, number[]>();
    for (const p of train) { const r = log10(p.mcap_usd!) - (f.a + f.b * log10(p.tvl_usd)); const a = byCat.get(p.category ?? '—') ?? []; a.push(r); byCat.set(p.category ?? '—', a); }
    const adj = new Map<string, number>();
    for (const [c, rs] of byCat) adj.set(c, median(rs) * rs.length / (rs.length + 8)); // shrunk category residual, k=8
    return adj;
  }
  const fitAdj = catAdjustments(peers, fit);
  const valueOf = (p: Protocol, f = fit, adj = fitAdj) => Math.pow(10, f.a + f.b * log10(p.tvl_usd) + (adj.get(p.category ?? '—') ?? 0));
  function valueTest(train: Protocol[], test: Protocol[]) {
    const f = huberFit(train.map((p) => log10(p.tvl_usd)), train.map((p) => log10(p.mcap_usd!)));
    const adj = catAdjustments(train, f);
    const errs = test.map((p) => Math.abs(Math.log10(valueOf(p, f, adj) / p.mcap_usd!)));
    const base = median(train.map((p) => p.mcap_usd! / p.tvl_usd));
    const baseErrs = test.map((p) => Math.abs(Math.log10((base * p.tvl_usd) / p.mcap_usd!)));
    const trainResid = train.map((p) => Math.log10(p.mcap_usd! / valueOf(p, f, adj))).sort((a, b) => a - b);
    const lo = trainResid[Math.floor(0.1 * (trainResid.length - 1))]!, hi = trainResid[Math.floor(0.9 * (trainResid.length - 1))]!;
    const covered = test.filter((p) => { const r = Math.log10(p.mcap_usd! / valueOf(p, f, adj)); return r >= lo && r <= hi; }).length;
    // placebo: same curve, TVL shuffled deterministically across test peers
    const shuffled = test.map((p, i) => test[(i * 37 + 11) % test.length]!.tvl_usd);
    const placeboErrs = test.map((p, i) => Math.abs(Math.log10(Math.pow(10, f.a + f.b * log10(shuffled[i]!) + (adj.get(p.category ?? '—') ?? 0)) / p.mcap_usd!)));
    return { n: test.length, miss: Math.pow(10, median(errs)), baseMiss: Math.pow(10, median(baseErrs)), coverage: covered / test.length, placeboMiss: Math.pow(10, median(placeboErrs)) };
  }
  const vTest1 = valueTest(peers.filter((p) => hash01(p.slug) < 0.7), peers.filter((p) => hash01(p.slug) >= 0.7));
  const byAge = [...peers].sort((a, b) => String(a.listed_at).localeCompare(String(b.listed_at)));
  const vTest2 = valueTest(byAge.slice(0, Math.floor(byAge.length * 0.7)), byAge.slice(Math.floor(byAge.length * 0.7)));
  const resid = peers.map((p) => Math.log10(p.mcap_usd! / valueOf(p))).sort((a, b) => a - b);
  const q = (t: number) => resid[Math.floor(t * (resid.length - 1))] ?? 0;
  const bandLo = Math.pow(10, q(0.1)), bandHi = Math.pow(10, q(0.9));
  const eligible = [...rankedPool, ...traded];
  function catRates(subset: Protocol[], labelOf: (p: Protocol) => number = (p) => (p.gecko_id || p.symbol ? 1 : 0)) {
    const rates = new Map<string, number>();
    for (const c of new Set(subset.map((p) => p.category ?? '—'))) {
      const inCat = subset.filter((p) => (p.category ?? '—') === c);
      rates.set(c, (inCat.filter((p) => labelOf(p)).length + 1) / (inCat.length + 2)); // Laplace-smoothed, train-only in tests
    }
    return rates;
  }
  const catRate = catRates(eligible);
  const feats = (p: Protocol, rates = catRate) => [log10(p.tvl_usd), Math.log10(ageYears(p, asOf) + 0.1), Math.min(p.chains.length, 15), clamp(p.change_7d ?? 0, -40, 40) / 10, rates.get(p.category ?? '—') ?? 0.5];
  const labels = eligible.map((p) => (p.gecko_id || p.symbol ? 1 : 0));
  const oddsModel = logisticFit(eligible.map((p) => feats(p)), labels);
  function oddsTest(trainIdx: number[], testIdx: number[], drop = -1) {
    const rates = catRates(trainIdx.map((i) => eligible[i]!));
    const feat = (p: Protocol) => feats(p, rates).map((v, j) => j === drop ? 0 : v);
    const m = logisticFit(trainIdx.map((i) => feat(eligible[i]!)), trainIdx.map((i) => labels[i]!));
    const scores = testIdx.map((i) => logisticPred(m, feat(eligible[i]!)));
    const y = testIdx.map((i) => labels[i]!);
    return { n: testIdx.length, auc: auc(scores, y), brier: scores.reduce((s, v, i) => s + (v - y[i]!) ** 2, 0) / y.length };
  }
  const idx = eligible.map((_, i) => i);
  const oTest1 = oddsTest(idx.filter((i) => hash01(eligible[i]!.slug) < 0.7), idx.filter((i) => hash01(eligible[i]!.slug) >= 0.7));
  const idxByAge = [...idx].sort((a, b) => String(eligible[a]!.listed_at).localeCompare(String(eligible[b]!.listed_at)));
  const oTest2 = oddsTest(idxByAge.slice(0, Math.floor(idx.length * 0.7)), idxByAge.slice(Math.floor(idx.length * 0.7)));
  const featureNames = ['log TVL', 'age', 'chains', '7d growth', 'category token rate'];
  const ablation = featureNames.map((name, j) => ({ feature: name, auc_without: +oddsTest(idx.filter((i) => hash01(eligible[i]!.slug) < 0.7), idx.filter((i) => hash01(eligible[i]!.slug) >= 0.7), j).auc.toFixed(3) }));
  const placeboOddsAuc = (() => {
    const tr = idx.filter((i) => hash01(eligible[i]!.slug) < 0.7), te = idx.filter((i) => hash01(eligible[i]!.slug) >= 0.7);
    let sd = 987654321; const rnd2 = () => { sd = (Math.imul(sd, 1103515245) + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
    let total = 0;
    for (let rep = 0; rep < 20; rep++) {
      const shuffled = [...labels];
      for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rnd2() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]; }
      const rates = catRates(tr.map((i) => eligible[i]!), (p) => shuffled[eligible.indexOf(p)]!);
      const m = logisticFit(tr.map((i) => feats(eligible[i]!, rates)), tr.map((i) => shuffled[i]!));
      total += auc(te.map((i) => logisticPred(m, feats(eligible[i]!, rates))), te.map((i) => labels[i]!));
    }
    return total / 20;
  })();

  // 10-fold cross-validation (deterministic hash folds) + leave-one-out for value.
  const cvValueErrs: number[] = []; const cvOddsScores: number[] = []; const cvOddsY: number[] = [];
  for (let fold = 0; fold < 10; fold++) {
    const teP = peers.filter((p) => Math.floor(hash01(p.slug) * 10) === fold);
    const trP = peers.filter((p) => Math.floor(hash01(p.slug) * 10) !== fold);
    const f = huberFit(trP.map((p) => log10(p.tvl_usd)), trP.map((p) => log10(p.mcap_usd!)));
    const adj = catAdjustments(trP, f);
    for (const p of teP) cvValueErrs.push(Math.abs(Math.log10(valueOf(p, f, adj) / p.mcap_usd!)));
    const trI = idx.filter((i) => Math.floor(hash01(eligible[i]!.slug) * 10) !== fold);
    const teI = idx.filter((i) => Math.floor(hash01(eligible[i]!.slug) * 10) === fold);
    const rates = catRates(trI.map((i) => eligible[i]!));
    const m = logisticFit(trI.map((i) => feats(eligible[i]!, rates)), trI.map((i) => labels[i]!));
    for (const i of teI) { cvOddsScores.push(logisticPred(m, feats(eligible[i]!, rates))); cvOddsY.push(labels[i]!); }
  }
  const looErrs = peers.map((held, hi) => {
    const trP = peers.filter((_, i) => i !== hi);
    const f = huberFit(trP.map((p) => log10(p.tvl_usd)), trP.map((p) => log10(p.mcap_usd!)));
    return Math.abs(Math.log10(valueOf(held, f, catAdjustments(trP, f)) / held.mcap_usd!));
  });
  const cv = { value_miss_x: +Math.pow(10, median(cvValueErrs)).toFixed(2), loo_miss_x: +Math.pow(10, median(looErrs)).toFixed(2),
    odds_auc: +auc(cvOddsScores, cvOddsY).toFixed(3),
    odds_brier: +(cvOddsScores.reduce((t, v, i) => t + (v - cvOddsY[i]!) ** 2, 0) / cvOddsY.length).toFixed(3) };
  // Term court: candidate extra value terms must beat the base curve on BOTH held-out tests to be kept.
  function ridgeValueTest(train: Protocol[], test: Protocol[], extra: (p: Protocol) => number) {
    const X = train.map((p) => [1, log10(p.tvl_usd), extra(p)]), y = train.map((p) => log10(p.mcap_usd!));
    let w = [0, 0.5, 0];
    for (let iter = 0; iter < 60; iter++) {
      const A = [[0,0,0],[0,0,0],[0,0,0]], b = [0,0,0];
      X.forEach((xi, i) => { const r = y[i]! - (w[0]! + w[1]! * xi[1]! + w[2]! * xi[2]!);
        const wt = Math.abs(r) <= 0.35 ? 1 : 0.35 / Math.abs(r);
        for (let a = 0; a < 3; a++) { b[a] += wt * xi[a]! * y[i]!; for (let c = 0; c < 3; c++) A[a][c] += wt * xi[a]! * xi[c]!; } });
      A[2][2] += 5;
      const det = A[0][0]!*(A[1][1]!*A[2][2]!-A[1][2]!*A[2][1]!) - A[0][1]!*(A[1][0]!*A[2][2]!-A[1][2]!*A[2][0]!) + A[0][2]!*(A[1][0]!*A[2][1]!-A[1][1]!*A[2][0]!);
      if (!det) break;
      const inv = (i: number, j: number) => { const m = A.filter((_, r) => r !== j).map((row) => row.filter((_, c) => c !== i));
        return ((i + j) % 2 ? -1 : 1) * (m[0][0]! * m[1][1]! - m[0][1]! * m[1][0]!) / det; };
      w = [0,1,2].map((i) => inv(i,0)*b[0]! + inv(i,1)*b[1]! + inv(i,2)*b[2]!);
    }
    const errs = test.map((p) => Math.abs(w[0]! + w[1]! * log10(p.tvl_usd) + w[2]! * extra(p) - log10(p.mcap_usd!)));
    return Math.pow(10, median(errs));
  }
  const hashTr = peers.filter((p) => hash01(p.slug) < 0.7), hashTe = peers.filter((p) => hash01(p.slug) >= 0.7);
  const wfTr = byAge.slice(0, Math.floor(byAge.length * 0.7)), wfTe = byAge.slice(Math.floor(byAge.length * 0.7));
  const baseHash = ridgeValueTest(hashTr, hashTe, () => 0), baseWf = ridgeValueTest(wfTr, wfTe, () => 0);
  const termCourt = [
    { term: 'chains', fn: (p: Protocol) => Math.min(p.chains.length, 15) / 5 },
    { term: 'age', fn: (p: Protocol) => Math.log10(ageYears(p, asOf) + 0.1) },
    { term: '7d growth', fn: (p: Protocol) => clamp(p.change_7d ?? 0, -40, 40) / 40 },
    { term: 'TVL squared', fn: (p: Protocol) => (log10(p.tvl_usd) - 7) ** 2 },
  ].map(({ term, fn }) => { const h = ridgeValueTest(hashTr, hashTe, fn), wf = ridgeValueTest(wfTr, wfTe, fn);
    return { term, hash_miss_x: +h.toFixed(2), wf_miss_x: +wf.toFixed(2), kept: h < baseHash && wf < baseWf }; });
  type Row = ReturnType<typeof scoreRow>;
  function scoreRow(p: Protocol, f = fit, m = oddsModel, adj = fitAdj) {
    const value = valueOf(p, f, adj);
    const odds = clamp(logisticPred(m, feats(p)), 0.01, 0.97);
    const carry = clamp(1 + clamp(p.change_7d ?? 0, -25, 25) / 400, 0.94, 1.06);
    return { p, value, odds, carry, score: value * odds * carry };
  }
  const scored = rankedPool.map((p) => scoreRow(p)).sort((a, b) => b.score - a.score);
  const rankSamples = new Map<string, number[]>();
  let seed = 1234567; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let b = 0; b < 200; b++) {
    const sample = peers.map(() => peers[Math.floor(rnd() * peers.length)]!);
    const f = huberFit(sample.map((p) => log10(p.tvl_usd)), sample.map((p) => log10(p.mcap_usd!)));
    const order = rankedPool.map((p) => scoreRow(p, f, oddsModel, catAdjustments(sample, f))).sort((a, c) => c.score - a.score);
    order.forEach((r, i) => { const arr = rankSamples.get(r.p.slug) ?? []; arr.push(i + 1); rankSamples.set(r.p.slug, arr); });
  }
  const rankRange = (slug: string) => { const a = [...(rankSamples.get(slug) ?? [])].sort((x, y) => x - y); return [a[Math.floor(a.length * 0.1)] ?? 0, a[Math.floor(a.length * 0.9)] ?? 0]; };
  function farmAt(r: Row, deposit: number) {
    const pool = 0.04 * r.value; // conservative: 4%-of-value airdrop pool
    const competing = Math.max(0.15 * r.p.tvl_usd, 5000000); // eligible farm capital: 15% of TVL, $5M floor
    const gross = pool * (deposit / (competing + deposit)) * r.odds;
    const gas = 12 + 4 * Math.min(r.p.chains.length, 6);
    const hours = 1.5;
    const lockCost = deposit * 0.05 * 0.5;
    const net = gross - gas - lockCost;
    return { deposit, pool, competing, gross, gas, hours, lockCost, net, netHour: net / hours };
  }
  function farm(r: Row) {
    const ladder = [2000, 5000, 10000, 25000].map((d) => farmAt(r, d));
    const best = [...ladder].sort((a, b) => b.netHour - a.netHour)[0]!;
    const chosen = best.netHour > 0 ? best : ladder[0]!;
    const verdict = chosen.netHour >= 100 ? 'FARM' : chosen.netHour >= 0 ? 'MARGINAL' : 'SKIP';
    const breakEvenShare = r.value * r.odds > 0 ? (chosen.gas + chosen.lockCost) / (r.value * r.odds * (chosen.deposit / (chosen.competing + chosen.deposit))) : 1;
    return { ...chosen, ladder, verdict, breakEvenShare };
  }
  const money = (x: number) => x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${x.toFixed(0)}`;
  function farmSteps(r: Row, f: ReturnType<typeof farm>): string[] {
    const chain = r.p.chains[0] ?? 'its main chain';
    const ladderText = f.ladder.map((t) => `${money(t.deposit)} → ${money(t.netHour)}/h`).join(', ');
    return [
      `Verdict ${f.verdict} at the plan-sized deposit ${money(f.deposit)}: ticket ladder net/hour ${ladderText}; the best tier is chosen, not assumed.`,
      `Day 0 — open a fresh wallet and bridge ${money(f.deposit)} to ${chain}; keep gas money separate so the deposit stays intact.`,
      `Deposit into ${r.p.name}'s main ${r.p.category ?? ''} product; avoid wrapped/staked variants so activity credits ${r.p.name} itself, never a bridge or staked form.`,
      `Split ${money(f.deposit / 4)} into a second wallet only if points are per-wallet; otherwise keep one position for pro-rata share.`,
      `Expected gross ${money(f.gross)}: 4% airdrop pool (${money(f.pool)}) × your share of eligible capital (${money(f.deposit)} vs ${money(f.competing)} competing) × ${(r.odds * 100).toFixed(0)}% token odds.`,
      `Waterfall: gross ${money(f.gross)} − gas $${f.gas.toFixed(0)} − lock cost ${money(f.lockCost)} (5%/yr, 6 months) = net ${money(f.net)}, ${money(f.netHour)}/hour over ${f.hours}h.`,
      `Break-even: the pool must be at least ${(f.breakEvenShare * 100).toFixed(2)}% of implied value; if announced terms imply less, do not farm.`,
      `Weeks 1-8, weekly: one small genuine transaction, claim points, recheck TVL (7d ${r.p.change_7d === null ? 'unreported' : r.p.change_7d.toFixed(1) + '%'}); exit if TVL falls 30% from entry or odds drivers break.`,
      `Hold through any snapshot/record date; do not chase last-week volume spikes that the exit rule would have flagged.`,
      `Distribution day: withdraw principal first, then sell the airdrop tranche in parts; log realised vs ${money(f.net)} expected to audit the model.`,
    ];
  }
  const rows = scored.map((r, i) => {
    const f = farm(r); const [lo, hi] = rankRange(r.p.slug);
    return {
      slug: r.p.slug, name: r.p.name, rank: i + 1,
      implied_value_usd: Math.max(1, Math.round(r.score)),
      farm_steps: farmSteps(r, f),
      category: r.p.category, chains: r.p.chains, tvl_usd: r.p.tvl_usd, change_7d: r.p.change_7d,
      listed_at: r.p.listed_at, watchlist: snap.watchlist.includes(r.p.slug),
      launch_value_usd: Math.round(r.value), value_lo_usd: Math.round(r.value * bandLo), value_hi_usd: Math.round(r.value * bandHi),
      token_odds: +r.odds.toFixed(3), carry: +r.carry.toFixed(3), rank_lo: lo, rank_hi: hi,
      verdict: f.verdict, deposit_usd: f.deposit, gross_usd: Math.round(f.gross), net_usd: Math.round(f.net),
      net_per_hour_usd: Math.round(f.netHour), break_even_share_pct: +(f.breakEvenShare * 100).toFixed(3),
      gas_usd: Math.round(f.gas), lock_cost_usd: Math.round(f.lockCost), pool_usd: Math.round(f.pool), competing_usd: Math.round(f.competing),
      ladder: f.ladder.map((t) => ({ deposit_usd: t.deposit, net_usd: Math.round(t.net), net_per_hour_usd: Math.round(t.netHour) })),
      wait: (r.p.change_7d ?? 0) < -15,
      odds_drivers: feats(r.p).map((v, j) => ({ feature: featureNames[j], contribution: +(oddsModel.w[j + 1]! * ((v - oddsModel.mu[j]!) / oddsModel.sd[j]!)).toFixed(2) }))
        .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)),
    };
  });
  for (let i = 1; i < rows.length; i++) if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) rows[i]!.implied_value_usd = rows[i - 1]!.implied_value_usd;
  const laneCounts: Record<string, number> = {};
  for (const x of lanes) laneCounts[x.lane] = (laneCounts[x.lane] ?? 0) + 1;
  const radar = {
    as_of: asOf, source: snap.source, floor_usd: snap.floor_usd,
    total: snap.protocols.length, ranked: rows.length, traded: traded.length, set_aside: setAside.length,
    watchlist: snap.watchlist.length, watchlist_covered: rows.filter((r) => r.watchlist).length,
    lane_counts: laneCounts, peers: peers.length, fit: { a: +fit.a.toFixed(4), b: +fit.b.toFixed(4) },
    value_tests: [vTest1, vTest2].map((t) => ({ n: t.n, miss_x: +t.miss.toFixed(2), base_miss_x: +t.baseMiss.toFixed(2), band_coverage: +t.coverage.toFixed(3), placebo_miss_x: +t.placeboMiss.toFixed(2) })),
    odds_tests: [oTest1, oTest2].map((t) => ({ n: t.n, auc: +t.auc.toFixed(3), brier: +t.brier.toFixed(3) })),
    band: { lo_x: +bandLo.toFixed(3), hi_x: +bandHi.toFixed(3) },
    verdicts: { FARM: rows.filter((r) => r.verdict === 'FARM').length, MARGINAL: rows.filter((r) => r.verdict === 'MARGINAL').length, SKIP: rows.filter((r) => r.verdict === 'SKIP').length },
    ledger: lanes.map((x) => ({ slug: x.p.slug, name: x.p.name, lane: x.lane, category: x.p.category, tvl_usd: x.p.tvl_usd })),
    ablation, placebo_odds_auc: +placeboOddsAuc.toFixed(3),
    scatter: peers.map((p) => ({ name: p.name, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, category: p.category })),
    giants_set_aside: [...setAside].sort((a, b) => b.p.tvl_usd - a.p.tvl_usd).slice(0, 8).map((x) => ({ name: x.p.name, tvl_usd: x.p.tvl_usd, lane: x.lane })),
    cv, term_court: termCourt, term_base: { hash_miss_x: +baseHash.toFixed(2), wf_miss_x: +baseWf.toFixed(2) },
    sensitivity: [0.02, 0.04, 0.08].map((poolFrac) => ({ pool_pct: poolFrac * 100,
      farm: rows.filter((r) => { const gross = poolFrac * r.launch_value_usd * (r.deposit_usd / (r.competing_usd + r.deposit_usd)) * r.token_odds;
        return (gross - r.gas_usd - r.deposit_usd * 0.025) / 1.5 >= 100; }).length })),
    weekly_route: (() => { const top = rows.filter((r) => r.verdict === 'FARM' && !r.wait).slice(0, 5);
      const tot = top.reduce((t, r) => t + Math.max(1, r.net_per_hour_usd), 0) || 1;
      return top.map((r) => ({ name: r.name, rank: r.rank, alloc_usd: Math.round(25000 * Math.max(1, r.net_per_hour_usd) / tot),
        net_per_hour_usd: r.net_per_hour_usd, deposit_usd: r.deposit_usd })); })(),
    wait_count: rows.filter((r) => r.wait).length,
    rows, early_size: rows.length, live_size: traded.length,
  };
  return { board: rows, radar };
}
export function boardIssue(board: any[], snap: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows`;
  const slugs = new Set(board.map((r) => r.slug));
  for (const w of snap.watchlist) if (!slugs.has(w)) return `watchlist slug ${w} missing`;
  for (let i = 1; i < board.length; i++) if (board[i].implied_value_usd > board[i - 1].implied_value_usd) return 'values rise with rank';
  return null;
}
export function dataScript(radar: unknown): string { return `window.RADAR = ${JSON.stringify(radar)};\n`; }
