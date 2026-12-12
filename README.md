# The IPL Edge

Rating models for IPL cricket, judged by a walk-forward backtest, with a paper-money ledger and closing-line check. Paper bets only: educational, no real-money betting, no links to betting sites.

Live: https://viditsinghal2406-dotcom.github.io/ipl-edge/

![The site](docs/screenshot.png)

## The odds problem, plainly

**No real bookmaker odds are used anywhere in this project.** I searched for a historical IPL odds source with clear terms I could use in a public repo and did not find one.

- The Odds API has IPL historical snapshots from September 2020, but historical data is on paid plans only, and I could not read terms that allow republishing it. Not used.
- Commercial vendors (Decimal Data Group and similar) are sales-only. Not used.
- Apify-style scrapers of odds sites are scraping, which I ruled out.
- An OpenReward dataset (IPLBench, 971 matches) says it has odds "sourced from public odds recorded around match time", but names no bookmaker, states no licence, and its terms sit behind a sign-in. Not used.

So the models are judged on **outcomes only** (Brier score, log loss, calibration). Where the page shows a market, it is a **synthetic** one from a documented procedure (below), labelled SYNTHETIC every time, and it exists to exercise the margin-removal, CLV and bankroll code, not to say anything about real bookmakers. If you hold odds you may legitimately use, the page takes a CSV (`date,team_a,team_b,close_a,close_b`, optional `open_a,open_b`) and runs everything on it in your browser. Nothing is uploaded. Only rows from 2017 on are used, so no uploaded-odds bet or score touches the 2008-2016 window my parameters were tuned on; duplicate rows for one match count once.

## What is measured, and what is not

Measured: how well Elo and a logistic model forecast IPL winners, walk-forward, on the 660 decided matches from 2017 to 2026. Not measured: whether anyone could profit against a real market. Closing-line value is computed, but against my invented closing line it only checks the code, and the negative mean it shows is mostly the margin paid.

Result, honestly (as of this build: data through the 2026 season, 660 decided matches from 2017 on; the live page recomputes these and is the source of truth if the data refreshes). Headline metric is log loss, the proper score the Elo tuning used; Brier is shown beside it. Coin flip 0.6931, Elo 0.6973, logistic 0.6944 (Brier 0.2500, 0.2520, 0.2506). The paired differences, which are what matter (per-match score difference, mean and standard error, positive = worse than the comparator): Elo vs coin flip +0.0041 +/- 0.0044, logistic vs coin flip +0.0012 +/- 0.0036, logistic vs Elo -0.0029 +/- 0.0027. Nothing is outside two paired standard errors, and both models are nominally *worse* than a coin flip. IPL matches are close to 50/50 and my ratings mostly add noise. The site shows the paired table; the single-row SEs on the board describe one row alone and are not the error on a gap.

## Run it

```
npm test                 # 33 node:test tests
npm run test:py          # pipeline test
python -m http.server    # then open http://localhost:8000
```

Rebuild the data: download https://cricsheet.org/downloads/ipl_json.zip into a **fresh empty directory**, extract it there, then `python -I pipeline/build_data.py <that dir> data/matches.json`. A monthly GitHub Action (`refresh-data.yml`) does this and redeploys. `npm run tune` re-picks the Elo parameters.

## The maths

**Elo.** Every franchise starts at 1500. P(A beats B) = 1 / (1 + 10^(-(rA - rB + home)/400)). After a match, A moves by K times (result minus forecast), B by the opposite. At each new season ratings keep a fraction `carry` of their distance from 1500. K, the home edge and carry were chosen by grid search on log loss over 2008-2016 only (K 10, home 30 points, carry 0.8), so 2017 onward was never used for tuning. Home is the side whose franchise city hosts the match. Neutral venues get none: South Africa 2009 and the UAE (2014 opening games, 2020) by city, and the 2021 and 2022 seasons, where every team travelled between a few bubble cities, are listed explicitly as neutral in `pipeline/build_data.py` (`NEUTRAL_SEASONS`: 2020, 2021, 2022). Renamed franchises share one rating; Deccan Chargers and Gujarat Lions stay separate from Sunrisers and Titans.

