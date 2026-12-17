"""Unit tests for the Pehle risk model and cost-loss decision engine."""

import json
import os
from unittest.mock import patch
import sys
import unittest
from datetime import datetime, timedelta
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
    def setUp(self):
        self.enterContext(patch.dict(os.environ, FORECAST_SOURCE_MODE="snapshot", REPLAY_CLOCK_ISO=""))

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

    def test_offline_khandauli_forecast(self) -> None:
        snapshot = ingest_forecast.handler({})["snapshot"]
        raw = json.loads((BACKEND_ROOT / "data" / snapshot["raw_file"]).read_text())
        self.assertEqual(raw["timezone"], "Asia/Kolkata")
        self.assertEqual(raw["utc_offset_seconds"], 19800)
        start = datetime.fromisoformat("2026-12-17T21:00:00+05:30")
        times = [start + timedelta(hours=i) for i in range(9)]
        self.assertEqual(raw["hourly"]["time"], [t.strftime("%Y-%m-%dT%H:%M") for t in times])
        self.assertEqual(set(snapshot["models"]), {"gfs_global", "icon_global"})
        fields = {
            "temp_2m_c": ("temperature_2m", "°C"),
            "dew_point_c": ("dew_point_2m", "°C"),
            "cloud_cover_pct": ("cloud_cover", "%"),
            "wind_speed_kmh": ("wind_speed_10m", "km/h"),
        }
        for model, rows in snapshot["models"].items():
            self.assertEqual([r["hour"] for r in rows], [t.isoformat() for t in times])
            for field, (variable, unit) in fields.items():
                key = f"{variable}_{model}"
                self.assertEqual(raw["hourly_units"][key], unit)
                self.assertEqual(snapshot["units"][field], unit)
                values = [r[field] for r in rows]
                self.assertNotIn(None, values)
                self.assertEqual(values, raw["hourly"][key])
        self.assertEqual(evaluate_night.handler(snapshot)["status"], "ok")

    def test_snapshot_rejects_other_zones(self) -> None:
        with self.assertRaises(ValueError):
            ingest_forecast.handler({"zone_id": "other"})

    def test_multi_model_assessment_from_placeholder_snapshot(self) -> None:
        fixture = BACKEND_ROOT / "data" / "sample_forecast_snapshot.placeholder.json"
        snapshot = json.loads(fixture.read_text())
        eval_res = evaluate_night.handler(
            {
                "models": snapshot["models"],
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

    def test_crop_evidence_and_selection(self) -> None:
        snapshot = ingest_forecast.handler({})["snapshot"]
        for name, threshold, placeholder in [
            ("potato", 0.0, False), ("mustard", 1.0, True), ("wheat", -1.1, False)
        ]:
            result = evaluate_night.handler({**snapshot, "crop": name})
            rule = result["crop_rule"]
            self.assertEqual(rule["damage_threshold_c"], threshold)
            self.assertEqual(rule["is_demo_placeholder"], placeholder)
            self.assertTrue(rule["source"].startswith("https://"))
            self.assertTrue(rule["action_templates"])
            self.assertTrue(rule["evidence"])
        self.assertEqual(evaluate_night.handler({**snapshot, "crop": "wheat"})["crop_rule"]["minimum_exposure_hours"], 2)
        with self.assertRaises(ValueError):
            evaluate_night.handler({**snapshot, "crop": "wheat", "stage": "vegetative"})
        override = evaluate_night.handler({**snapshot, "damage_threshold_c": 2})
        self.assertTrue(override["crop_rule"]["is_demo_placeholder"])

    def test_community_seed_integrity_and_demo_scenarios(self) -> None:
        seed = json.loads((BACKEND_ROOT / "data" / "community_seed.json").read_text(encoding="utf-8"))
        crops_data = json.loads((BACKEND_ROOT / "data" / "crops.json").read_text(encoding="utf-8"))["crops"]
        valid_crop_stages = {(c["crop"], c["stage"]) for c in crops_data}

        self.assertTrue(seed["is_simulated"])
        self.assertEqual(seed["base_zone_id"], "agra-khandauli-01")

        zones_by_id = {z["zone_id"]: z for z in seed["zones"]}
        shelters_by_id = {s["shelter_id"]: s for s in seed["shelters"]}
        farmers_by_id = {f["farmer_id"]: f for f in seed["farmers"]}
        points_by_id = {p["point_id"]: p for p in seed["collection_points"]}
        volunteers_by_id = {v["volunteer_id"]: v for v in seed["volunteers"]}
        bundles_by_id = {b["bundle_id"]: b for b in seed["bundles"]}
        alerts_by_id = {a["alert_id"]: a for a in seed["alerts"]}

        self.assertGreaterEqual(len(zones_by_id), 3)
        self.assertEqual(len(farmers_by_id), 10)

        for zone in zones_by_id.values():
            self.assertTrue(zone["is_simulated"])
            self.assertGreaterEqual(zone["vulnerability_score"], 0.0)
            self.assertLessEqual(zone["vulnerability_score"], 1.0)

        for shelter in shelters_by_id.values():
            self.assertTrue(shelter["is_simulated"])
            self.assertIn(shelter["zone_id"], zones_by_id)
            self.assertGreater(shelter["bed_capacity"], 0)

        for farmer in farmers_by_id.values():
            self.assertTrue(farmer["is_simulated"])
            self.assertIn(farmer["zone_id"], zones_by_id)
            self.assertIn((farmer["crop"], farmer["stage"]), valid_crop_stages)
            self.assertEqual(farmer["delivery_channel"], "phone_mock")
            self.assertTrue(farmer["consent_recorded"])

        for stock_item in seed["stock"]:
            self.assertTrue(stock_item["is_simulated"])
            self.assertIn(stock_item["point_id"], points_by_id)
            self.assertGreater(stock_item["quantity"], 0)

        for bundle in bundles_by_id.values():
            self.assertTrue(bundle["is_simulated"])
            self.assertIn(bundle["source_point_id"], points_by_id)
            self.assertIn(bundle["destination_shelter_id"], shelters_by_id)
            self.assertIn(bundle["destination_zone_id"], zones_by_id)
            if bundle["claimed_by"] is not None:
                self.assertIn(bundle["claimed_by"], volunteers_by_id)
            if bundle["reroute_bundle_id"] is not None:
                self.assertIn(bundle["reroute_bundle_id"], bundles_by_id)

        # Confirmation & escalation cases
        statuses = {a["status"] for a in alerts_by_id.values()}
        self.assertTrue({"SENT", "CONFIRMED", "REMINDED", "FLAGGED"}.issubset(statuses))
        idempotency_keys = [a["idempotency_key"] for a in alerts_by_id.values()]
        self.assertEqual(len(idempotency_keys), len(set(idempotency_keys)))

        confirmed_alert_ids = {a["alert_id"] for a in alerts_by_id.values() if a["status"] == "CONFIRMED"}
        confirmation_alert_ids = {c["alert_id"] for c in seed["confirmations"]}
        self.assertEqual(confirmed_alert_ids, confirmation_alert_ids)

        scenarios = seed["demo_scenarios"]
        conf_case = scenarios["confirmation_case"]
        self.assertEqual(alerts_by_id[conf_case["alert_id"]]["status"], "SENT")
        self.assertEqual(len(confirmation_alert_ids), conf_case["initial_confirmed_count"])

        esc_case = scenarios["escalation_case"]
        self.assertEqual(alerts_by_id[esc_case["flagged_alert_id"]]["status"], "FLAGGED")
        self.assertEqual(alerts_by_id[esc_case["reminded_alert_id"]]["status"], "REMINDED")

        # Contested bundle case
        contested = scenarios["contested_bundle_case"]
        primary_bundle = bundles_by_id[contested["bundle_id"]]
        fallback_bundle = bundles_by_id[contested["fallback_reroute_bundle_id"]]
        self.assertEqual(primary_bundle["status"], "available")
        self.assertEqual(fallback_bundle["status"], "available")
        self.assertGreaterEqual(len(contested["competing_volunteers"]), 2)
        for vol_id in contested["competing_volunteers"]:
            self.assertEqual(volunteers_by_id[vol_id]["status"], "AVAILABLE")

        # Labelled historical outcomes including false alarms
        history = seed["historical_alert_outcomes"]
        self.assertTrue(all(h["is_simulated"] for h in history))
        self.assertIn("false_alarm", {h["outcome_label"] for h in history})


if __name__ == "__main__":
    unittest.main()
