// Grid-search Elo (k, home, carry) on 2008-2016 only, scored by walk-forward log loss on those seasons.
// 2017 onward is never looked at here, so it stays a clean out-of-sample window.
import { readFileSync, writeFileSync } from 'node:fs';
import { walkForward } from '../src/backtest.js';
import { logLoss } from '../src/metrics.js';

const { matches } = JSON.parse(readFileSync(new URL('../data/matches.json', import.meta.url)));
const train = matches.filter((m) => m.season <= 2016);
const ys = train.map((m) => (m.winner === m.a ? 1 : 0));
let best = null;
for (const k of [5, 10, 15, 20, 25, 30, 40, 50])
  for (const home of [0, 10, 20, 30, 40, 50])
    for (const carry of [0.4, 0.6, 0.7, 0.8, 0.9, 1]) {
      const { preds } = walkForward(train, { k, home, carry });
      const ll = logLoss(preds.map((p) => p.pElo), ys);
      if (!best || ll < best.logLoss) best = { k, home, carry, logLoss: ll };
    }
const out = { ...best, tunedOnSeasons: '2008-2016', evalFromSeason: 2017, matchesUsed: train.length };
writeFileSync(new URL('../data/params.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(out);

// Shrink for the synthetic market's opening line: scale the frozen Elo's logit by s, pick s on 2008-2016.
// Printed only; the chosen value is written into SYNTH in src/market.js.
const frozen = walkForward(train, { k: 20, home: 0, carry: 1 }).preds.map((p) => p.pElo);
const lg = (p) => Math.log(p / (1 - p));
let bs = null;
for (let s = 0; s <= 1.0001; s += 0.05) {
  const ll = logLoss(frozen.map((p) => 1 / (1 + Math.exp(-s * lg(p)))), ys);
  if (!bs || ll < bs.ll) bs = { s: +s.toFixed(2), ll };
}
console.log('synthetic open shrink', bs);
