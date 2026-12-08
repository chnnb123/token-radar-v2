// Token Radar v2 model: every number below is computed from the sealed snapshot at run time.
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
  const peers = traded.filter((p) => p.mcap_usd && p.mcap_usd > 0 && p.tvl_usd > 0);
  const px = peers.map((p) => log10(p.tvl_usd)), py = peers.map((p) => log10(p.mcap_usd!));
  const fit = huberFit(px, py);
  const valueOf = (p: Protocol, f = fit) => Math.pow(10, f.a + f.b * log10(p.tvl_usd));
  function valueTest(train: Protocol[], test: Protocol[]) {
    const f = huberFit(train.map((p) => log10(p.tvl_usd)), train.map((p) => log10(p.mcap_usd!)));
    const errs = test.map((p) => Math.abs(Math.log10(valueOf(p, f) / p.mcap_usd!)));
    const base = median(train.map((p) => p.mcap_usd! / p.tvl_usd));
    const baseErrs = test.map((p) => Math.abs(Math.log10((base * p.tvl_usd) / p.mcap_usd!)));
    return { n: test.length, miss: Math.pow(10, median(errs)), baseMiss: Math.pow(10, median(baseErrs)) };
  }
  const vTest1 = valueTest(peers.filter((p) => hash01(p.slug) < 0.7), peers.filter((p) => hash01(p.slug) >= 0.7));
  const byAge = [...peers].sort((a, b) => String(a.listed_at).localeCompare(String(b.listed_at)));
  const vTest2 = valueTest(byAge.slice(0, Math.floor(byAge.length * 0.7)), byAge.slice(Math.floor(byAge.length * 0.7)));
  const resid = peers.map((p, i) => py[i]! - (fit.a + fit.b * px[i]!)).sort((a, b) => a - b);
  const q = (t: number) => resid[Math.floor(t * (resid.length - 1))] ?? 0;
  const bandLo = Math.pow(10, q(0.1)), bandHi = Math.pow(10, q(0.9));
  const eligible = [...rankedPool, ...traded];
  const catRate = new Map<string, number>();
  for (const c of new Set(eligible.map((p) => p.category ?? '—'))) {
    const inCat = eligible.filter((p) => (p.category ?? '—') === c);
    catRate.set(c, inCat.filter((p) => p.gecko_id || p.symbol).length / inCat.length);
  }
  const feats = (p: Protocol) => [log10(p.tvl_usd), Math.log10(ageYears(p, asOf) + 0.1), Math.min(p.chains.length, 15), clamp(p.change_7d ?? 0, -40, 40) / 10, catRate.get(p.category ?? '—') ?? 0.5];
  const labels = eligible.map((p) => (p.gecko_id || p.symbol ? 1 : 0));
  const oddsModel = logisticFit(eligible.map(feats), labels);
  function oddsTest(trainIdx: number[], testIdx: number[]) {
    const m = logisticFit(trainIdx.map((i) => feats(eligible[i]!)), trainIdx.map((i) => labels[i]!));
    const scores = testIdx.map((i) => logisticPred(m, feats(eligible[i]!)));
    const y = testIdx.map((i) => labels[i]!);
    return { n: testIdx.length, auc: auc(scores, y), brier: scores.reduce((s, v, i) => s + (v - y[i]!) ** 2, 0) / y.length };
  }
  const idx = eligible.map((_, i) => i);
  const oTest1 = oddsTest(idx.filter((i) => hash01(eligible[i]!.slug) < 0.7), idx.filter((i) => hash01(eligible[i]!.slug) >= 0.7));
  const idxByAge = [...idx].sort((a, b) => String(eligible[a]!.listed_at).localeCompare(String(eligible[b]!.listed_at)));
  const oTest2 = oddsTest(idxByAge.slice(0, Math.floor(idx.length * 0.7)), idxByAge.slice(Math.floor(idx.length * 0.7)));
  type Row = ReturnType<typeof scoreRow>;
  function scoreRow(p: Protocol, f = fit, m = oddsModel) {
    const value = valueOf(p, f);
    const odds = clamp(logisticPred(m, feats(p)), 0.01, 0.97);
    const carry = clamp(1 + clamp(p.change_7d ?? 0, -25, 25) / 400, 0.94, 1.06);
    return { p, value, odds, carry, score: value * odds * carry };
  }
  const scored = rankedPool.map((p) => scoreRow(p)).sort((a, b) => b.score - a.score);
  const rankSamples = new Map<string, number[]>();
  let seed = 1234567; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let b = 0; b < 120; b++) {
    const sample = peers.map(() => peers[Math.floor(rnd() * peers.length)]!);
    const f = huberFit(sample.map((p) => log10(p.tvl_usd)), sample.map((p) => log10(p.mcap_usd!)));
    const order = rankedPool.map((p) => scoreRow(p, f)).sort((a, c) => c.score - a.score);
    order.forEach((r, i) => { const arr = rankSamples.get(r.p.slug) ?? []; arr.push(i + 1); rankSamples.set(r.p.slug, arr); });
  }
  const rankRange = (slug: string) => { const a = [...(rankSamples.get(slug) ?? [])].sort((x, y) => x - y); return [a[Math.floor(a.length * 0.1)] ?? 0, a[Math.floor(a.length * 0.9)] ?? 0]; };
  function farm(r: Row) {
    const deposit = r.p.tvl_usd >= 1e8 ? 10000 : r.p.tvl_usd >= 2e7 ? 5000 : 2000;
    const pool = 0.05 * r.value;
    const competing = Math.max(0.05 * r.p.tvl_usd, 2000000); // stated assumption: eligible farm capital is 5% of TVL, not all TVL
    const gross = pool * (deposit / (competing + deposit)) * r.odds;
    const gas = 12 + 4 * Math.min(r.p.chains.length, 6);
    const hours = 1.5;
    const lockCost = deposit * 0.05 * 0.5;
    const net = gross - gas - lockCost;
    const netHour = net / hours;
    const verdict = netHour >= 100 ? 'FARM' : netHour >= 0 ? 'MARGINAL' : 'SKIP';
    const breakEvenShare = r.value * r.odds > 0 ? (gas + lockCost) / (r.value * r.odds * (deposit / (Math.max(0.05 * r.p.tvl_usd, 2000000) + deposit))) : 1;
    return { deposit, gross, gas, hours, lockCost, net, netHour, verdict, breakEvenShare };
  }
  const money = (x: number) => x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${x.toFixed(0)}`;
  function farmSteps(r: Row, f: ReturnType<typeof farm>): string[] {
    const chain = r.p.chains[0] ?? 'its main chain';
    return [
      `Verdict ${f.verdict}: deposit ${money(f.deposit)} on ${chain} into ${r.p.name} (${r.p.category ?? 'uncategorised'}); expected airdrop value ${money(f.gross)} at ${(r.odds * 100).toFixed(0)}% token odds.`,
      `Use a fresh wallet, bridge ${money(f.deposit)} to ${chain}, and keep a second wallet for a smaller ${money(f.deposit / 4)} position if points are per-wallet.`,
      `Provide liquidity or deposit through the protocol's main product; avoid wrapped/staked variants so activity is credited to ${r.p.name} itself.`,
      `Costs counted: about $${f.gas.toFixed(0)} gas across ${Math.min(r.p.chains.length, 6)} chain touches, ${f.hours}h of your time, and ${money(f.lockCost)} capital-lock cost at 5%/yr for 6 months.`,
      `Net after costs ${money(f.net)} (${money(f.netHour)}/hour). Break-even airdrop pool share is ${(f.breakEvenShare * 100).toFixed(2)}% of implied value; below that, skip.`,
      `Weekly: add one small transaction, claim any points, and check TVL trend (7d change ${r.p.change_7d === null ? 'unreported' : r.p.change_7d.toFixed(1) + '%'}); exit if TVL falls 30% from entry.`,
      `Keep the position through any snapshot record date, then withdraw principal first and sell only the airdrop tranche.`,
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
    value_tests: [vTest1, vTest2].map((t) => ({ n: t.n, miss_x: +t.miss.toFixed(2), base_miss_x: +t.baseMiss.toFixed(2) })),
    odds_tests: [oTest1, oTest2].map((t) => ({ n: t.n, auc: +t.auc.toFixed(3), brier: +t.brier.toFixed(3) })),
    band: { lo_x: +bandLo.toFixed(3), hi_x: +bandHi.toFixed(3) },
    verdicts: { FARM: rows.filter((r) => r.verdict === 'FARM').length, MARGINAL: rows.filter((r) => r.verdict === 'MARGINAL').length, SKIP: rows.filter((r) => r.verdict === 'SKIP').length },
    ledger: lanes.map((x) => ({ slug: x.p.slug, name: x.p.name, lane: x.lane, category: x.p.category, tvl_usd: x.p.tvl_usd })),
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
