import { walkForward, fromSeason } from './src/backtest.js';
import { makeElo } from './src/elo.js';
import { brier, logLoss, calibration } from './src/metrics.js';
import { proportional, shin } from './src/margin.js';
import { syntheticMarket } from './src/market.js';
import { runLedger } from './src/ledger.js';
import { parseOddsCsv } from './src/oddscsv.js';

const $ = (id) => document.getElementById(id);
const EVAL_FROM = 2017;
const f3 = (x) => x.toFixed(3), pct = (x, d = 1) => (x * 100).toFixed(d) + '%';
const sd = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)); };

const COLORS = {
  'Chennai Super Kings': '#b8860b', 'Mumbai Indians': '#1f4e79', 'Kolkata Knight Riders': '#5b2a86', 'Royal Challengers Bengaluru': '#a9261e',
  'Rajasthan Royals': '#c2457c', 'Sunrisers Hyderabad': '#d2691e', 'Punjab Kings': '#8b1a1a', 'Delhi Capitals': '#2a6f97', 'Gujarat Titans': '#33415c',
  'Lucknow Super Giants': '#2f8f9d', 'Deccan Chargers': '#6b7a1f', 'Gujarat Lions': '#e07a1f', 'Pune Warriors': '#4a4a4a', 'Rising Pune Supergiant': '#7a4b8c', 'Kochi Tuskers Kerala': '#6e5a3a',
};
const SHORT = { 'Chennai Super Kings': 'CSK', 'Mumbai Indians': 'MI', 'Kolkata Knight Riders': 'KKR', 'Royal Challengers Bengaluru': 'RCB', 'Rajasthan Royals': 'RR', 'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PBKS', 'Delhi Capitals': 'DC', 'Gujarat Titans': 'GT', 'Lucknow Super Giants': 'LSG', 'Deccan Chargers': 'DCH', 'Gujarat Lions': 'GL', 'Pune Warriors': 'PWI', 'Rising Pune Supergiant': 'RPS', 'Kochi Tuskers Kerala': 'KTK' };

const S = { data: null, tuned: null, p: null, wf: null, synth: null, user: null, calModel: 'pLog', rule: 'elo', teams: new Set(['Chennai Super Kings', 'Mumbai Indians', 'Kolkata Knight Riders', 'Royal Challengers Bengaluru', 'Rajasthan Royals']) };

async function main() {
  const [d, p] = await Promise.all([fetch('data/matches.json').then((r) => r.json()), fetch('data/params.json').then((r) => r.json())]);
  S.data = d; S.tuned = { k: p.k, home: p.home, carry: p.carry }; S.p = { ...S.tuned };
  S.synth = syntheticMarket(d.matches);
  $('issue').textContent = `${d.matches.length} decided matches, 2008-${d.matches.at(-1).season}`;
  bindControls();
  refresh();
}

// both markets are only used from EVAL_FROM on, so no bet or score touches the 2008-2016 tuning window
const market = () => (S.user ? S.user.market : S.synth).map((m, i) => (S.data.matches[i].season >= EVAL_FROM ? m : null));

function refresh() {
  S.wf = walkForward(S.data.matches, S.p);
  renderBoard(); renderTimeline(); renderCal(); renderMargin(); renderLedger();
}

