"""Decision boundaries and configuration isolation for the demo policy."""

import json
import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from lambdas import evaluate_night
from pehle_engine import AudienceConfig, evaluate_cost_loss, threshold_ratio
from pehle_engine.cost_loss import audience_configs


def decide(p, cost, loss):
    return evaluate_cost_loss(p, AudienceConfig("farmer", "test", cost, loss))


class CostLossTests(unittest.TestCase):
    def test_exact_boundary_and_adjacent_values(self):
        for cost, loss, boundary in [(0.3, 0.5, 0.6), (0.3, 0.9, 1 / 3), (1, 3, 1 / 3)]:
            with self.subTest(cost=cost, loss=loss):
                self.assertEqual(threshold_ratio(cost, loss), boundary)
                self.assertFalse(decide(math.nextafter(boundary, 0), cost, loss).should_alert)
                self.assertFalse(decide(boundary, cost, loss).should_alert)
                self.assertTrue(decide(math.nextafter(boundary, 1), cost, loss).should_alert)

    def test_extremes(self):
        self.assertFalse(decide(0, 0, 1).should_alert)
        self.assertTrue(decide(0.01, 0, 1).should_alert)
        self.assertFalse(decide(1, 1, 1).should_alert)
        self.assertEqual(decide(1, 2, 1).threshold, 2)
        self.assertFalse(decide(1, 2, 1).should_alert)

    def test_invalid_values(self):
        for value in [math.nan, math.inf, -math.inf, True, "0.3", None, -0.01]:
            for index in range(3):
                args = [0.5, 0.2, 1]
                args[index] = value
                with self.subTest(args=args), self.assertRaises(ValueError):
                    decide(*args)
        with self.assertRaises(ValueError):
            decide(1.01, 1, 1)
        with self.assertRaises(ValueError):
            decide(0.5, 1, 0)

    def test_model_fraction_and_zone_thresholds(self):
        data = json.loads((ROOT / "data/sample_forecast_snapshot.placeholder.json").read_text())
        market = evaluate_night.handler(data)
        north = evaluate_night.handler({**data, "zone_id": "agra-khandauli-02"})
        canal = evaluate_night.handler({**data, "zone_id": "agra-khandauli-03"})
        for result in (market, north, canal):
            for decision in result["decisions"]:
                self.assertEqual(decision["p_event"], 1 / 3)
                self.assertTrue(decision["heuristic"])
        self.assertEqual([d["should_alert"] for d in market["decisions"]], [True, False, False])
        self.assertEqual([d["should_alert"] for d in north["decisions"]], [True, True, False])
        self.assertEqual(canal["decisions"][2]["threshold"], 0.6)
        with self.assertRaises(ValueError):
            evaluate_night.handler({**data, "zone_id": "unknown"})

    def test_crop_stage_override_does_not_leak(self):
        policy = evaluate_night.POLICY
        crop = next(c for c in evaluate_night.CROPS if c["crop"] == "mustard")
        north = "agra-khandauli-02"
        configs = audience_configs(policy, north, crop)
        other_stage = audience_configs(policy, north, {**crop, "stage": "test-stage"})
        self.assertEqual(configs[0].cost_weight, 0.30)
        self.assertEqual(other_stage[0].cost_weight, 0.25)
        self.assertEqual(configs[1:], other_stage[1:])
        broken = {**policy, "zones": {north: {"shelter": {"loss_weight": 1}}}}
        with self.assertRaises(ValueError):
            audience_configs(broken, north, crop)