**Logistic.** Ridge logistic regression on four antisymmetric features (swap the teams and each flips sign, so there is no intercept): rating gap, home side, toss winner, and the venue's historical bat-first advantage times who bats first. Settings: ridge strength 2, no fitting until 60 earlier matches exist, venue shrinkage prior of 10 matches, venue feature scaled by 5. These were fixed a priori. They were not tuned on any data and I did not change them after seeing results. It is re-fitted before every match using earlier matches only, with the features as they stood at prediction time. The toss is known before the first ball but after a market opens, which is why the ledger bets this model at the closing price.

**Walk-forward, no lookahead.** Match i is predicted from matches before it, then its result is added. One test flips the result of every match from K onward and checks that predictions 0..K are bit-identical (match K is predicted before its own result exists); another rewrites the toss and venue of every match from K+1 onward and checks the same; a negative control changes a past result and checks later predictions do move. Same-day games are ordered by Cricsheet id, which is an assumption.

**Margin removal.** Proportional divides each implied probability by their sum. Shin (1993) assumes a share z of money is from insiders: p_i = (sqrt(z^2 + 4(1-z)q_i^2/b) - z) / (2(1-z)), with q the raw implied probabilities, b their sum, and z solved so the p sum to 1. The solver matches a published three-way worked example (odds 2.10 / 3.50 / 3.40: z = 0.028062, Shin 45.581 / 26.795 / 27.623 %, proportional 45.093 / 27.056 / 27.851 %, from [impliedscore.com](https://impliedscore.com/bookmaker-margin-removal-methods/); I did not check that site against Shin's paper, but my numbers match it to five decimals), the Jullien-Salanie closed form for two outcomes, and a forward model I derived (q_i = sqrt(b p_i ((1-z)p_i + z))) that it inverts to 1e-9. With two outcomes the two methods differ by about 0.4 points at odds 1.60 / 2.40.

**Synthetic market.** Provenance of its numbers, plainly: z = 0.02 and the structure were chosen a priori. The first version (toss shift 0.15, venue shift 0.5, noise sd 0.06, opening line unshrunk) turned out worse than a coin flip on 2017 onward, which let a bettor "win" 17%. I then **changed it after seeing those results**: shrink 0.5 (picked by grid on 2008-2016 log loss), toss shift 0.1, venue shift 0, noise sd 0.04, the last three by hand. So the synthetic market has seen the test window. That is acceptable only because it is a labelled toy that makes no claim about real markets. Opening fair probability: a frozen Elo (K 20, no home edge, no regression) with its logit halved (0.5 picked on 2008-2016). Closing: opening nudged 0.1 logit toward the toss winner plus seeded noise (sd 0.04). Quoted odds: Shin forward model with z = 0.02. Because the opening line is itself an Elo, an Elo bettor beating it means nothing; its only use is that I know the true fair prices. The ledger places at most one paper bet per match on the side with the bigger edge (p x odds - 1 at least 2%), staking a quarter of Kelly capped at 5% of a 1000-unit bankroll; Kelly f = (p x odds - 1)/(odds - 1), as in [Kelly Arena](https://viditsinghal2406-dotcom.github.io/kelly-arena/). CLV = odds taken x closing fair probability - 1.

## What I learned

- It is hard to build a forecasting project where the honest headline is "no edge", and still make it worth reading. The scoreboard format helps, because a row of 0.693, 0.697, 0.694 is its own punchline.
- Standard errors matter more than the scores, and they have to be the right ones. My first board showed per-row SEs next to the scores and talked about gaps; the gap needs a paired SE. Every gap is inside two of those.
- My first synthetic market was worse than a coin flip, so betting against it "won" 17%. I rebuilt it so the opening line is roughly calibrated. A fake market that is easy to beat is worse than none.
- The venue feature came out with the wrong sign in the final fit. That is overfitting a feature with a handful of games per ground.

## Sources and licences

Match data: [Cricsheet](https://cricsheet.org/), Open Data Commons Attribution License v1.0 (https://cricsheet.org/licensing/); `data/matches.json` is a reduced derivative with source and licence recorded in the file. Fonts: Old Standard TT and Barlow Condensed (SIL Open Font License), self-hosted. Odds terms I checked: [The Odds API](https://the-odds-api.com/historical-odds-data/), [IPLBench](https://openreward.ai/GeneralReasoning/IPLBench).
