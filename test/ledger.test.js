import test from 'node:test';
import assert from 'node:assert/strict';
import { kelly, edge } from '../src/kelly.js';
import { runLedger } from '../src/ledger.js';
import { parseOddsCsv } from '../src/oddscsv.js';
import { syntheticMarket, SYNTH } from '../src/market.js';
import { shin } from '../src/margin.js';

test('kelly: p 0.6 at 2.0 stakes 20%; no edge stakes nothing', () => {
  assert.ok(Math.abs(kelly(0.6, 2) - 0.2) < 1e-12);
  assert.equal(kelly(0.4, 2), 0);
  assert.ok(Math.abs(edge(0.6, 2) - 0.2) < 1e-12);
});

const ms = [
  { a: 'X', b: 'Y', winner: 'X' },
  { a: 'X', b: 'Y', winner: 'Y' },
  { a: 'X', b: 'Y', winner: 'X' },
];

test('ledger arithmetic: stake, settlement, bankroll, CLV, and the skip rule', () => {
  const mk = { open: [2.1, 1.9], close: [2.0, 2.0] };
  // p=0.6 on X at 2.1: edge 0.26, kelly 0.26/1.1, quarter Kelly = 0.0591 -> capped at 0.05
  const r = runLedger(ms.slice(0, 1), [0.6], [mk], { fraction: 0.25, cap: 0.05, minEdge: 0.02, bank0: 1000 });
  assert.equal(r.bets.length, 1);
  assert.ok(Math.abs(r.bets[0].stake - 50) < 1e-9);
  assert.ok(Math.abs(r.bets[0].pnl - 55) < 1e-9);
  assert.ok(Math.abs(r.summary.bank - 1055) < 1e-9);
  // closing fair prob of X is 0.5, taken 2.1 -> CLV = 2.1 * 0.5 - 1 = 0.05
  assert.ok(Math.abs(r.bets[0].clv - 0.05) < 1e-9);
  // p = 0.5 at 2.1 / 1.9 has edge 0.05 on X: bet. At p = 0.47 no side clears 2%: skip.
  assert.equal(runLedger(ms.slice(0, 1), [0.47], [mk]).bets.length, 0);
});

test('a lost bet loses exactly the stake; matches without odds are skipped', () => {
  const mk = { open: [2.1, 1.9], close: [2.0, 2.0] };
  const r = runLedger(ms, [0.6, 0.6, 0.6], [mk, null, mk], { cap: 0.05 });
  assert.equal(r.bets.length, 2);
  assert.ok(r.bets.every((b) => b.won));
});

test('synthetic market: deterministic, carries a margin, and Shin recovers the known fair prob exactly', () => {
  const matches = Array.from({ length: 200 }, (_, i) => ({
    a: 'X' + (i % 5), b: 'Y' + (i % 3), season: 2010 + Math.floor(i / 50), home: null, venue: 'V',
    tossWinner: i % 2 ? 'X' + (i % 5) : 'Y' + (i % 3), tossDecision: 'field', winner: i % 3 ? 'X' + (i % 5) : 'Y' + (i % 3),
  }));
  const m1 = syntheticMarket(matches), m2 = syntheticMarket(matches);
  assert.deepEqual(m1, m2);
  const other = syntheticMarket(matches, { ...SYNTH, seed: 1 });
  assert.notDeepEqual(m1[150].fairClose, other[150].fairClose); // negative control: seed matters
  const k = m1[150];
  assert.ok(1 / k.close[0] + 1 / k.close[1] > 1.01);
  assert.ok(Math.abs(shin(k.close).p[0] - k.fairClose[0]) < 1e-9);
});

test('user odds csv: matches by date and team set, handles flipped order and old names', () => {
  const matches = [{ date: '2013-04-03', a: 'Delhi Capitals', b: 'Mumbai Indians' }];
  const csv = 'date,team_a,team_b,close_a,close_b\n2013-04-03,Mumbai Indians,Delhi Daredevils,1.8,2.1\n2013-04-04,A,B,2,2\n';
  const r = parseOddsCsv(csv, matches, { 'Delhi Daredevils': 'Delhi Capitals' });
  assert.equal(r.matched, 1);
  assert.equal(r.bad, 1);
  assert.deepEqual(r.market[0].close, [2.1, 1.8]); // flipped to match a/b order
  assert.throws(() => parseOddsCsv('date,team_a\n', matches), /missing column/);
});

test('duplicate csv rows for one match are counted once (first wins)', () => {
  const matches = [{ date: '2013-04-03', a: 'X', b: 'Y' }];
  const csv = 'date,team_a,team_b,close_a,close_b\n2013-04-03,X,Y,1.8,2.1\n2013-04-03,Y,X,3.0,1.4\n';
  const r = parseOddsCsv(csv, matches);
  assert.equal(r.matched, 1);
  assert.equal(r.bad, 1);
  assert.deepEqual(r.market[0].close, [1.8, 2.1]);
});

test('stake-weighted ROI standard error: matches a hand calculation; NaN below two bets', () => {
  const mk = { open: [2.0, 2.0], close: [2.0, 2.0] };
  const ms = [{ a: 'X', b: 'Y', winner: 'X' }, { a: 'X', b: 'Y', winner: 'Y' }, { a: 'X', b: 'Y', winner: 'X' }];
  const r = runLedger(ms, [0.6, 0.6, 0.6], [mk, mk, mk], { fraction: 1, cap: 0.05, minEdge: 0.0 });
  const b = r.bets, roi = r.summary.roi, staked = b.reduce((a, x) => a + x.stake, 0);
  const se = Math.sqrt((3 / 2) * b.reduce((a, x) => a + (x.pnl - roi * x.stake) ** 2, 0)) / staked;
  assert.ok(Math.abs(r.summary.seRoi - se) < 1e-12);
  assert.ok(Number.isNaN(runLedger(ms.slice(0, 1), [0.6], [mk]).summary.seRoi));
});
