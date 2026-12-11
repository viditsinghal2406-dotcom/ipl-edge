import test from 'node:test';
import assert from 'node:assert/strict';
import { proportional, shin, shinZTwoWay, shinForward, booksum } from '../src/margin.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

// Published worked example: odds 2.10 / 3.50 / 3.40, Shin z = 0.028062,
// Shin probs 45.581 / 26.795 / 27.623 %, proportional 45.093 / 27.056 / 27.851 %
// (https://impliedscore.com/bookmaker-margin-removal-methods/, three-decimal percentages, so tolerance 1e-5).
test('Shin reproduces the published three-way worked example', () => {
  const { p, z } = shin([2.1, 3.5, 3.4]);
  close(z, 0.028062, 1e-6, 'z');
  [0.45581, 0.26795, 0.27623].forEach((v, i) => close(p[i], v, 1e-5, `shin p${i}`));
  const pp = proportional([2.1, 3.5, 3.4]);
  [0.45093, 0.27056, 0.27851].forEach((v, i) => close(pp[i], v, 1e-5, `prop p${i}`));
});

test('negative control: the proportional answer is NOT the Shin answer on that market', () => {
  const { p } = shin([2.1, 3.5, 3.4]);
  const pp = proportional([2.1, 3.5, 3.4]);
  assert.ok(Math.abs(p[0] - pp[0]) > 4e-3); // the published example differs by ~0.5 points; a wrong solver would not
});

test('two-way solver agrees with the closed form z, and the hand-worked example', () => {
  // q = (0.6, 0.5) -> booksum 1.1, d = 0.1, z = 0.109 / 1.089 = 0.10009...; p about (0.5500, 0.4500)
  const odds = [1 / 0.6, 1 / 0.5];
  const { p, z } = shin(odds);
  close(z, shinZTwoWay(odds), 1e-9);
  close(z, 0.109 / 1.089, 1e-9);
  close(p[0], 0.55, 1e-4);
  close(p[1], 0.45, 1e-4);
});

test('probabilities sum to 1 and Shin lifts the favourite relative to proportional (two-way)', () => {
  for (const odds of [[1.5, 2.8], [1.9, 2.0], [1.2, 5.5]]) {
    const { p } = shin(odds), pp = proportional(odds);
    close(p[0] + p[1], 1, 1e-12);
    assert.ok(p[0] > pp[0], `favourite ${odds}`);
  }
});

test('no margin in, nothing removed: fair book is returned unchanged with z = 0', () => {
  const { p, z } = shin([2, 2]);
  close(z, 0, 1e-12);
  close(p[0], 0.5, 1e-12);
  assert.ok(Math.abs(booksum([2, 2]) - 1) < 1e-12);
});

test('shinForward is the inverse of shin: recovers true probs and z exactly', () => {
  for (const [p, z] of [[[0.55, 0.45], 0.02], [[0.8, 0.2], 0.05], [[0.2, 0.3, 0.5], 0.03]]) {
    const odds = shinForward(p, z);
    assert.ok(booksum(odds) > 1);
    const back = shin(odds);
    close(back.z, z, 1e-9);
    p.forEach((v, i) => close(back.p[i], v, 1e-9));
  }
});

test('negative control: proportional removal is biased on a Shin-built market', () => {
  const odds = shinForward([0.8, 0.2], 0.05);
  const pp = proportional(odds);
  assert.ok(Math.abs(pp[0] - 0.8) > 5e-3);
});
