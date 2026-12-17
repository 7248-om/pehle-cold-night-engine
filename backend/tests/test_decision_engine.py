"""Unit tests for the Pehle risk model and cost-loss decision engine."""

import json
import sys
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT / "src"))
sys.path.insert(0, str(BACKEND_ROOT))

from lambdas import evaluate_night, ingest_forecast  # noqa: E402
from pehle_engine import (  # noqa: E402
    AudienceConfig,
    HourlyForecast,
    assess_night_risk,
    compute_radiative_adjustment,
    evaluate_cost_loss,
)


class DecisionEngineTests(unittest.TestCase):
    def test_radiative_adjustment_increases_on_clear_calm_night(self) -> None:
        clear_calm = HourlyForecast("03:00", temp_2m_c=2.5, dew_point_c=2.0, cloud_cover_pct=5, wind_speed_kmh=2.0)
        cloudy_windy = HourlyForecast("03:00", temp_2m_c=2.5, dew_point_c=-4.0, cloud_cover_pct=85, wind_speed_kmh=14.0)
        self.assertGreater(
            compute_radiative_adjustment(clear_calm),
            compute_radiative_adjustment(cloudy_windy),
        )

    def test_cost_loss_triggers_different_audiences_for_same_probability(self) -> None:
        farmer = AudienceConfig(audience="farmer", label="Potato", cost_weight=0.2, loss_weight=1.0)
        volunteer = AudienceConfig(audience="volunteer", label="Volunteer", cost_weight=0.5, loss_weight=1.0)

        p_event = 0.35
        self.assertTrue(evaluate_cost_loss(p_event, farmer).should_alert)
        self.assertFalse(evaluate_cost_loss(p_event, volunteer).should_alert)

    def test_multi_model_assessment_from_placeholder_snapshot(self) -> None:
        snapshot_res = ingest_forecast.handler({})
        self.assertEqual(snapshot_res["status"], "ok")
        eval_res = evaluate_night.handler(
            {
                "models": snapshot_res["snapshot"]["models"],
                "damage_threshold_c": 2.0,
            }
        )
        assessment = eval_res["assessment"]
        self.assertEqual(assessment["risk_level"], "HIGH")
        self.assertGreater(assessment["p_event"], 0.0)
        self.assertIn("sensitivity_note", assessment)

    def test_single_model_fallback_uses_documented_widening(self) -> None:
        single = {
            "only_model": [
                HourlyForecast("04:00", temp_2m_c=4.0, dew_point_c=3.0, cloud_cover_pct=10, wind_speed_kmh=2.0)
            ]
        }
        result = assess_night_risk(single, damage_threshold_c=2.0)
        self.assertIn("single-model", result.uncertainty_source)
        self.assertEqual(round(result.uncertainty_band_c[1] - result.uncertainty_band_c[0], 2), 3.0)

    def test_placeholder_crop_table_marks_demo_status(self) -> None:
        crops_file = BACKEND_ROOT / "data" / "crops.placeholder.json"
        data = json.loads(crops_file.read_text(encoding="utf-8"))
        for crop in data["crops"]:
            self.assertTrue(crop["is_demo_placeholder"])
            self.assertIn("demo placeholder", crop["source"])


if __name__ == "__main__":
    unittest.main()