/* ---------- controls ---------- */
function bindControls() {
  for (const id of ['k', 'home', 'carry']) {
    const el = $(id); el.value = S.p[id];
    const show = () => ($('o-' + id).textContent = el.value);
    show();
    el.addEventListener('input', show);
    el.addEventListener('change', () => { S.p[id] = Number(el.value); refresh(); });
  }
  $('reset').addEventListener('click', () => {
    S.p = { ...S.tuned };
    for (const id of ['k', 'home', 'carry']) { $(id).value = S.p[id]; $('o-' + id).textContent = S.p[id]; }
    refresh();
  });
  for (const [id, out, fmt] of [['oa', 'o-oa', (v) => Number(v).toFixed(2)], ['ob', 'o-ob', (v) => Number(v).toFixed(2)], ['frac', 'o-frac', (v) => pct(Number(v), 0)], ['minedge', 'o-edge', (v) => pct(Number(v), 1)]]) {
    const el = $(id), show = () => ($(out).textContent = fmt(el.value));
    show(); el.addEventListener('input', () => { show(); id === 'oa' || id === 'ob' ? renderMargin() : renderLedger(); });
  }
  $('method').addEventListener('change', renderLedger);
  makeSwitch($('calsw'), [['pLog', 'Logistic'], ['pElo', 'Elo'], ['mkt', 'Market closing line (synthetic)']], () => S.calModel, (v) => { S.calModel = v; renderCal(); });
  makeSwitch($('rulesw'), [['elo', 'Elo model, bet at the opening price'], ['log', 'Logistic model, bet at the closing price']], () => S.rule, (v) => { S.rule = v; renderLedger(); });
  $('csv').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) loadCsv(await f.text()); });
  $('sample').addEventListener('click', () => {
    const rows = S.data.matches.filter((m) => m.season === 2023).slice(0, 30).map((m, i) => `${m.date},${m.a},${m.b},${(1.8 + (i % 5) * 0.05).toFixed(2)},${(2.0 - (i % 5) * 0.04).toFixed(2)}`);
    loadCsv('date,team_a,team_b,close_a,close_b\n' + rows.join('\n'), true);
  });
}

function makeSwitch(host, opts, get, set) {
  host.innerHTML = '';
  for (const [v, label] of opts) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = v;
    b.addEventListener('click', () => { set(v); sync(); });
    host.append(b);
  }
  const sync = () => host.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === get())));
  sync();
}

function loadCsv(text, demo = false) {
  try {
    const r = parseOddsCsv(text, S.data.matches, S.data.aliases);
    if (!r.matched) throw new Error('no rows matched a real match by date and teams');
    const early = r.market.filter((m, i) => m && S.data.matches[i].season < EVAL_FROM).length;
    S.user = { market: r.market, demo, hasOpen: r.market.some((m) => m && m.hasOpen) };
    if (!r.market.some((m, i) => m && S.data.matches[i].season >= EVAL_FROM)) throw new Error(`no rows fall in ${EVAL_FROM} or later`);
    $('upnote').textContent = `${r.matched} rows matched, ${r.bad} skipped (unmatched, bad odds or duplicates), ${early} ignored because they fall before ${EVAL_FROM}, the window my parameters were tuned on.` + (demo ? ' These are MADE-UP demo prices, not real odds.' : ' Treated as yours: I cannot verify them.');
  } catch (e) { S.user = null; $('upnote').textContent = 'Could not read that file: ' + e.message; }
  refresh();
}

/* ---------- box score ---------- */
function evalRows() {
  const m = S.data.matches, e = fromSeason(m, S.wf.preds, EVAL_FROM), mk = market();
  const rows = [
    { name: 'Coin flip', ps: e.ys.map(() => 0.5), ys: e.ys },
    { name: 'Elo', ps: e.ps('pElo'), ys: e.ys, model: true },
    { name: 'Logistic (rating gap, home, toss, venue)', ps: e.ps('pLog'), ys: e.ys, model: true },
  ];
  const idx = e.idx.filter((i) => mk[i]);
  const mkRow = (name, f, synth) => ({ name, synth, user: !synth, ps: idx.map((i) => f(mk[i])), ys: idx.map((i) => S.wf.preds[i].y) });
  if (idx.length) {
    if (S.user) {
      const fair = (o) => shin(o).p[0];
      const who = S.user.demo ? 'Made-up demo odds' : 'Your odds';
      if (S.user.hasOpen) rows.push(mkRow(`${who}, opening (Shin)`, (x) => fair(x.open)));
      rows.push(mkRow(`${who}, closing (Shin)`, (x) => fair(x.close)));
    } else {
      rows.push(mkRow('Opening line', (x) => x.fairOpen[0], true), mkRow('Closing line', (x) => x.fairClose[0], true));
    }
  }
  return rows;
}

