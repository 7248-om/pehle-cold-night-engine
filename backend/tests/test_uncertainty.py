"""Check model spread and sensitivity against independent replay requests."""

import sys
import unittest
from dataclasses import asdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from lambdas import evaluate_night
from pehle_engine import HourlyForecast, assess_night_risk


def forecasts(*temperatures):
    # Overcast, windy and dry enough that the adjustment is zero.
    return {str(i): [HourlyForecast("2026-01-15T04:00:00+05:30", t, t - 6, 100, 14)]
            for i, t in enumerate(temperatures)}


def evaluate(*temperatures):
    models = {name: [asdict(row) for row in series]
              for name, series in forecasts(*temperatures).items()}
    return evaluate_night.handler({"models": models})


class UncertaintyTests(unittest.TestCase):
    def test_same_mean_wider_spread_overrides_high(self):
        narrow = assess_night_risk(forecasts(-1.1, -0.9), 0)
        wide = assess_night_risk(forecasts(-2.25, 0.25), 0)
        self.assertEqual(narrow.effective_min_c, wide.effective_min_c)
        self.assertEqual(narrow.risk_level, "HIGH")
        self.assertEqual(wide.uncertainty_band_c, (-2.25, 0.25))
        self.assertTrue(wide.strong_disagreement)
        self.assertEqual(wide.risk_level, "WATCH")
        self.assertIn("2.5", wide.reason)
        self.assertEqual(wide.p_event, 0.5)
        self.assertFalse(assess_night_risk(forecasts(-2.24, 0.25), 0).strong_disagreement)

    def test_single_forecast_band_is_not_disagreement(self):
        result = evaluate(7)
        for key in ("assessment", "zone_exposure"):
            self.assertEqual(result[key]["uncertainty_band_c"], (5.5, 8.5))
            self.assertIn("assumption", result[key]["uncertainty_source"])
            self.assertFalse(result[key]["strong_disagreement"])
            self.assertEqual(result[key]["risk_level"], "LOW")

    def test_disagreement_does_not_cancel_a_cost_loss_alert(self):
        result = evaluate(-3, 1)
        self.assertEqual(result["zone_exposure"]["risk_level"], "WATCH")
        self.assertEqual(result["assessment"]["risk_level"], "WATCH")
        self.assertTrue(all(d["should_alert"] for d in result["decisions"]))

    def test_explanations_reproduce_the_lower_scores(self):
        for i, decision in enumerate(evaluate(-1, 1)["decisions"]):
            self.assertTrue(decision["should_alert"])
            delta = decision["warming_c"]
            warmed = evaluate(-1 + delta, 1 + delta)["decisions"][i]
            self.assertEqual(warmed["p_event"], decision["warmer_p_event"])
            self.assertFalse(warmed["should_alert"])
            self.assertIn("threshold", decision["sensitivity_note"])

    def test_extreme_cold_does_not_promise_a_change(self):
        for decision in evaluate(-12, -11)["decisions"]:
            self.assertNotIn("warming_c", decision)
            self.assertIn("active", decision["sensitivity_note"])
