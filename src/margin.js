// Bookmaker margin removal. Input: decimal odds. Output: fair probabilities summing to 1.
export const implied = (odds) => odds.map((o) => 1 / o);
export const booksum = (odds) => implied(odds).reduce((s, x) => s + x, 0);

// Proportional (multiplicative): divide every implied probability by the booksum.
export function proportional(odds) {
  const q = implied(odds);
  const b = q.reduce((s, x) => s + x, 0);
  return q.map((x) => x / b);
}

// Shin (1993). The bookmaker assumes a share z of money is from insiders who know the result.
// Given raw implied q (sum = b), the fair probability of outcome i is
//   p_i(z) = ( sqrt(z^2 + 4 (1 - z) q_i^2 / b) - z ) / ( 2 (1 - z) ),
// and z is the root of sum_i p_i(z) = 1. Margin lands harder on long shots than in the proportional method.
export function shin(odds) {
  const q = implied(odds);
  const b = q.reduce((s, x) => s + x, 0);
  const pOf = (z) => q.map((x) => (Math.sqrt(z * z + (4 * (1 - z) * x * x) / b) - z) / (2 * (1 - z)));
  const total = (z) => pOf(z).reduce((s, x) => s + x, 0);
  if (b <= 1) return { p: q.map((x) => x / b), z: 0 }; // no margin to remove
  let lo = 0, hi = 1 - 1e-12; // total(0) = sqrt(b) > 1, total shrinks as z grows
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) > 1) lo = mid; else hi = mid;
  }
  const z = (lo + hi) / 2;
  return { p: pOf(z), z };
}

// Closed form for two outcomes (Jullien & Salanie 1994): z = (b - 1)(d^2 - b) / (b (d^2 - 1)), d = q1 - q2.
export function shinZTwoWay(odds) {
  const [q1, q2] = implied(odds);
  const b = q1 + q2, d = q1 - q2;
  return ((b - 1) * (d * d - b)) / (b * (d * d - 1));
}

// Inverse of shin(): bookmaker quotes from true probabilities p and insider share z.
// From p_i = (sqrt(z^2 + 4(1-z) q_i^2/b) - z) / (2(1-z)) and sum q_i = b:
//   q_i = sqrt(b * p_i * ((1 - z) p_i + z)),  sqrt(b) = sum_i sqrt(p_i ((1 - z) p_i + z)).
// Used only to build the labelled synthetic market.
export function shinForward(p, z) {
  const s = p.map((x) => Math.sqrt(x * ((1 - z) * x + z)));
  const sqrtB = s.reduce((a, x) => a + x, 0);
  return s.map((x) => 1 / (sqrtB * x)); // decimal odds: q_i = sqrtB * s_i
}

export const REMOVERS = { proportional: (o) => proportional(o), shin: (o) => shin(o).p };