// per-match scores, so differences between two forecasters can be paired match by match
const lossOf = (p, y) => { const q = Math.min(1 - 1e-12, Math.max(1e-12, p)); return -Math.log(y ? q : 1 - q); };
const sqOf = (p, y) => (p - y) ** 2;
function paired(A, B) { // A minus B, negative = A is better
  const d = (f) => A.ps.map((p, i) => f(p, A.ys[i]) - f(B.ps[i], B.ys[i]));
  const one = (f) => { const x = d(f), n = x.length, m = x.reduce((u, v) => u + v, 0) / n; return { mean: m, se: n > 1 ? sd(x) / Math.sqrt(n) : NaN }; };
  return { ll: one(lossOf), br: one(sqOf) };
}

function renderBoard() {
  const rows = evalRows(), [flip, elo, lgt] = rows;
  const bestLL = Math.min(...rows.filter((r) => r.model).map((r) => logLoss(r.ps, r.ys)));
  $('board').innerHTML = `<table><thead><tr><th>Forecaster</th><th>Matches</th><th>Log loss</th><th>Brier</th><th>&plusmn;SE of Brier (this row alone)</th></tr></thead><tbody>${rows.map((r) => {
    const sq = r.ps.map((p, i) => sqOf(p, r.ys[i])), ll = logLoss(r.ps, r.ys);
    const tag = r.synth ? ' <span class="tag synth">SYNTHETIC</span>' : r.user ? (S.user.demo ? ' <span class="tag synth">DEMO / MADE-UP</span>' : ' <span class="tag">YOURS</span>') : '';
    return `<tr class="${r.model && ll === bestLL ? 'best' : ''}"><td>${r.name}${tag}</td><td>${r.ps.length}</td><td>${f3(ll)}</td><td>${f3(brier(r.ps, r.ys))}</td><td>${f3(sd(sq) / Math.sqrt(sq.length))}</td></tr>`;
  }).join('')}</tbody></table>`;
  const cmp = [['Elo vs coin flip', elo, flip], ['Logistic vs coin flip', lgt, flip], ['Logistic vs Elo', lgt, elo]].map(([name, A, B]) => ({ name, ...paired(A, B) }));
  const cell = (o) => `${o.mean >= 0 ? '+' : '-'}${Math.abs(o.mean).toFixed(4)} &plusmn;${Number.isFinite(o.se) ? o.se.toFixed(4) : 'n/a'}`;
  $('paired').innerHTML = `<table><thead><tr><th>Paired difference (negative = better)</th><th>Log loss</th><th>Brier</th></tr></thead><tbody>${cmp.map((c) => `<tr><td>${c.name}</td><td class="${c.ll.mean > 0 ? 'neg' : ''}">${cell(c.ll)}</td><td class="${c.br.mean > 0 ? 'neg' : ''}">${cell(c.br)}</td></tr>`).join('')}</tbody></table>`;
  const e = flip.ps.length, best = cmp.slice(0, 2).reduce((u, v) => (v.ll.mean < u.ll.mean ? v : u));
  const clear = Number.isFinite(best.ll.se) && best.ll.mean < -2 * best.ll.se;
  const verdict = clear ? `Verdict: ${best.name.split(' ')[0]} beats a coin flip on log loss by more than two paired standard errors. ` : 'Verdict: no model is shown to beat a coin flip. IPL matches are close to 50/50, and the log-loss gap is not outside two paired standard errors. ';
  $('board-note').textContent = verdict + `Headline metric: log loss (the proper score the tuning used); Brier is shown too. Scored on the ${e} matches from ${EVAL_FROM} on. Elo's K, home edge and season carry-over were tuned on 2008-2016 only, so ${EVAL_FROM} onward is untouched by that tuning. The logistic model re-fits before every match on earlier matches only. The right-hand SE column describes one row alone and is not the error on a gap. The paired table is: it takes each match's score difference, then its standard error, so a gap smaller than about two of those is not evidence of anything.` + (S.p.k !== S.tuned.k || S.p.home !== S.tuned.home || S.p.carry !== S.tuned.carry ? ' You have moved the sliders, so these numbers are now partly tuned on the test window.' : '');
}

