"""Replay time, disclosure and action-window boundaries."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from lambdas.evaluate_night import handler


def replay(clock):
    return handler({"scenario": "community.demo", "as_of": f"2026-01-{clock}:00+05:30"})


class ReplayTimingTests(unittest.TestCase):
    def test_knowledge_at_each_tick_and_rewind(self):
        initial = replay("14T21:00")
        self.assertTrue(initial["simulated"])
        self.assertNotIn("model_d", initial["assessment"]["hourly"])
        self.assertEqual([d["first_crossing"] for d in initial["decisions"]],
                         [initial["as_of"], None, None])
        self.assertEqual(replay("14T23:59")["forecast_at"], initial["as_of"])
        midnight = replay("15T00:00")
        self.assertIn("model_d", midnight["assessment"]["hourly"])
        volunteer = midnight["decisions"][2]
        self.assertEqual(volunteer["threshold"], volunteer["p_event"])
        self.assertIsNone(volunteer["first_crossing"])
        self.assertIsNone(volunteer["action_window"])
        self.assertEqual(replay("15T02:59")["decisions"][2]["timing_state"], "WAITING")
        later = replay("15T03:00")
        self.assertEqual([d["first_crossing"] for d in later["decisions"]],
                         [initial["as_of"], midnight["as_of"], later["as_of"]])
        self.assertEqual(replay("14T21:00"), initial)

    def test_expiry_and_first_explanation(self):
        decisions = replay("15T03:00")["decisions"]
        self.assertEqual([d["timing_state"] for d in decisions], ["EXPIRED", "OPEN", "OPEN"])
        self.assertEqual(decisions[0]["crossing_reason"], replay("14T21:00")["decisions"][0]["reason"])
        for row, end in zip(decisions, ["03:00", "04:00", "04:30"], strict=True):
            window = row["action_window"]
            self.assertEqual(window["start"], row["first_crossing"])
            self.assertEqual(window["end"], f"2026-01-15T{end}:00+05:30")
            self.assertTrue(window["action"])
        final = replay("15T05:00")
        self.assertEqual(final["age_minutes"], 120)
        self.assertTrue(all(d["timing_state"] == "EXPIRED" for d in final["decisions"]))

    def test_single_rule_comparison_alerts_everyone_at_once(self):
        """The illustrative single air cutoff fires for all audiences at the first capture."""
        at_start = replay("14T21:15")["single_rule"]
        self.assertEqual(at_start, {"first_trigger": "2026-01-14T21:00:00+05:30", "boundary_c": 1.5})
        later = replay("15T03:00")
        self.assertEqual(later["single_rule"], at_start)
        # Pehle staggers the same forecast into three different first crossings.
        self.assertEqual(len({d["first_crossing"] for d in later["decisions"]}), 3)
        data = json.loads((ROOT / "data/khandauli.forecast.json").read_text())
        warm = handler({"snapshot": data, "as_of": "2026-12-17T21:00:00+05:30"})
        self.assertIsNone(warm["single_rule"]["first_trigger"])

    def test_clock_validation_and_utc_equivalence(self):
        self.assertEqual(replay("14T20:59")["statusCode"], 503)
        with self.assertRaises(ValueError):
            handler({"scenario": "community.demo", "as_of": "2026-01-14T21:00"})
        self.assertEqual(handler({"scenario": "community.demo", "as_of": "2026-01-14T18:30Z"}),
                         replay("15T00:00"))

    def test_observed_capture_stays_separate(self):
        data = json.loads((ROOT / "data/khandauli.forecast.json").read_text())
        result = handler({"snapshot": data, "as_of": "2026-12-17T21:00:00+05:30"})
        self.assertFalse(result["simulated"])
        self.assertTrue(all(d["timing_state"] == "WAITING" for d in result["decisions"]))
        self.assertEqual(handler({"snapshot": data, "as_of": "2026-12-17T08:30Z"})["statusCode"], 503)
        untimed = handler({"models": data["models"]})
        self.assertTrue(all(d["timing_state"] == "UNTIMED" for d in untimed["decisions"]))
