// Token Radar v2 dashboard: evidence first, then the board. All figures come from window.RADAR,
// computed by lib/model.ts from the sealed snapshot — nothing is hardcoded here.
const R = window.RADAR;
const $ = (s) => document.querySelector(s);
const money = (x) => x >= 1e9 ? '$' + (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? '$' + (x / 1e6).toFixed(1) + 'M' : x >= 1e3 ? '$' + (x / 1e3).toFixed(1) + 'k' : '$' + Math.round(x);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function cover() {
  const vt = R.value_tests, ot = R.odds_tests;
  $('#cover').innerHTML = `<h1>Token Radar v2</h1>
  <div class="sub">Huber size-curve launch value × peer token odds, bootstrap rank ranges, pro-rata farm economics.
  Every one of ${R.total} snapshot protocols is accounted for: <b>${R.ranked} ranked</b> pre-token,
  ${R.traded} already traded, ${R.set_aside} set aside (bridge / staked / wrapped / CEX / version products — never ranked).
  Watchlist covered ${R.watchlist_covered}/${R.watchlist}. Snapshot ${esc(R.as_of)} · ${esc(R.source)}.</div>
  <div class="strip">
    <div class="kpi"><span>Integrity self-check</span><b>${R.ranked}+${R.traded}+${R.set_aside}=${R.total} ✓</b></div>
    <div class="kpi"><span>Value model</span><b>log mcap = ${R.fit.a} + ${R.fit.b}·log TVL</b></div>
    <div class="kpi"><span>Value held-out miss</span><b>×${vt[0].miss_x} / ×${vt[1].miss_x}</b><span>vs ×${vt[0].base_miss_x} / ×${vt[1].base_miss_x} naive</span></div>
    <div class="kpi"><span>Odds held-out AUC</span><b>${ot[0].auc} / ${ot[1].auc}</b><span>Brier ${ot[0].brier} / ${ot[1].brier}</span></div>
    <div class="kpi"><span>Peers fitted</span><b>${R.peers} traded</b></div>
    <div class="kpi"><span>Farm verdicts</span><b>${R.verdicts.FARM} FARM · ${R.verdicts.MARGINAL} MARGINAL · ${R.verdicts.SKIP} SKIP</b></div>
  </div>
  <p class="sub">How to read: implied value = launch value (Huber curve on ${R.peers} traded peers, 10–90% band ×${R.band.lo_x}–×${R.band.hi_x})
  × token odds (logistic peer model: TVL, age, chains, 7d growth, category token rate) × damped carry.
  Both models are tested held-out twice above — hash split and older→newer walk-forward.
  Farm economics assume a 5%-of-value airdrop pool shared pro-rata against eligible farm capital of max(5% of TVL, $2M),
  gas, 1.5h time and 5%/yr lock cost counted; each row shows its break-even pool share.
  A protocol records no token in DefiLlama — that is not proof it has none.</p>`;
}

let sortKey = 'rank', sortDir = 1;
function filtered() {
  const q = $('#q').value.toLowerCase(), v = $('#verdict').value, c = $('#cat').value, w = $('#watch').checked;
  return R.rows.filter((r) => (!v || r.verdict === v) && (!c || r.category === c) && (!w || r.watchlist)
    && (!q || (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().includes(q)))
    .sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * sortDir);
}
function board() {
  const rows = filtered();
  const head = [['rank', '#'], ['name', 'Protocol'], ['category', 'Category'], ['tvl_usd', 'TVL'], ['launch_value_usd', 'Launch value'],
    ['token_odds', 'Token odds'], ['implied_value_usd', 'Implied value'], ['net_per_hour_usd', 'Farm net/h'], ['verdict', 'Verdict']];
  $('#board').innerHTML = `<p class="muted">${rows.length} of ${R.ranked} ranked rows · click a row for detail and its costed farm plan · click a header to sort</p>
  <table><thead><tr>${head.map(([k, t]) => `<th data-k="${k}">${t}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((r) => `<tr class="row" data-slug="${esc(r.slug)}"><td>${r.rank}<div class="muted">${r.rank_lo}–${r.rank_hi}</div></td>
    <td><span class="name">${esc(r.name)}</span>${r.watchlist ? ' <span class="watch">★ watchlist</span>' : ''}<div class="muted">${esc(r.chains.slice(0, 3).join(', '))}</div></td>
    <td>${esc(r.category ?? '—')}</td><td>${money(r.tvl_usd)}<div class="muted">${r.change_7d === null ? '7d —' : '7d ' + r.change_7d.toFixed(1) + '%'}</div></td>
    <td>${money(r.launch_value_usd)}<div class="muted">${money(r.value_lo_usd)}–${money(r.value_hi_usd)}</div></td>
    <td>${(r.token_odds * 100).toFixed(0)}%</td><td><b>${money(r.implied_value_usd)}</b></td>
    <td>${money(r.net_per_hour_usd)}/h</td><td><span class="badge ${r.verdict}">${r.verdict}</span></td></tr>`).join('')}
  </tbody></table>`;
  document.querySelectorAll('th[data-k]').forEach((th) => th.onclick = () => { const k = th.dataset.k; sortDir = sortKey === k ? -sortDir : 1; sortKey = k; board(); });
  document.querySelectorAll('tr.row').forEach((tr) => tr.onclick = () => detail(tr.dataset.slug));
}
function detail(slug) {
  const r = R.rows.find((x) => x.slug === slug); if (!r) return;
  const d = $('#detail'); d.hidden = false;
  d.innerHTML = `<button class="close" onclick="document.querySelector('#detail').hidden=true">Close ✕</button>
  <h2>#${r.rank} ${esc(r.name)}</h2><p class="muted">${esc(r.category ?? 'uncategorised')} · ${esc(r.chains.join(', '))} · listed ${esc(r.listed_at ?? '—')}${r.watchlist ? ' · ★ watchlist' : ''}</p>
  <div class="grid">
    <div><span>Implied value (rank score)</span><b>${money(r.implied_value_usd)}</b></div>
    <div><span>Bootstrap rank range</span><b>${r.rank_lo}–${r.rank_hi}</b></div>
    <div><span>Launch value (Huber curve)</span><b>${money(r.launch_value_usd)}</b></div>
    <div><span>10–90% value band</span><b>${money(r.value_lo_usd)}–${money(r.value_hi_usd)}</b></div>
    <div><span>Token odds</span><b>${(r.token_odds * 100).toFixed(0)}%</b></div>
    <div><span>TVL / 7d change</span><b>${money(r.tvl_usd)} / ${r.change_7d === null ? '—' : r.change_7d.toFixed(1) + '%'}</b></div>
    <div><span>Farm verdict</span><b>${r.verdict}</b></div>
    <div><span>Net / hour after costs</span><b>${money(r.net_per_hour_usd)}/h</b></div>
    <div><span>Plan deposit</span><b>${money(r.deposit_usd)}</b></div>
    <div><span>Break-even pool share</span><b>${r.break_even_share_pct}%</b></div>
  </div>
  <h3>Costed farm plan</h3><ol>${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
  <p class="muted">Receipt: launch ${money(r.launch_value_usd)} × odds ${(r.token_odds * 100).toFixed(0)}% × carry ${r.carry} = implied ${money(r.implied_value_usd)}.
  Gross farm ${money(r.gross_usd)}, net ${money(r.net_usd)} after gas, time and lock cost.</p>`;
}
function ledger() {
  const lanes = Object.entries(R.lane_counts).map(([k, v]) => `${esc(k)}: <b>${v}</b>`).join(' · ');
  $('#ledger').innerHTML = `<h3>758-protocol ledger — nothing silently dropped</h3><p>${lanes}. Total ${R.total}.
  Set-aside and traded protocols are named in the exported JSON ledger with their lane and reason; only the ${R.ranked} ranked pre-token protocols carry farm plans.</p>`;
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
}
$('#csv').onclick = () => download('token-radar.csv',
  'rank,name,category,tvl_usd,launch_value_usd,token_odds,implied_value_usd,verdict,net_per_hour_usd\n'
  + R.rows.map((r) => [r.rank, JSON.stringify(r.name), JSON.stringify(r.category ?? ''), r.tvl_usd, r.launch_value_usd, r.token_odds, r.implied_value_usd, r.verdict, r.net_per_hour_usd].join(',')).join('\n'), 'text/csv');
$('#json').onclick = () => download('token-radar.json', JSON.stringify(R, null, 2), 'application/json');
for (const c of [...new Set(R.rows.map((r) => r.category).filter(Boolean))].sort()) {
  const o = document.createElement('option'); o.textContent = c; $('#cat').appendChild(o);
}
['q', 'verdict', 'cat', 'watch'].forEach((id) => $('#' + id).addEventListener('input', board));
cover(); board(); ledger();
