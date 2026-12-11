import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, predict } from '../src/logistic.js';
import { makeRng } from '../src/rng.js';

function sample(n, wTrue, seed, shuffle = false) {
  const r = makeRng(seed), X = [], y = [];
  for (let i = 0; i < n; i++) {
    const x = wTrue.map(() => r.normal());
    X.push(x);
    y.push(r.next() < predict(wTrue, x) ? 1 : 0);
  }
  if (shuffle) for (let i = n - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [y[i], y[j]] = [y[j], y[i]]; }
  return { X, y };
}

test('recovers known weights within 4 standard errors (SE from the Hessian)', () => {
  const wTrue = [0.8, -0.5, 0.3];
  const { X, y } = sample(20000, wTrue, 11);
  const { w, se } = fit(X, y, { lambda: 0 });
  wTrue.forEach((t, i) => assert.ok(Math.abs(w[i] - t) < 4 * se[i], `w${i}: ${w[i]} vs ${t}, se ${se[i]}`));
});

test('negative control: the same fit rejects wrong "true" weights', () => {
  const { X, y } = sample(20000, [0.8, -0.5, 0.3], 11);
  const { w, se } = fit(X, y, { lambda: 0 });
  assert.ok(Math.abs(w[0] - 0.4) > 4 * se[0]);
});

test('negative control: shuffled labels give weights consistent with zero', () => {
  const { X, y } = sample(20000, [0.8, -0.5, 0.3], 11, true);
  const { w, se } = fit(X, y, { lambda: 0 });
  w.forEach((v, i) => assert.ok(Math.abs(v) < 4 * se[i]));
});
