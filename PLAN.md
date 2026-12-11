# IPL Edge: plan

Paper bets only. Static site, vanilla ES modules, no build step, `node:test`. Python only for the offline data step.

## Odds research (done first)
- Results: Cricsheet IPL JSON, Open Data Commons Attribution License. Used.
- Odds: no source with clear terms for a public repo. The Odds API historical data is paid (IPL from 2020-09) and I could not read terms permitting republishing. OpenReward "IPLBench" claims odds but gives no source and no licence. Scraper tools (Apify) are out by definition. Decision: judge models on outcomes only; build a clearly labelled SYNTHETIC market from a documented procedure; let the user load their own odds CSV in the browser.

## Pipeline
`pipeline/build_data.py <dir> <out.json>`: parse the raw JSON, merge renamed franchises, mark home side by city, keep decided matches only (super-over winners included), write `data/matches.json`. Raw data is downloaded into a fresh directory outside the repo. Monthly GitHub Action refreshes it.

## Core (`src/`, pure functions, all unit-tested)
- `elo.js`: Elo with home edge and season carry-over.
- `logistic.js`: ridge logistic regression, Newton, Hessian standard errors.
- `backtest.js`: walk-forward. Match i sees matches 0..i-1 only. Features (all antisymmetric): rating gap, home, toss winner, venue bat-first bias x who bats first.
- `margin.js`: proportional and Shin removal, Shin forward model, two-way closed form.
- `metrics.js`, `kelly.js`, `ledger.js` (paper bankroll + CLV), `market.js` (synthetic market), `oddscsv.js`.
- `scripts/tune.js`: Elo parameters chosen on 2008-2016; 2017 onward is the untouched evaluation window.

## Tests that can fail
- Shin reproduces a published worked example (2.10/3.50/3.40, z = 0.028062) and inverts its forward model; proportional is shown to differ (negative control).
- Logistic recovers known weights within 4 SE; shuffled labels give zero; wrong "truth" is rejected.
- Calibration check passes for honest forecasts and fails for overconfident ones.
- No lookahead: change any result, toss or venue from match K on; predictions 0..K stay identical. Negative control: change a past result and later predictions move.

## Site
Newspaper sports page with a scoreboard: box score, ratings timeline, calibration plot, margin playground, paper ledger with CLV, CSV upload, disclaimer.
