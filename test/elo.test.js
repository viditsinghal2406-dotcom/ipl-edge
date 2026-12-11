import test from 'node:test';
import assert from 'node:assert/strict';
import { eloProb, eloUpdate, makeElo } from '../src/elo.js';

test('equal ratings: 50%, a 400 point gap: 10/11', () => {
  assert.equal(eloProb(0), 0.5);
  assert.ok(Math.abs(eloProb(400) - 10 / 11) < 1e-12);
});

test('update is zero-sum and moves K/2 from a 50% game', () => {
  const r = eloUpdate(1500, 1500, true, 20);
  assert.equal(r.ra, 1510);
  assert.equal(r.rb, 1490);
});

test('an upset moves more than an expected win', () => {
  const fav = eloUpdate(1700, 1500, true, 20).ra - 1700;
  const upset = eloUpdate(1700, 1500, false, 20).ra - 1700;
  assert.ok(Math.abs(upset) > fav);
});

test('home advantage shifts the prediction toward the home side, not the rating update sum', () => {
  const m = { a: 'X', b: 'Y', home: 'X', season: 2020, winner: 'X' };
  const e = makeElo({ k: 20, home: 50, carry: 1 });
  assert.ok(e.predict(m).p > 0.5);
  e.update(m);
  assert.ok(Math.abs(e.rating.get('X') + e.rating.get('Y') - 3000) < 1e-9);
});

test('season carry pulls ratings toward 1500 at the first match of a new season', () => {
  const e = makeElo({ k: 20, home: 0, carry: 0.5 });
  const m1 = { a: 'X', b: 'Y', home: null, season: 2020, winner: 'X' };
  e.predict(m1); e.update(m1); // X 1510
  e.predict({ a: 'X', b: 'Z', home: null, season: 2021, winner: 'X' });
  assert.ok(Math.abs(e.rating.get('X') - 1505) < 1e-9);
});

test('k = 0 never changes a rating', () => {
  const e = makeElo({ k: 0, home: 0, carry: 1 });
  const m = { a: 'X', b: 'Y', home: null, season: 2020, winner: 'Y' };
  e.predict(m); e.update(m);
  assert.equal(e.rating.get('X'), 1500);
});
