// SYNTHETIC market. No real bookmaker odds are involved. Built to exercise the margin-removal, closing-line
// and paper-bankroll machinery, nothing more. The procedure, in full:
//   open fair prob  = frozen Elo (k=20, no home edge, no season regression), fitted walk-forward, with its logit
//                     shrunk by SHRINK so it is not overconfident (0.5 chosen once on 2008-2016, scripts/tune.js)
//   close fair prob = open, nudged in logit space by +TOSS_SHIFT for the toss winner,
//                     + venueShift x the venue bat-first bias (0 here), + seeded N(0, noiseSd) noise
//   quoted odds     = Shin-forward of the fair probs with insider share Z (so there is a known margin)
// The market never sees a result before the match it prices.
import { makeRng } from './rng.js';
import { walkForward } from './backtest.js';
import { shinForward } from './margin.js';

export const SYNTH = { shrink: 0.5, z: 0.02, tossShift: 0.1, venueShift: 0, noiseSd: 0.04, seed: 20240401 };
const logit = (p) => Math.log(p / (1 - p));
const expit = (x) => 1 / (1 + Math.exp(-x));

export function syntheticMarket(matches, cfg = SYNTH) {
  const rng = makeRng(cfg.seed);
  const base = walkForward(matches, { k: 20, home: 0, carry: 1 });
  return matches.map((m, i) => {
    const pr = base.preds[i];
    const open = expit(cfg.shrink * logit(pr.pElo));
    const [, , toss, venue] = pr.x;
    const close = expit(logit(open) + cfg.tossShift * toss + cfg.venueShift * venue + cfg.noiseSd * rng.normal());
    return {
      i,
      source: 'synthetic',
      fairOpen: [open, 1 - open],
      fairClose: [close, 1 - close],
      open: shinForward([open, 1 - open], cfg.z),
      close: shinForward([close, 1 - close], cfg.z),
    };
  });
}
