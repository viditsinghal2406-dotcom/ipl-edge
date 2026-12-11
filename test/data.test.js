import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../data/matches.json', import.meta.url)));

test('matches.json: decided games only, chronological, teams canonical', () => {
  const ms = d.matches;
  assert.ok(ms.length > 1200);
  for (const m of ms) assert.ok(m.winner === m.a || m.winner === m.b, m.id);
  for (let i = 1; i < ms.length; i++) assert.ok(ms[i - 1].date <= ms[i].date);
  const teams = new Set(ms.flatMap((m) => [m.a, m.b]));
  for (const old of Object.keys(d.aliases)) assert.ok(!teams.has(old), old);
  assert.equal(teams.size, 15);
});

test('home flag only ever names one of the two teams', () => {
  for (const m of d.matches) assert.ok(m.home === null || m.home === m.a || m.home === m.b);
  assert.ok(d.matches.filter((m) => m.home).length > 600);
});

test('data cites its source and licence', () => {
  assert.match(d.license, /Open Data Commons Attribution/);
});
