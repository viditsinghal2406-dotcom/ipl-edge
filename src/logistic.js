// L2-regularised logistic regression, no intercept (the match features are antisymmetric: swapping the two
// teams flips every feature, so a team-order intercept would only be noise). Newton-Raphson.
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function solve(A, b) { // Gaussian elimination with partial pivoting; A is small (d x d)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

function invert(A) {
  const n = A.length;
  const cols = Array.from({ length: n }, (_, j) => solve(A, Array.from({ length: n }, (_, i) => (i === j ? 1 : 0))));
  return A.map((_, i) => cols.map((c) => c[i]));
}

export const dot = (w, x) => w.reduce((s, wi, i) => s + wi * x[i], 0);
export const predict = (w, x) => sigmoid(dot(w, x));

// Returns { w, se } with se from the inverse Hessian (the usual large-sample standard errors).
export function fit(X, y, { lambda = 1, iters = 25, w0 } = {}) {
  const d = X[0].length;
  let w = w0 ? [...w0] : new Array(d).fill(0);
  let H;
  for (let it = 0; it < iters; it++) {
    const g = w.map((wi) => lambda * wi);
    H = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? lambda : 0)));
    for (let r = 0; r < X.length; r++) {
      const p = predict(w, X[r]), e = p - y[r], v = p * (1 - p);
      for (let i = 0; i < d; i++) {
        g[i] += e * X[r][i];
        for (let j = 0; j < d; j++) H[i][j] += v * X[r][i] * X[r][j];
      }
    }
    const step = solve(H, g);
    w = w.map((wi, i) => wi - step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-9) break;
  }
  const inv = invert(H);
  return { w, se: inv.map((row, i) => Math.sqrt(row[i])) };
}
