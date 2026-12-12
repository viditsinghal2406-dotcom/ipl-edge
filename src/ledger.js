// Paper-trading ledger. NOT real money. One bet at most per match, on the side with the larger edge.
// A bet placed at `at` prices ('open' or 'close') is judged against the de-margined closing line:
//   CLV = taken_odds * closing_fair_prob_of_that_side - 1
// i.e. the expected value of the bet if the closing no-margin price were the truth. It is only as
// meaningful as the closing line is.
import { edge, kelly } from './kelly.js';
import { REMOVERS } from './margin.js';

export const LEDGER_DEFAULTS = { at: 'open', method: 'shin', fraction: 0.25, minEdge: 0.02, cap: 0.05, bank0: 1000 };

// probs[i] = model prob that team a wins match i; market[i] = { open:[oa,ob], close:[oa,ob] } or null
export function runLedger(matches, probs, market, opts = {}) {
  const o = { ...LEDGER_DEFAULTS, ...opts };
  let bank = o.bank0;
  const bets = [], curve = [{ i: -1, bank }];
  for (let i = 0; i < matches.length; i++) {
    const mk = market[i];
    if (!mk) continue;
    const odds = mk[o.at];
    const p = probs[i];
    const sides = [[0, p], [1, 1 - p]].map(([s, ps]) => ({ s, p: ps, odds: odds[s], e: edge(ps, odds[s]) }));
    const best = sides[0].e >= sides[1].e ? sides[0] : sides[1];
    if (best.e < o.minEdge) continue;
    const frac = Math.min(o.cap, o.fraction * kelly(best.p, best.odds));
    const stake = bank * frac;
    const won = (matches[i].winner === matches[i].a ? 0 : 1) === best.s;
    const pnl = won ? stake * (best.odds - 1) : -stake;
    const closeFair = REMOVERS[o.method](mk.close)[best.s];
    bank += pnl;
    bets.push({ i, side: best.s, p: best.p, odds: best.odds, edge: best.e, stake, won, pnl, bank, clv: best.odds * closeFair - 1 });
    curve.push({ i, bank });
  }
  const staked = bets.reduce((s, b) => s + b.stake, 0);
  const n = bets.length;
  // ROI is stake-weighted (sum pnl / sum staked), so its standard error is the ratio-estimator one:
  // residual_i = pnl_i - roi * stake_i
  const roi = staked ? (bank - o.bank0) / staked : 0;
  const seRoi = n > 1 && staked ? Math.sqrt((n / (n - 1)) * bets.reduce((a, b) => a + (b.pnl - roi * b.stake) ** 2, 0)) / staked : NaN;
  const meanClv = n ? bets.reduce((a, b) => a + b.clv, 0) / n : 0;
  const seClv = n > 1 ? Math.sqrt(bets.reduce((a, b) => a + (b.clv - meanClv) ** 2, 0) / (n - 1) / n) : NaN;
  return {
    bets, curve,
    summary: {
      n, bank, staked,
      roi, seRoi, seClv,
      meanClv,
      shareBeatClose: n ? bets.filter((b) => b.clv > 0).length / n : 0,
      winRate: n ? bets.filter((b) => b.won).length / n : 0,
    },
  };
}
