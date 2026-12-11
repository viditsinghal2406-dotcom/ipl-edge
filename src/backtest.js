// Walk-forward backtest. Match i is predicted from matches 0..i-1 only, then its result is added.
// Matches must already be sorted by time and contain only decided games.
import { makeElo, homeSign } from './elo.js';
import { fit, predict } from './logistic.js';

export const DEFAULTS = { k: 20, home: 25, carry: 0.8, lambda: 2, minTrain: 60, venuePrior: 10 };

const batFirstTeam = (m) =>
  m.tossWinner && m.tossDecision ? (m.tossDecision === 'bat' ? m.tossWinner : m.tossWinner === m.a ? m.b : m.a) : null;

// Features are antisymmetric in (a, b): swap the teams and every one flips sign.
//   0 rating gap (Elo points / 400), 1 home side, 2 toss winner, 3 venue bat-first bias x who bats first
export function features(m, eloDiff, venue, global, prior) {
  const bf = batFirstTeam(m);
  const batSign = bf === m.a ? 1 : bf === m.b ? -1 : 0;
  const tossSign = m.tossWinner === m.a ? 1 : m.tossWinner === m.b ? -1 : 0;
  const g = global.n ? global.w / global.n : 0.5;
  const v = venue.get(m.venue) || { n: 0, w: 0 };
  const bias = (v.w + prior * g) / (v.n + prior) - g;
  return [eloDiff / 400, homeSign(m), tossSign, 5 * bias * batSign];
}

export function walkForward(matches, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const elo = makeElo(o);
  const venue = new Map();
  const global = { n: 0, w: 0 };
  const X = [], Y = [];
  let w = null;
  const out = [], history = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const { diff, p: pElo } = elo.predict(m);
    const x = features(m, diff, venue, global, o.venuePrior);
    let pLog = pElo;
    if (X.length >= o.minTrain) {
      w = fit(X, Y, { lambda: o.lambda, iters: 6, w0: w || undefined }).w;
      pLog = predict(w, x);
    }
    const y = m.winner === m.a ? 1 : 0;
    out.push({ i, y, pElo, pLog, x, w: w && [...w] });
    // ---- only now does the result become known ----
    elo.update(m);
    history.push({ i, a: m.a, b: m.b, ra: elo.rating.get(m.a), rb: elo.rating.get(m.b) });
    X.push(x); Y.push(y);
    const bf = batFirstTeam(m);
    if (bf) {
      const won = m.winner === bf ? 1 : 0;
      const v = venue.get(m.venue) || { n: 0, w: 0 };
      v.n++; v.w += won; venue.set(m.venue, v);
      global.n++; global.w += won;
    }
  }
  return { preds: out, history, ratings: elo.rating };
}

export const fromSeason = (matches, preds, s) => {
  const idx = matches.map((m, i) => i).filter((i) => matches[i].season >= s);
  return { idx, ps: (key) => idx.map((i) => preds[i][key]), ys: idx.map((i) => preds[i].y) };
};