/* ---------- ratings timeline ---------- */
function teamSeries() {
  const series = new Map();
  for (const h of S.wf.history) {
    for (const [t, r] of [[h.a, h.ra], [h.b, h.rb]]) { if (!series.has(t)) series.set(t, []); series.get(t).push([h.i, r]); }
  }
  return series;
}

function renderTimeline() {
  const series = teamSeries(), m = S.data.matches, W = Math.max(320, Math.round($('timeline').parentElement.clientWidth)), H = Math.min(W < 600 ? 320 : 380, Math.max(220, Math.round(innerHeight * 0.85))), L = 40, R = 40, T = 12, B = 28;
  const chips = $('chips'); chips.innerHTML = '';
  [...series.keys()].sort((a, b) => series.get(b).length - series.get(a).length).forEach((t) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = SHORT[t] || t; b.title = t;
    b.style.borderColor = COLORS[t]; b.setAttribute('aria-pressed', String(S.teams.has(t)));
    if (S.teams.has(t)) b.style.background = COLORS[t];
    b.addEventListener('click', () => { S.teams.has(t) ? S.teams.delete(t) : S.teams.add(t); renderTimeline(); });
    chips.append(b);
  });
  let lo = 1500, hi = 1500;
  for (const t of S.teams) for (const [, r] of series.get(t) || []) { lo = Math.min(lo, r); hi = Math.max(hi, r); }
  lo = Math.floor((lo - 10) / 25) * 25; hi = Math.ceil((hi + 10) / 25) * 25;
  const x = (i) => L + (i / (m.length - 1)) * (W - L - R), y = (r) => T + (1 - (r - lo) / (hi - lo)) * (H - T - B);
  let g = '';
  for (let r = lo; r <= hi; r += 25) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(r)}" y2="${y(r)}"/>${r % 50 === 0 ? `<text class="lbl" x="${L - 6}" y="${y(r) + 4}" text-anchor="end">${r}</text>` : ''}`;
  const firstOf = new Map();
  m.forEach((mm, i) => { if (!firstOf.has(mm.season)) firstOf.set(mm.season, i); });
  for (const [s, i] of firstOf) if (s % 2 === 0) g += `<line class="grid" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}"/><text class="lbl" x="${x(i)}" y="${H - 8}" text-anchor="middle">${s}</text>`;
  g += `<line class="axis" x1="${L}" x2="${W - R}" y1="${y(1500)}" y2="${y(1500)}" stroke-dasharray="4 4"/>`;
  let lines = '';
  for (const t of S.teams) {
    const pts = series.get(t); if (!pts) continue;
    // One line per unbroken run of seasons, so a ban or a late entry isn't drawn as a straight line.
    const runs = [];
    pts.forEach((pt, k) => {
      if (!k || m[pt[0]].season - m[pts[k - 1][0]].season > 1) runs.push([]);
      runs.at(-1).push(pt);
    });
    for (const run of runs) lines += `<polyline class="draw" pathLength="1" fill="none" stroke="${COLORS[t]}" stroke-width="2" stroke-linejoin="round" points="${run.map(([i, r]) => `${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(' ')}"/>`;
    const [li, lr] = pts.at(-1);
    lines += `<text x="${x(li) + 4}" y="${y(lr) - 4}" fill="${COLORS[t]}" style="fill:${COLORS[t]};font-weight:700">${SHORT[t]}</text>`;
  }
  const svg = $('timeline');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = g + lines + `<line id="cross" class="axis" y1="${T}" y2="${H - B}" x1="-5" x2="-5"/>`;
  const readout = (ev) => {
    const box = svg.getBoundingClientRect(), px = ((ev.clientX - box.left) / box.width) * W;
    const i = Math.max(0, Math.min(m.length - 1, Math.round(((px - L) / (W - L - R)) * (m.length - 1))));
    $('cross').setAttribute('x1', x(i)); $('cross').setAttribute('x2', x(i));
    const vals = [...S.teams].map((t) => {
      const pts = series.get(t); let v = null;
      for (const [j, r] of pts) { if (j <= i) v = r; else break; }
      return v === null ? null : `${SHORT[t]} ${Math.round(v)}`;
    }).filter(Boolean);
    $('readout').textContent = `${m[i].date}: ${vals.join(', ') || 'no selected team has played yet'}`;
  };
  svg.onpointermove = readout; svg.onpointerdown = readout;
}

