"""Exposure and audience isolation checks for the offline scoring engine."""

import sys
import unittest
from dataclasses import asdict
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from lambdas import evaluate_night
from pehle_engine import HourlyForecast, assess_night_risk


def point(offset, temp, cloud=100, wind=12):
    start = datetime.fromisoformat("2026-01-14T23:00:00+05:30")
    hour = (start + timedelta(hours=offset)).isoformat()
    return HourlyForecast(hour, temp, temp - 5, cloud, wind)


def evaluate(crop, series):
    return evaluate_night.handler({"crop": crop, "models": {"a": list(map(asdict, series))}})


class HourlyRiskTests(unittest.TestCase):
    def test_wheat_requires_elapsed_time_across_midnight(self):
        result = evaluate("wheat", [point(i, -1.1) for i in range(3)])
        rows = result["assessment"]["hourly"]["a"]
        self.assertEqual([r["exposure_hours"] for r in rows], [0, 1, 2])
        self.assertEqual([r["risk_level"] for r in rows], ["WATCH", "WATCH", "HIGH"])
        self.assertTrue(result["decisions"][0]["should_alert"])

    def test_short_gapped_or_interrupted_freeze_stays_watch(self):
        for series in ([point(0, -3)], [point(i, -3) for i in (0, 1, 3)],
                       [point(0, -3), point(1, 2), point(2, -3)]):
            with self.subTest(series=series):
                result = evaluate("wheat", series)
                self.assertEqual(result["assessment"]["risk_level"], "WATCH")
                self.assertFalse(result["decisions"][0]["should_alert"])

    def test_models_cannot_combine_exposure(self):
        result = assess_night_risk({"a": [point(0, -2), point(1, -2)],
                                    "b": [point(1, -2), point(2, -2)]}, -1.1, 2)
        self.assertEqual(result.p_event, 0)
        with self.assertRaises(ValueError):
            assess_night_risk({"a": [point(1, -2), point(0, -2)]}, -1.1, 2)

    def test_distinct_raw_and_adjusted_minima(self):
        series = [point(0, 0.5), point(1, 1, 0, 0), point(2, 6)]
        result = assess_night_risk({"a": series}, 0)
        self.assertEqual(result.air_min_hour, series[0].hour)
        self.assertEqual(result.worst_hour, series[1].hour)
        self.assertEqual(result.worst_effective_c, -0.53)
        self.assertEqual([r.risk_level for r in result.hourly["a"]], ["WATCH", "HIGH", "LOW"])
        self.assertIn("wind", result.hourly["a"][1].reason)

    def test_crop_choice_cannot_change_dispatch(self):
        series = [point(0, -2)]
        potato, wheat = [evaluate(crop, series) for crop in ("potato", "wheat")]
        self.assertNotEqual(potato["decisions"][0]["should_alert"], wheat["decisions"][0]["should_alert"])
        self.assertEqual(potato["zone_exposure"], wheat["zone_exposure"])
        self.assertEqual(potato["decisions"][1:], wheat["decisions"][1:])
        self.assertEqual(wheat["decisions"][1]["basis"], "zone_air")
