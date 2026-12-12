import json
import tempfile
import unittest
from pathlib import Path

import build_data as b


def fake(name, teams, date, winner=None, eliminator=None, city="Mumbai"):
    outcome = {}
    if winner:
        outcome["winner"] = winner
    if eliminator:
        outcome["eliminator"] = eliminator
    return {"info": {"teams": teams, "dates": [date], "venue": "Feroz Shah Kotla, Delhi", "city": city,
                     "toss": {"winner": teams[0], "decision": "field"}, "outcome": outcome,
                     "event": {"match_number": 1}}}


class BuildTest(unittest.TestCase):
    def test_aliases_super_over_no_result_and_home(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            (d / "1.json").write_text(json.dumps(fake("1", ["Delhi Daredevils", "Mumbai Indians"], "2012-04-01", winner="Delhi Daredevils")))
            (d / "2.json").write_text(json.dumps(fake("2", ["Mumbai Indians", "Kings XI Punjab"], "2012-04-02", eliminator="Kings XI Punjab")))
            (d / "3.json").write_text(json.dumps(fake("3", ["Mumbai Indians", "Kings XI Punjab"], "2012-04-03")))
            res = b.build(d, d.parent / "out_test.json")
            (d.parent / "out_test.json").unlink()
        self.assertEqual(len(res["matches"]), 2)
        self.assertEqual(res["skippedNoResult"], 1)
        m1, m2 = res["matches"]
        self.assertEqual(m1["a"], "Delhi Capitals")
        self.assertEqual(m1["winner"], "Delhi Capitals")
        self.assertEqual(m1["home"], "Mumbai Indians")
        self.assertEqual(m2["winner"], "Punjab Kings")
        self.assertEqual(m1["venue"], "Arun Jaitley Stadium")

    def test_neutral_city_has_no_home(self):
        self.assertIsNone(b.home_team("Mumbai Indians", "Chennai Super Kings", "Dubai"))
        self.assertIsNone(b.home_team("Mumbai Indians", "Chennai Super Kings", None))

    def test_bubble_seasons_have_no_home(self):
        self.assertEqual(b.home_team("Mumbai Indians", "Chennai Super Kings", "Mumbai", 2019), "Mumbai Indians")
        for season in (2020, 2021, 2022):
            self.assertIsNone(b.home_team("Mumbai Indians", "Chennai Super Kings", "Mumbai", season))


if __name__ == "__main__":
    unittest.main()
