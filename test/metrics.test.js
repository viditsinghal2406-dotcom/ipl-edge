import test from 'node:test';
import assert from 'node:assert/strict';
import { brier, logLoss, calibration } from '../src/metrics.js';
import { makeRng } from '../src/rng.js';

test('brier and log loss on hand-checkable inputs', () => {
  assert.equal(brier([1, 0], [1, 0]), 0);
  assert.equal(brier([0.5, 0.5], [1, 0]), 0.25);
  assert.ok(Math.abs(logLoss([0.5, 0.5], [1, 0]) - Math.LN2) < 1e-12);
  assert.ok(Math.abs(logLoss([0.8], [1]) + Math.log(0.8)) < 1e-12);
});

test('log loss does not blow up on a confident miss', () => {
  assert.ok(Number.isFinite(logLoss([0], [1])));
});

function simulate(n, probOf, seed) {
  const r = makeRng(seed), ps = [], ys = [];
  for (let i = 0; i < n; i++) { const p = r.next(); ps.push(probOf(p)); ys.push(r.next() < p ? 1 : 0); }
  return { ps, ys };
}

test('truthful forecasts: every bin within 4 binomial SEs of its predicted rate', () => {
  const { ps, ys } = simulate(100000, (p) => p, 5);
  for (const b of calibration(ps, ys, 10)) assert.ok(Math.abs(b.freq - b.pred) < 4 * b.se, `${b.pred} ${b.freq}`);
});

test('negative control: overconfident forecasts fail the same check', () => {
  const { ps, ys } = simulate(100000, (p) => Math.min(0.99, Math.max(0.01, 0.5 + 1.8 * (p - 0.5))), 5);
  const bad = calibration(ps, ys, 10).filter((b) => Math.abs(b.freq - b.pred) >= 4 * b.se);
  assert.ok(bad.length >= 4);
});
