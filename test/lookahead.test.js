import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { walkForward } from '../src/backtest.js';
import { syntheticMarket } from '../src/market.js';
import { runLedger } from '../src/ledger.js';

const { matches } = JSON.parse(readFileSync(new URL('../data/matches.json', import.meta.url)));
const sub = matches.slice(0, 400);
const params = { k: 10, home: 30, carry: 0.8 };
const flip = (m) => ({ ...m, winner: m.winner === m.a ? m.b : m.a });
const K = 250;

const sameUpTo = (x, y, n) => {
  for (let i = 0; i < n; i++) assert.deepEqual(x[i], y[i], `prediction ${i} changed`);
};

test('changing the result of match K, or anything after it, cannot change predictions 0..K', () => {
  const base = walkForward(sub, params).preds;
  const changed = sub.map((m, i) => (i >= K ? flip(m) : m));
  const alt = walkForward(changed, params).preds;
  // preds[i].y is the label itself, so compare the forecasts, features and fitted weights only
  const strip = (ps) => ps.map(({ pElo, pLog, x, w }) => ({ pElo, pLog, x, w }));
  sameUpTo(strip(base), strip(alt), K + 1); // match K is predicted before its own result is known
});

test('changing a future toss or venue cannot change earlier predictions either', () => {
  const base = walkForward(sub, params).preds;
  const changed = sub.map((m, i) => (i > K ? { ...m, tossWinner: m.b, tossDecision: 'bat', venue: 'Elsewhere' } : m));
  const alt = walkForward(changed, params).preds;
  const strip = (ps) => ps.map(({ pElo, pLog, x, w }) => ({ pElo, pLog, x, w }));
  sameUpTo(strip(base), strip(alt), K + 1);
});

test('negative control: changing a PAST result does change later predictions', () => {
  const base = walkForward(sub, params).preds;
  const changed = sub.map((m, i) => (i === 100 ? flip(m) : m));
  const alt = walkForward(changed, params).preds;
  assert.notEqual(base[K].pElo, alt[K].pElo);
  assert.notEqual(base[K].pLog, alt[K].pLog);
});

test('negative control: a fit-on-everything model would fail this test', () => {
  // Train the weights on all outcomes (the classic leak) and show the early prediction now depends on the future.
  const leaky = (ms) => {
    const { preds } = walkForward(ms, params);
    return preds[ms.length - 1].w[0]; // final weights, trained on every earlier result
  };
  const a = leaky(sub);
  const b = leaky(sub.map((m, i) => (i === 10 ? flip(m) : m)));
  assert.notEqual(a, b);
});

test('synthetic market and paper ledger: earlier bets are unchanged by later results', () => {
  const run = (ms) => {
    const wf = walkForward(ms, params);
    const mk = syntheticMarket(ms);
    return runLedger(ms, wf.preds.map((p) => p.pElo), mk, { at: 'open' }).bets;
  };
  const a = run(sub), b = run(sub.map((m, i) => (i >= K ? flip(m) : m)));
  const early = (bets) => bets.filter((x) => x.i < K);
  assert.ok(early(a).length > 5);
  assert.deepEqual(early(a), early(b));
});
