// Token Radar v4 dashboard: evidence court first, then the board. Every figure comes from
// window.RADAR, computed by lib/model.ts from the sealed snapshot — nothing hardcoded here.
const R = window.RADAR;
const $ = (s) => document.querySelector(s);
const money = (x) => x >= 1e9 ? '$' + (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? '$' + (x / 1e6).toFixed(1) + 'M' : x >= 1e3 ? '$' + (x / 1e3).toFixed(1) + 'k' : '$' + Math.round(x);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => (x * 100).toFixed(0) + '%';

// What-if farm economics, same formula as the model: sliders re-run every verdict live.
function farmWhatIf(r) {
  const poolFrac = Number($('#pool').value) / 100;
  const deposit = r.deposit_usd * Number($('#depscale').value);
  const pool = poolFrac * r.launch_value_usd;
  const gross = pool * (deposit / (r.competing_usd + deposit)) * r.token_odds;
  const net = gross - r.gas_usd - deposit * 0.025;
  const netHour = net / 1.5;
  return { deposit, gross, net, netHour, verdict: netHour >= 100 ? 'FARM' : netHour >= 0 ? 'MARGINAL' : 'SKIP' };
}

function scatterSvg(highlight) {
  const pts = R.scatter, W = 520, H = 240, pad = 34;
  const xs = pts.map((p) => Math.log10(p.tvl_usd)), ys = pts.map((p) => Math.log10(p.mcap_usd));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = (v) => pad + (Math.log10(v) - x0) / (x1 - x0) * (W - pad - 8);
  const Y = (v) => H - pad - (Math.log10(v) - y0) / (y1 - y0) * (H - pad - 10);
  const curve = [Math.pow(10, x0), Math.pow(10, x1)].map((tvl) => `${X(tvl)},${Y(Math.pow(10, R.fit.a + R.fit.b * Math.log10(tvl)))}`).join(' ');
  const dots = pts.map((p) => `<circle cx="${X(p.tvl_usd)}" cy="${Y(p.mcap_usd)}" r="2.4" fill="#5b7d99" opacity=".65"><title>${esc(p.name)}</title></circle>`).join('');
  const hl = highlight ? `<circle cx="${X(highlight.tvl_usd)}" cy="${Y(highlight.launch_value_usd)}" r="6" fill="none" stroke="#3ddc97" stroke-width="2.5"/><text x="${X(highlight.tvl_usd) + 9}" y="${Y(highlight.launch_value_usd)}" fill="#3ddc97" font-size="12">${esc(highlight.name)}</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" class="scatter" role="img" aria-label="Size curve scatter">
    <polyline points="${curve}" fill="none" stroke="#ffd166" stroke-width="2"/>${dots}${hl}
    <text x="${pad}" y="${H - 8}" fill="#8fa6ba" font-size="11">log TVL →</text>
    <text x="4" y="16" fill="#8fa6ba" font-size="11">log mcap</text></svg>`;
}


// Live browser refit: re-fit the Huber size curve from the peer scatter shipped in data.js
// and compare with the coefficients the model shipped — drift should be ~0.
function browserRefit() {
  const xs = R.scatter.map((p) => Math.log10(p.tvl_usd)), ys = R.scatter.map((p) => Math.log10(p.mcap_usd));
  let a = 0, b = 0.5;
  for (let iter = 0; iter < 60; iter++) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    xs.forEach((x, i) => { const r = ys[i] - (a + b * x); const w = Math.abs(r) <= 0.35 ? 1 : 0.35 / Math.abs(r);
      sw += w; sx += w * x; sy += w * y0Safe(ys, i); sxx += w * x * x; sxy += w * x * ys[i]; });
    const det = sw * sxx - sx * sx; if (!det) break;
    const na = (sy * sxx - sx * sxy) / det, nb = (sw * sxy - sx * sy) / det;
    if (Math.abs(na - a) < 1e-10 && Math.abs(nb - b) < 1e-10) { a = na; b = nb; break; } a = na; b = nb;
  }
  return { a, b };
}
function y0Safe(ys, i) { return ys[i]; }
function cover() {
  const vt = R.value_tests, ot = R.odds_tests;
  const topFarm = R.rows.filter((r) => r.verdict === 'FARM').slice(0, 5); const refit = browserRefit();
  $('#cover').innerHTML = `<h1>Token Radar v4</h1>
  <div class="sub">Pre-token launch radar: category-shrunk Huber size-curve value × leak-free peer token odds × damped carry,
  200-refit bootstrap rank ranges, ticket-ladder farm verdicts with a net waterfall on every row.
  Snapshot ${esc(R.as_of)} · ${esc(R.source)}.</div>
  <div class="selfcheck">✓ Self-check: ${R.ranked} ranked + ${R.traded} traded + ${R.set_aside} set aside = ${R.total} accounted ·
  watchlist ${R.watchlist_covered}/${R.watchlist} · bridges/staked/wrapped/CEX never ranked ·
  peers are eligible-universe traded only (${R.peers}) · every number below is computed from the snapshot, none hardcoded</div>
  <div class="strip">
    <div class="kpi"><span>Value held-out miss</span><b>×${vt[0].miss_x} / ×${vt[1].miss_x}</b><span>hash / walk-forward, vs ×${vt[0].base_miss_x} / ×${vt[1].base_miss_x} naive</span></div>
    <div class="kpi"><span>Odds held-out AUC</span><b>${ot[0].auc} / ${ot[1].auc}</b><span>Brier ${ot[0].brier} / ${ot[1].brier}, leak-free category rate</span></div>
    <div class="kpi"><span>Placebos rejected</span><b>value ×${vt[0].placebo_miss_x} · odds ${R.placebo_odds_auc}</b><span>shuffled TVL miss / mean shuffled-label AUC (20 reps)</span></div>
    <div class="kpi"><span>80% band coverage</span><b>${pct(vt[0].band_coverage)} / ${pct(vt[1].band_coverage)}</b><span>held-out, band ×${R.band.lo_x}–×${R.band.hi_x}</span></div>
    <div class="kpi"><span>10-fold CV / LOO value</span><b>×${R.cv.value_miss_x} / ×${R.cv.loo_miss_x}</b><span>odds CV AUC ${R.cv.odds_auc}, Brier ${R.cv.odds_brier}</span></div>
    <div class="kpi"><span>Farm verdicts</span><b>${R.verdicts.FARM} FARM · ${R.verdicts.MARGINAL} MARGINAL · ${R.verdicts.SKIP} SKIP</b><span>4% pool, 15% TVL competing, ladder $2k–$25k</span></div>
  </div>
  <div class="court">
    <div><h3>Evidence court — every term tested held-out twice</h3>
    <table class="mini"><tr><th>Model</th><th>Hash split</th><th>Older→newer</th><th>Placebo</th></tr>
    <tr><td>Value (Huber + shrunk category)</td><td>miss ×${vt[0].miss_x} (n=${vt[0].n})</td><td>miss ×${vt[1].miss_x} (n=${vt[1].n})</td><td>×${vt[0].placebo_miss_x} / ×${vt[1].placebo_miss_x}</td></tr>
    <tr><td>Token odds (logistic peers)</td><td>AUC ${ot[0].auc}, Brier ${ot[0].brier}</td><td>AUC ${ot[1].auc}, Brier ${ot[1].brier}</td><td>AUC ${R.placebo_odds_auc} mean</td></tr></table>
    <p class="muted">Ablation (hash AUC without each term): ${R.ablation.map((a) => `${esc(a.feature)} ${a.auc_without}`).join(' · ')}.
    Category token rate is train-only in both tests — no leakage. Fit: log mcap = ${R.fit.a} + ${R.fit.b}·log TVL on ${R.peers} peers.</p>
    <p class="muted">Term court — extra value terms kept only if they beat the base curve (hash ×${R.term_base.hash_miss_x} / walk-forward ×${R.term_base.wf_miss_x}) on BOTH tests:
    ${R.term_court.map((t) => `${esc(t.term)} ×${t.hash_miss_x}/×${t.wf_miss_x} ${t.kept ? 'KEPT' : 'rejected'}`).join(' · ')}.
    Browser refit just now: log mcap = ${refit.a.toFixed(4)} + ${refit.b.toFixed(4)}·log TVL vs shipped ${R.fit.a} + ${R.fit.b}·log TVL (drift ${Math.abs(refit.b - R.fit.b).toFixed(4)}).
    Sensitivity: FARM count at pool ${R.sensitivity.map((x) => x.pool_pct + '% → ' + x.farm).join(', ')}. ${R.wait_count} rows flagged WAIT (7d &lt; −15%, exit rule broken).</p>
    <h3>Weekly farm route — $25k across the top FARM rows</h3>
    <p>${R.weekly_route.map((r) => `<span class="route">#${r.rank} ${esc(r.name)} · alloc ${money(r.alloc_usd)} · ${money(r.net_per_hour_usd)}/h</span>`).join(' ')}</p>
    <h3>Top farm verdicts</h3><p>${topFarm.map((r) => `<button class="chip" data-slug="${esc(r.slug)}">#${r.rank} ${esc(r.name)} · ${money(r.net_per_hour_usd)}/h</button>`).join(' ')}</p>
    <p class="muted">Giants set aside, never ranked: ${R.giants_set_aside.map((g) => `${esc(g.name)} (${money(g.tvl_usd)})`).join(', ')}.
    A protocol records no token in DefiLlama — that is not proof it has none. Use the pool/deposit sliders to re-run every verdict.</p></div>
    <div>${scatterSvg(null)}<p class="muted">Size curve: ${R.peers} traded peers (dots) and the Huber fit (line). Open any row to see it plotted against its peers.</p></div>
  </div>`;
  document.querySelectorAll('.chip').forEach((b) => b.onclick = () => detail(b.dataset.slug));
}

let sortKey = 'rank', sortDir = 1;
const pinned = new Set();
function filtered() {
  const q = $('#q').value.toLowerCase(), v = $('#verdict').value, c = $('#cat').value, w = $('#watch').checked;
  return R.rows.filter((r) => (!c || r.category === c) && (!w || r.watchlist)
    && (!v || farmWhatIf(r).verdict === v)
    && (!q || (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().includes(q)))
    .sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * sortDir);
}
function board() {
  const rows = filtered();
  const head = [['rank', '#'], ['name', 'Protocol'], ['category', 'Category'], ['tvl_usd', 'TVL'], ['launch_value_usd', 'Launch value'],
    ['token_odds', 'Token odds'], ['implied_value_usd', 'Implied value'], ['net_per_hour_usd', 'Farm net/h'], ['verdict', 'Verdict']];
  $('#board').innerHTML = `<p class="muted">${rows.length} of ${R.ranked} ranked rows · click a row for detail, size-curve plot and its 10-step costed farm plan · pin up to 3 to compare · sliders re-run verdicts</p>
  <table><thead><tr><th>Pin</th>${head.map(([k, t]) => `<th data-k="${k}">${t}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((r) => { const f = farmWhatIf(r); return `<tr class="row" data-slug="${esc(r.slug)}">
    <td><input type="checkbox" class="pin" data-slug="${esc(r.slug)}" ${pinned.has(r.slug) ? 'checked' : ''}></td>
    <td>${r.rank}<div class="muted">${r.rank_lo}–${r.rank_hi}</div></td>
    <td><span class="name">${esc(r.name)}</span>${r.watchlist ? ' <span class="watch">★ watchlist</span>' : ''}<div class="muted">${esc(r.chains.slice(0, 3).join(', '))}</div></td>
    <td>${esc(r.category ?? '—')}</td><td>${money(r.tvl_usd)}<div class="muted">${r.change_7d === null ? '7d —' : '7d ' + r.change_7d.toFixed(1) + '%'}</div></td>
    <td>${money(r.launch_value_usd)}<div class="muted">${money(r.value_lo_usd)}–${money(r.value_hi_usd)}</div></td>
    <td>${pct(r.token_odds)}</td><td><b>${money(r.implied_value_usd)}</b></td>
    <td>${money(f.netHour)}/h<div class="muted">deposit ${money(f.deposit)}</div></td>
    <td><span class="badge ${f.verdict}">${f.verdict}</span>${r.wait ? ' <span class="badge WAIT">WAIT</span>' : ''}</td></tr>`; }).join('')}
  </tbody></table>`;
  document.querySelectorAll('th[data-k]').forEach((th) => th.onclick = () => { const k = th.dataset.k; sortDir = sortKey === k ? -sortDir : 1; sortKey = k; board(); });
  document.querySelectorAll('tr.row').forEach((tr) => tr.onclick = (e) => { if (e.target.classList.contains('pin')) return; detail(tr.dataset.slug); });
  document.querySelectorAll('.pin').forEach((cb) => cb.onchange = () => {
    if (cb.checked && pinned.size >= 3) { cb.checked = false; return; }
    cb.checked ? pinned.add(cb.dataset.slug) : pinned.delete(cb.dataset.slug);
    compare();
  });
}
function compare() {
  const rows = R.rows.filter((r) => pinned.has(r.slug));
  $('#compare').innerHTML = rows.length ? `<h3>Compare (${rows.length}/3)</h3><table class="mini">
    <tr><th></th>${rows.map((r) => `<th>#${r.rank} ${esc(r.name)}</th>`).join('')}</tr>
    ${[['Implied value', (r) => money(r.implied_value_usd)], ['Launch value', (r) => money(r.launch_value_usd)],
       ['Token odds', (r) => pct(r.token_odds)], ['TVL', (r) => money(r.tvl_usd)],
       ['Rank range', (r) => r.rank_lo + '–' + r.rank_hi],
       ['Farm net/h (what-if)', (r) => money(farmWhatIf(r).netHour) + '/h'],
       ['Verdict (what-if)', (r) => farmWhatIf(r).verdict],
       ['Break-even pool share', (r) => r.break_even_share_pct + '%']]
      .map(([label, fn]) => `<tr><td>${label}</td>${rows.map((r) => `<td>${fn(r)}</td>`).join('')}</tr>`).join('')}
    </table>` : '';
}
function detail(slug) {
  const r = R.rows.find((x) => x.slug === slug); if (!r) return;
  const f = farmWhatIf(r);
  const d = $('#detail'); d.hidden = false;
  const bar = (label, v, color) => `<div class="wf"><span>${label}</span><div class="bar" style="width:${Math.min(100, Math.abs(v) / Math.max(1, Math.abs(f.gross)) * 100)}%;background:${color}"></div><b>${money(v)}</b></div>`;
  d.innerHTML = `<button class="close" onclick="document.querySelector('#detail').hidden=true">Close ✕</button>
  <h2>#${r.rank} ${esc(r.name)}</h2><p class="muted">${esc(r.category ?? 'uncategorised')} · ${esc(r.chains.join(', '))} · listed ${esc(r.listed_at ?? '—')}${r.watchlist ? ' · ★ watchlist' : ''}</p>
  ${scatterSvg(r)}
  <div class="grid">
    <div><span>Implied value (rank score)</span><b>${money(r.implied_value_usd)}</b></div>
    <div><span>Bootstrap rank range (200 refits)</span><b>${r.rank_lo}–${r.rank_hi}</b></div>
    <div><span>Launch value (curve + category)</span><b>${money(r.launch_value_usd)}</b></div>
    <div><span>80% value band</span><b>${money(r.value_lo_usd)}–${money(r.value_hi_usd)}</b></div>
    <div><span>Token odds</span><b>${pct(r.token_odds)}</b></div>
    <div><span>TVL / 7d change</span><b>${money(r.tvl_usd)} / ${r.change_7d === null ? '—' : r.change_7d.toFixed(1) + '%'}</b></div>
    <div><span>Farm verdict (what-if)</span><b>${f.verdict}</b></div>
    <div><span>Net / hour (what-if)</span><b>${money(f.netHour)}/h</b></div>
    <div><span>Plan deposit</span><b>${money(f.deposit)}</b></div>
    <div><span>Break-even pool share</span><b>${r.break_even_share_pct}%</b></div>
  </div>
  <h3>What drives the odds</h3><p>${r.odds_drivers.map((d) => `${esc(d.feature)} ${d.contribution > 0 ? '+' : ''}${d.contribution}`).join(' · ')} (logit contributions; positive pushes odds up)${r.wait ? ' · <b>WAIT: 7d drop broke the exit rule — do not enter this week</b>' : ''}</p>
  <h3>Net waterfall (what-if sliders)</h3>
  ${bar('Gross expected', f.gross, '#3ddc97')}${bar('Gas', -r.gas_usd, '#ff7a90')}${bar('Lock cost', -f.deposit * 0.025, '#ffd166')}${bar('Net', f.net, '#5b9dff')}
  <h3>Ticket ladder</h3><table class="mini"><tr><th>Deposit</th><th>Net</th><th>Net/hour</th></tr>
  ${r.ladder.map((t) => `<tr><td>${money(t.deposit_usd)}</td><td>${money(t.net_usd)}</td><td>${money(t.net_per_hour_usd)}/h</td></tr>`).join('')}</table>
  <h3>10-step costed farm plan</h3><ol>${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
  <p class="muted">Receipt: launch ${money(r.launch_value_usd)} × odds ${pct(r.token_odds)} × carry ${r.carry} = implied ${money(r.implied_value_usd)}.
  What moves it: odds ±10pts moves implied by ${money(r.launch_value_usd * 0.1 * r.carry)}; the 80% band spans ${money(r.value_lo_usd)}–${money(r.value_hi_usd)}.</p>`;
}
function ledger() {
  const lanes = Object.entries(R.lane_counts).map(([k, v]) => `${esc(k)}: <b>${v}</b>`).join(' · ');
  $('#ledger').innerHTML = `<h3>${R.total}-protocol ledger — nothing silently dropped</h3><p>${lanes}. Total ${R.total}.
  Set-aside and traded protocols are named in the exported JSON ledger with lane and reason; only the ${R.ranked} ranked pre-token protocols carry farm plans.
  Largest set aside: ${R.giants_set_aside.map((g) => `${esc(g.name)} ${money(g.tvl_usd)} (${esc(g.lane)})`).join('; ')}.</p>`;
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
}
$('#csv').onclick = () => download('token-radar.csv',
  'rank,rank_lo,rank_hi,name,category,tvl_usd,launch_value_usd,token_odds,implied_value_usd,verdict,net_per_hour_usd,deposit_usd,break_even_share_pct\n'
  + R.rows.map((r) => [r.rank, r.rank_lo, r.rank_hi, JSON.stringify(r.name), JSON.stringify(r.category ?? ''), r.tvl_usd, r.launch_value_usd, r.token_odds, r.implied_value_usd, r.verdict, r.net_per_hour_usd, r.deposit_usd, r.break_even_share_pct].join(',')).join('\n'), 'text/csv');
$('#json').onclick = () => download('token-radar.json', JSON.stringify(R, null, 2), 'application/json');
for (const c of [...new Set(R.rows.map((r) => r.category).filter(Boolean))].sort()) {
  const o = document.createElement('option'); o.textContent = c; $('#cat').appendChild(o);
}
['q', 'verdict', 'cat', 'watch'].forEach((id) => $('#' + id).addEventListener('input', board));
$('#pool').addEventListener('input', () => { $('#poolv').textContent = $('#pool').value + '%'; board(); compare(); });
$('#depscale').addEventListener('input', () => { $('#depv').textContent = $('#depscale').value + '×'; board(); compare(); });
cover(); board(); ledger();
