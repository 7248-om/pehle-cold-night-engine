"""Offline acceptance scenarios from hourly forecasts through timed decisions."""

import json
import sys
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from lambdas.evaluate_night import handler
from pehle_engine.forecast import MODELS, night_hours, normalize

START = "2026-12-17T21:00:00+05:30"


def night(minima, *, clear=False, dew_gap=5, duration=1, crop="potato", stage="green_foliage"):
    """Keep the recorded time grid and units but replace every weather reading."""
    raw = json.loads((ROOT / "data/khandauli.raw.json").read_text())
    hours = night_hours(datetime.fromisoformat(START))
    for model, minimum in zip(MODELS, minima, strict=True):
        temps = [8.0] * (len(hours) - duration) + [minimum] * duration
        raw["hourly"][f"temperature_2m_{model}"] = temps
        raw["hourly"][f"dew_point_2m_{model}"] = [t - dew_gap for t in temps]
        raw["hourly"][f"cloud_cover_{model}"] = [0 if clear else 100] * len(hours)
        raw["hourly"][f"wind_speed_10m_{model}"] = [0 if clear else 15] * len(hours)
    snapshot = normalize(raw, hours, START, "synthetic")
    snapshot["source"] = "demo-placeholder-snapshot"
    return handler({"snapshot": snapshot, "crop": crop, "stage": stage, "as_of": START})


class NightScenarios(unittest.TestCase):
    def test_above_freezing_air_can_trigger_crop_only(self):
        result = night([1.6, 1.7], clear=True, dew_gap=0)
        assessment = result["assessment"]
        self.assertEqual(assessment["air_min_c"], 1.6)
        self.assertEqual(assessment["effective_min_c"], -0.15)
        self.assertEqual(assessment["risk_level"], "HIGH")
        self.assertEqual([d["should_alert"] for d in result["decisions"]], [True, False, False])
        self.assertEqual(result["decisions"][0]["action_window"]["end"],
                         "2026-12-18T03:00:00+05:30")

    def test_cloud_and_wind_reduce_cooling_at_fixed_temperature_and_dew_point(self):
        clear = night([1.6, 1.7], clear=True, dew_gap=0)
        cloudy = night([1.6, 1.7], dew_gap=0)
        self.assertEqual(clear["zone_exposure"], cloudy["zone_exposure"])
        self.assertEqual(cloudy["assessment"]["effective_min_c"], 1.38)
        self.assertEqual(cloudy["assessment"]["risk_level"], "WATCH")
        self.assertFalse(any(d["should_alert"] for d in cloudy["decisions"]))

    def test_warm_night_has_no_windows_even_with_clear_skies(self):
        result = night([6, 7], clear=True, dew_gap=0)
        for key in ("assessment", "zone_exposure"):
            self.assertEqual(result[key]["risk_level"], "LOW")
        for decision in result["decisions"]:
            self.assertEqual(decision["p_event"], 0)
            self.assertFalse(decision["should_alert"])
            self.assertIsNone(decision["first_crossing"])
            self.assertIsNone(decision["action_window"])
            self.assertEqual(decision["timing_state"], "WAITING")

    def test_disagreement_and_exact_volunteer_boundary(self):
        result = night([-3, 2])
        for key in ("assessment", "zone_exposure"):
            self.assertEqual(result[key]["risk_level"], "WATCH")
            self.assertTrue(result[key]["strong_disagreement"])
            self.assertEqual(result[key]["p_event"], 0.5)
        self.assertEqual([d["timing_state"] for d in result["decisions"]],
                         ["OPEN", "OPEN", "WAITING"])

    def test_stage_specific_response_to_short_and_sustained_freeze(self):
        potato = night([-2, -2])
        wheat = {"crop": "wheat", "stage": "flowering"}
        brief = night([-2, -2], **wheat)
        sustained = night([-2, -2], duration=3, **wheat)
        self.assertEqual(potato["decisions"][0]["timing_state"], "OPEN")
        self.assertEqual(brief["decisions"][0]["timing_state"], "WAITING")
        self.assertEqual(sustained["decisions"][0]["timing_state"], "OPEN")
        self.assertEqual(potato["decisions"][1:], brief["decisions"][1:])

    def test_repeatable_crossings_and_explanations(self):
        ticks = ["2026-01-14T21:00:00+05:30", "2026-01-15T00:00:00+05:30",
                 "2026-01-15T03:00:00+05:30", "2026-01-15T05:00:00+05:30"]

        def run():
            return [handler({"scenario": "community.demo", "as_of": tick}) for tick in ticks]

        timeline = run()
        self.assertEqual(timeline, run())
        for index, audience in enumerate(("farmer", "shelter", "volunteer")):
            with self.subTest(audience=audience):
                sequence = [r["decisions"][index] for r in timeline]
                crossing = sequence[index]
                self.assertEqual(crossing["audience"], audience)
                self.assertEqual(crossing["timing_state"], "OPEN")
                self.assertGreater(crossing["p_event"], crossing["threshold"])
                self.assertIn("is above", crossing["crossing_reason"])
                for prior in sequence[:index]:
                    self.assertLessEqual(prior["p_event"], prior["threshold"])
                    self.assertIsNone(prior["first_crossing"])
                for later in sequence[index:]:
                    self.assertEqual(later["first_crossing"], ticks[index])
                    self.assertEqual(later["crossing_reason"], crossing["reason"])
                self.assertEqual(sequence[-1]["timing_state"], "EXPIRED")
