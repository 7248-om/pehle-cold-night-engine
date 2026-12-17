"""Validate documentation examples against the offline seed, without HTTP."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "backend/data"
sys.path.insert(0, str(ROOT / "backend/src"))
sys.path.insert(0, str(ROOT / "backend"))

from lambdas import evaluate_night


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


class ApiExamples(unittest.TestCase):
    def setUp(self):
        self.seed = read(DATA / "community.demo.json")
        self.examples = read(ROOT / "docs/api-examples.json")
        self.responses = {k: v["response"] for k, v in self.examples.items()}

    def test_replay_and_decisions(self):
        self.assertEqual(self.responses["replay"]["as_of"], self.seed["as_of"])
        result = evaluate_night.handler({"scenario": "community.demo", "as_of": self.seed["as_of"]})
        example = self.responses["decisions"]
        for field in ("risk_level", "p_event", "uncertainty_band_c", "strong_disagreement", "uncertainty_source"):
            self.assertEqual(example[field], json.loads(json.dumps(result["assessment"][field])))
        for row, actual in zip(example["decisions"], result["decisions"], strict=True):
            for field in ("audience", "basis", "p_event", "heuristic", "cost_weight", "loss_weight", "threshold", "should_alert"):
                self.assertEqual(row[field], actual[field])
            for field in ("first_crossing", "action_window", "timing_state"):
                self.assertEqual(row[field], actual[field])
            if row["should_alert"]:
                for field in ("warming_c", "warmer_p_event", "sensitivity_note"):
                    self.assertEqual(row[field], actual[field])

    def test_confirmation_and_pending_list(self):
        tap = self.seed["scenario"]["confirm"]
        for name in ("alert", "confirm"):
            self.assertEqual(tap, {k: self.responses[name][k] for k in tap})
        self.assertEqual(self.examples["confirm"]["body"]["farmer_id"], tap["farmer_id"])
        dashboard = self.responses["dashboard"]
        pending = {a["alert_id"] for a in self.seed["alerts"] if a["status"] == "PENDING"}
        pending.remove(tap["alert_id"])
        self.assertCountEqual(pending, [a["alert_id"] for a in dashboard["follow_up"]])
        self.assertEqual(dashboard["total"], len(self.seed["farmers"]))
        self.assertEqual(dashboard["confirmed"], dashboard["total"] - len(pending))

    def test_dispatch_and_conflict(self):
        bundles = {b["bundle_id"]: b for b in self.seed["bundles"]}
        for row in self.responses["dispatch"]["bundles"]:
            self.assertEqual(row, {k: bundles[row["bundle_id"]][k] for k in row})
        scenario = self.seed["scenario"]
        for name, request in zip(("claim", "conflict"), scenario["competing_claims"], strict=True):
            self.assertEqual(self.examples[name]["body"]["volunteer_id"], request["volunteer_id"])
            self.assertIn("/" + request["bundle_id"] + "/", self.examples[name]["path"])
        self.assertEqual(self.examples["conflict"]["status"], 409)
        self.assertEqual(self.responses["conflict"]["error"]["alternative_bundle_id"],
                         scenario["reroute_bundle_id"])