/* ---------- calibration ---------- */
function renderCal() {
  const e = fromSeason(S.data.matches, S.wf.preds, EVAL_FROM), mk = market();
  let ps, ys, label;
  if (S.calModel === 'mkt') {
    const idx = e.idx.filter((i) => mk[i]);
    ps = idx.map((i) => (S.user ? shin(mk[i].close).p[0] : mk[i].fairClose[0])); ys = idx.map((i) => S.wf.preds[i].y);
    label = S.user ? (S.user.demo ? 'MADE-UP demo closing odds, Shin' : 'your closing odds, Shin') : 'SYNTHETIC closing line';
  } else { ps = e.ps(S.calModel); ys = e.ys; label = S.calModel === 'pLog' ? 'logistic model' : 'Elo model'; }
  $('calsw').querySelector('[data-v=mkt]').textContent = S.user ? (S.user.demo ? 'Closing line (made-up demo)' : 'Your closing odds') : 'Market closing line (synthetic)';
  // as large as the column and the screen height allow; drawn 1:1 when small so labels stay readable
  const fit = Math.min($('calib').parentElement.clientWidth, Math.max(240, (innerHeight * 0.85 * 520) / 440));
  $('calib').style.cssText = `max-width:${Math.floor(fit)}px;margin:0 auto`;
  const bins = calibration(ps, ys, 10), W = Math.round(Math.max(300, Math.min(520, fit))), H = Math.round((W * 440) / 520), L = 46, B = 40, T = 12, R = 14, lo = 0.1, hi = 0.9;
  const x = (p) => L + ((p - lo) / (hi - lo)) * (W - L - R), y = (p) => T + (1 - (p - lo) / (hi - lo)) * (H - T - B);
  let g = '';
  for (let v = 0.1; v <= 0.9001; v += 0.1) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><line class="grid" y1="${T}" y2="${H - B}" x1="${x(v)}" x2="${x(v)}"/><text class="lbl" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text><text class="lbl" x="${x(v)}" y="${H - B + 16}" text-anchor="middle">${Math.round(v * 100)}%</text>`;
  g += `<line class="axis" x1="${x(lo)}" y1="${y(lo)}" x2="${x(hi)}" y2="${y(hi)}" stroke-dasharray="5 4"/><text class="lbl" x="${W / 2}" y="${H - 4}" text-anchor="middle">what the forecast said</text><text class="lbl" transform="translate(12 ${H / 2}) rotate(-90)" text-anchor="middle">how often that team won</text>`;
  let inside = 0;
  const dots = bins.map((b) => {
    const ok = Math.abs(b.freq - b.pred) <= 2 * b.se; /* bar is the +-2 SE band the forecast implies, drawn around the observed rate */ if (ok) inside++;
    const c = Math.min(0.9, Math.max(0.1, b.freq)), lo2 = Math.max(lo, b.freq - 2 * b.se), hi2 = Math.min(hi, b.freq + 2 * b.se);
    return `<line stroke="#1b1a17" stroke-width="1.5" x1="${x(b.pred)}" x2="${x(b.pred)}" y1="${y(lo2)}" y2="${y(hi2)}"/><circle cx="${x(b.pred)}" cy="${y(c)}" r="${4 + Math.sqrt(b.n) / 2.2}" fill="${ok ? '#2f6b4f' : '#a9261e'}" fill-opacity=".8" stroke="#1b1a17"><title>${b.n} matches; forecast ${pct(b.pred)}; won ${pct(b.freq)}</title></circle>`;
  }).join('');
  $('calib').setAttribute('viewBox', `0 0 ${W} ${H}`);
  $('calib').innerHTML = g + dots;
  $('calnote').textContent = `${label}, ${ps.length} matches from ${EVAL_FROM}. ${inside} of ${bins.length} dots are within two standard errors of the diagonal (green); red ones are not. Dot size is the number of matches. With bins this thin, the odd red dot is expected by chance.`;
}

/* ---------- margin playground ---------- */
function renderMargin() {
  const odds = [Number($('oa').value), Number($('ob').value)];
  $('o-oa').textContent = odds[0].toFixed(2); $('o-ob').textContent = odds[1].toFixed(2);
  const q = odds.map((o) => 1 / o), pp = proportional(odds), sh = shin(odds);
  const row = (n, i) => `<tr><td>${n}</td><td>${pct(q[i])}</td><td>${pct(pp[i], 2)}</td><td>${pct(sh.p[i], 2)}</td><td>${((sh.p[i] - pp[i]) * 100).toFixed(2)} pts</td></tr>`;
  $('margintable').innerHTML = `<table><thead><tr><th>Team</th><th>Price says</th><th>Proportional</th><th>Shin</th><th>Shin minus prop.</th></tr></thead><tbody>${row('A', 0)}${row('B', 1)}<tr><td>Total / margin</td><td>${pct(q[0] + q[1])}</td><td>100%</td><td>z = ${sh.z.toFixed(4)}</td><td></td></tr></tbody></table>`;
}

/* ---------- ledger ---------- */
function renderLedger() {
  const m = S.data.matches, mk = market(), covered = mk.filter(Boolean).length;
  const user = !!S.user;
  $('mkbanner').className = 'banner' + (user ? ' user' : '');
  $('mkbanner').textContent = user ? (S.user.demo ? 'Prices below are MADE-UP demo numbers' : 'Prices below are YOUR odds, unverified') : 'Prices below are SYNTHETIC, not real bookmaker odds';
  const isElo = S.rule === 'elo';
  const probs = S.wf.preds.map((p) => (isElo ? p.pElo : p.pLog));
  const at = isElo ? 'open' : 'close';
  const r = runLedger(m, probs, mk, { at, method: $('method').value, fraction: Number($('frac').value), minEdge: Number($('minedge').value) });
  const s = r.summary, n = s.n;
  const seRoi = s.seRoi, seClv = s.seClv;
  const tile = (v, l, neg) => `<div class="tile"><b class="${neg ? 'neg' : ''}">${v}</b><span>${l}</span></div>`;
  const noClv = !isElo ? ' (n/a)' : '';
  $('ledgerboard').innerHTML = `<div class="tiles">${tile(n, 'paper bets')}${tile(Math.round(s.bank), 'bankroll from 1000', s.bank < 1000)}${tile(n ? pct(s.roi) : '-', 'return on staked' + (n > 1 ? ' &plusmn;' + pct(seRoi, 0) : ''), s.roi < 0)}${isElo ? tile(n ? pct(s.meanClv, 2) : '-', 'mean CLV' + (n > 1 ? ' &plusmn;' + pct(seClv, 2) : ''), s.meanClv < 0) : tile('n/a', 'CLV: bet is placed at the close')}${isElo ? tile(n ? pct(s.shareBeatClose, 0) : '-', 'beat the close') : ''}</div>`;
  $('ledgernote').textContent = ledgerNote(isElo, user, covered, n, s, seRoi, seClv, noClv);
  // bankroll curve
  const W = Math.max(320, Math.round($('bank').parentElement.clientWidth)), H = W < 600 ? 220 : 260, L = 46, R = 12, T = 10, B = 24, pts = r.curve;
  const svg = $('bank');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (pts.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">No bets clear the minimum edge. Lower it.</text>`; renderTable(r, m, isElo); return; }
  const vals = pts.map((p) => p.bank), lo = Math.min(1000, ...vals) * 0.97, hi = Math.max(1000, ...vals) * 1.03;
  const x = (k) => L + (k / (pts.length - 1)) * (W - L - R), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + ((hi - lo) * k) / 4; g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="lbl" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`; }
  g += `<line class="axis" x1="${L}" x2="${W - R}" y1="${y(1000)}" y2="${y(1000)}" stroke-dasharray="4 4"/><text class="lbl" x="${W / 2}" y="${H - 6}" text-anchor="middle">bet number (paper money, start 1000)</text>`;
  svg.innerHTML = g + `<polyline class="draw" fill="none" stroke="${s.bank >= 1000 ? '#2f6b4f' : '#a9261e'}" stroke-width="2" points="${pts.map((p, k) => `${x(k).toFixed(1)},${y(p.bank).toFixed(1)}`).join(' ')}"/>`;
  renderTable(r, m, isElo);
}

function ledgerNote(isElo, user, covered, n, s, seRoi, seClv) {
  if (!n) return `No bets at these settings. ${covered} matches have prices.`;
  const out = [];
  if (!user) out.push('Everything here is measured against my invented market. A profit means my invented prices were worse than the data, not that anyone could win money.');
  if (isElo) {
    out.push(`Mean CLV is ${pct(s.meanClv, 2)} (±${pct(seClv, 2)}): ${s.meanClv < 0 ? 'negative, which is mostly the margin I pay by betting at a marked-up price and being judged against the margin-free close' : 'positive, but check the error bar'}.` + (user && !S.user.hasOpen ? ' Your file has no opening odds, so open equals close and this CLV only measures the margin.' : ''));
  } else out.push('This model sees the toss, so it bets at the closing price, after the toss. There is no CLV to claim: the only test is profit, and profit over a few hundred bets is mostly noise.');
  out.push((n < 2 ? `Only ${n} bet: too few to say anything.` : `Return on staked is ${pct(s.roi)} with a standard error of about ${pct(seRoi, 0)} over ${n} bets: ${Math.abs(s.roi) < 2 * seRoi ? 'that is indistinguishable from zero.' : 'outside two standard errors, though remember the market is synthetic.'}`));
  return out.join(' ');
}

function renderTable(r, m, isElo) {
  const rows = r.bets.slice(-40).reverse().map((b) => {
    const g = m[b.i], pick = b.side === 0 ? g.a : g.b;
    return `<tr><td>${g.date}</td><td>${SHORT[g.a]} v ${SHORT[g.b]}</td><td>${SHORT[pick]}</td><td>${b.odds.toFixed(2)}</td><td>${pct(b.p, 0)}</td><td>${pct(b.edge, 1)}</td><td>${b.stake.toFixed(1)}</td><td class="${b.won ? 'win' : 'loss'}">${b.won ? '+' : ''}${b.pnl.toFixed(1)}</td><td>${isElo ? pct(b.clv, 1) : 'n/a'}</td></tr>`;
  }).join('');
  $('bets').innerHTML = `<thead><tr><th>Date</th><th>Match</th><th>Pick</th><th>Odds</th><th>My prob.</th><th>Edge</th><th>Stake</th><th>P/L</th><th>CLV</th></tr></thead><tbody>${rows}</tbody>`;
}

let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => S.wf && (renderTimeline(), renderCal(), renderLedger()), 150); });

main().catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<p style="padding:20px">Could not load data: ${e.message}</p>`); });
