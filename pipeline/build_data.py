"""Turn a directory of Cricsheet IPL ball-by-ball JSON files into one small matches.json.

Usage: python -I pipeline/build_data.py <dir with cricsheet json> <out.json>

Only match-level facts are kept (teams, date, venue, toss, winner). No ball-by-ball data,
so the site never needs the raw download. Standard library only.
"""
import json
import sys
from pathlib import Path

# Franchise continuity: same owner/team under a new name. Deccan Chargers and Gujarat Lions
# are different franchises from SRH and GT and stay separate.
ALIASES = {
    "Delhi Daredevils": "Delhi Capitals",
    "Kings XI Punjab": "Punjab Kings",
    "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
    "Rising Pune Supergiants": "Rising Pune Supergiant",
}

# Cities counted as a home ground. Neutral venues (South Africa, UAE, pandemic bubbles) get no home side.
HOME_CITIES = {
    "Mumbai Indians": {"Mumbai", "Navi Mumbai"},
    "Kolkata Knight Riders": {"Kolkata"},
    "Chennai Super Kings": {"Chennai"},
    "Rajasthan Royals": {"Jaipur"},
    "Royal Challengers Bengaluru": {"Bangalore", "Bengaluru"},
    "Sunrisers Hyderabad": {"Hyderabad"},
    "Deccan Chargers": {"Hyderabad"},
    "Punjab Kings": {"Chandigarh", "Mohali", "New Chandigarh", "Dharamsala"},
    "Delhi Capitals": {"Delhi"},
    "Gujarat Titans": {"Ahmedabad"},
    "Lucknow Super Giants": {"Lucknow"},
    "Gujarat Lions": {"Rajkot", "Kanpur"},
    "Pune Warriors": {"Pune"},
    "Rising Pune Supergiant": {"Pune"},
    "Kochi Tuskers Kerala": {"Kochi"},
}

# Seasons played in bubbles or abroad where no side had a real home crowd: 2020 (UAE), 2021 (six Indian
# cities, all teams travelling), 2022 (Mumbai and Pune only). 2009 (South Africa) and the start of 2014 (UAE)
# are neutral by city already. These seasons get home = None whatever the city says.
NEUTRAL_SEASONS = {2020, 2021, 2022}

VENUE_FIXES = {
    "Feroz Shah Kotla": "Arun Jaitley Stadium",
    "Punjab Cricket Association Stadium": "Punjab Cricket Association IS Bindra Stadium",
    "Sardar Patel Stadium": "Narendra Modi Stadium",
    "Maharaja Yadavindra Singh International Cricket Stadium": "Maharaja Yadavindra Singh International Cricket Stadium",
}


def canon(team):
    return ALIASES.get(team, team)


def venue_key(venue):
    base = venue.split(",")[0].strip()
    return VENUE_FIXES.get(base, base)


def home_team(a, b, city, season=None):
    if not city or season in NEUTRAL_SEASONS:
        return None
    homes = [t for t in (a, b) if city in HOME_CITIES.get(t, ())]
    return homes[0] if len(homes) == 1 else None


def parse_match(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    info = raw["info"]
    if len(info["teams"]) != 2:
        return None
    a, b = (canon(t) for t in info["teams"])
    outcome = info.get("outcome", {})
    # super-over matches record the winner under "eliminator"
    winner = outcome.get("winner") or outcome.get("eliminator")
    winner = canon(winner) if winner else None
    toss = info.get("toss", {})
    toss_winner = canon(toss["winner"]) if toss.get("winner") else None
    date = info["dates"][0]
    return {
        "id": Path(path).stem,
        "date": date,
        "season": int(date[:4]),
        "num": info.get("event", {}).get("match_number"),
        "a": a,
        "b": b,
        "venue": venue_key(info.get("venue", "")),
        "city": info.get("city"),
        "tossWinner": toss_winner,
        "tossDecision": toss.get("decision"),
        "winner": winner,
        "home": home_team(a, b, info.get("city"), int(date[:4])),
    }


def build(src_dir, out_path):
    matches = []
    for p in sorted(Path(src_dir).glob("*.json")):
        m = parse_match(p)
        if m:
            matches.append(m)
    # chronological; same-day ties by Cricsheet id (afternoon game has the lower id in practice)
    matches.sort(key=lambda m: (m["date"], int(m["id"]) if m["id"].isdigit() else 0))
    played = [m for m in matches if m["winner"] in (m["a"], m["b"])]
    out = {
        "source": "Cricsheet IPL ball-by-ball JSON, https://cricsheet.org/downloads/ipl_json.zip",
        "license": "Open Data Commons Attribution License v1.0 (https://cricsheet.org/licensing/)",
        "aliases": ALIASES,
        "skippedNoResult": len(matches) - len(played),
        "matches": played,
    }
    Path(out_path).write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    return out


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    res = build(sys.argv[1], sys.argv[2])
    print(f"{len(res['matches'])} matches kept, {res['skippedNoResult']} skipped (no result)")
