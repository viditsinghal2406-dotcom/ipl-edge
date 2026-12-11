// Paper bankroll with fractional Kelly. Odds are decimal. Kelly fraction for a bet with win prob p:
//   f* = (p * odds - 1) / (odds - 1)   (zero if the bet has no edge)
export const edge = (p, odds) => p * odds - 1;
export const kelly = (p, odds) => Math.max(0, (p * odds - 1) / (odds - 1));
