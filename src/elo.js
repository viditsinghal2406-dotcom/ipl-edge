// Elo for two-outcome matches. Ratings are per franchise.
// p(a beats b) = 1 / (1 + 10^(-(ra - rb + home) / 400)), home = +-homePoints for the home side, 0 at neutral venues.
export const START = 1500;

export const eloProb = (diff) => 1 / (1 + Math.pow(10, -diff / 400));

export function homeSign(m) {
  return m.home === m.a ? 1 : m.home === m.b ? -1 : 0;
}

// One Elo step. Returns new ratings; does not mutate.
export function eloUpdate(ra, rb, aWon, k, homePoints = 0, hs = 0) {
  const p = eloProb(ra - rb + hs * homePoints);
  const d = k * ((aWon ? 1 : 0) - p);
  return { ra: ra + d, rb: rb - d, p };
}

// Stateful Elo, fed one match at a time: predict(m) then update(m).
// carry = share of a team's distance from 1500 kept when a new season starts (1 = no regression).
export function makeElo({ k, home, carry }) {
  const rating = new Map();
  let season = null;
  const get = (t) => (rating.has(t) ? rating.get(t) : START);
  const rollSeason = (m) => {
    if (season !== null && m.season !== season) {
      for (const [t, r] of rating) rating.set(t, START + carry * (r - START));
    }
    season = m.season;
  };
  return {
    rating,
    // uses only state from matches already passed to update()
    predict(m) {
      rollSeason(m);
      const diff = get(m.a) - get(m.b);
      return { diff, p: eloProb(diff + homeSign(m) * home) };
    },
    update(m) {
      const r = eloUpdate(get(m.a), get(m.b), m.winner === m.a, k, home, homeSign(m));
      rating.set(m.a, r.ra);
      rating.set(m.b, r.rb);
    },
  };
}
