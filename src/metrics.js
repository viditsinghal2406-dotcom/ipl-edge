const EPS = 1e-12;

export const brier = (ps, ys) => ps.reduce((s, p, i) => s + (p - ys[i]) ** 2, 0) / ps.length;

export const logLoss = (ps, ys) =>
  ps.reduce((s, p, i) => {
    const q = Math.min(1 - EPS, Math.max(EPS, p));
    return s - (ys[i] ? Math.log(q) : Math.log(1 - q));
  }, 0) / ps.length;

// Equal-width bins on [0,1]. Each bin: mean predicted, observed frequency, count, binomial SE of the frequency.
export function calibration(ps, ys, nBins = 10) {
  const bins = Array.from({ length: nBins }, () => ({ n: 0, sp: 0, sy: 0 }));
  ps.forEach((p, i) => {
    const b = bins[Math.min(nBins - 1, Math.floor(p * nBins))];
    b.n++; b.sp += p; b.sy += ys[i];
  });
  return bins.filter((b) => b.n > 0).map((b) => {
    const pred = b.sp / b.n, freq = b.sy / b.n;
    return { n: b.n, pred, freq, se: Math.sqrt((pred * (1 - pred)) / b.n) };
  });
}

export const summary = (ps, ys) => ({ n: ps.length, brier: brier(ps, ys), logLoss: logLoss(ps, ys) });
