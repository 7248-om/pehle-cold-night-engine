"""Key contract tests, independent of AWS and the optional emulator."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from pehle_engine.storage import Run, request_key
from pehle_engine.transactions import claim, confirm, new_alert

SEED = json.loads((ROOT / "data/community.demo.json").read_text())
KINDS = {"zones": "ZONE", "farmers": "FARMER", "shelters": "SHELTER",
         "collection_points": "POINT", "stock": "STOCK", "bundles": "BUNDLE",
         "volunteers": "VOLUNTEER", "alerts": "ALERT", "confirmations": "CONFIRM",
         "alert_history": "HISTORY", "claims": "CLAIM"}


class StorageTests(unittest.TestCase):
    def test_seed_keys_are_unique_and_run_scoped(self):
        keys = set()
        for name, kind in KINDS.items():
            for row in SEED[name]:
                first = Run("R1").item(kind, row)
                second = Run("R2").item(kind, row)
                self.assertNotEqual(first["pk"], second["pk"])
                self.assertEqual(first["sk"], second["sk"])
                self.assertNotIn(first["sk"], keys)
                keys.add(first["sk"])
        self.assertEqual(Run("R1").key("ALERT", alert_id="A07")["sk"], "ALERT#A07")

    def test_request_and_key_boundaries(self):
        self.assertNotEqual(request_key("C1", "start"), request_key("C2", "start"))
        for invalid in ("", "R1#R2", None):
            with self.assertRaises(ValueError):
                Run(invalid)
        with self.assertRaises(ValueError):
            Run("R1").item("ALERT", {"alert_id": "A07", "pk": "RUN#R2"})

    def test_latest_query_bounds(self):
        run = Run("R1")
        scope = dict(zone_id="z1", crop="potato", stage="green_foliage")
        query = run.latest("DECISION", "2026-01-15T00:00+05:30", **scope)
        bounds = query["ExpressionAttributeValues"]
        self.assertEqual(bounds[":end"], run.key("DECISION", **scope, fetched_at="2026-01-14T18:30Z")["sk"])
        self.assertGreater(run.key("DECISION", **scope, fetched_at="2026-01-14T18:30:00.001Z")["sk"],
                           bounds[":end"])
        self.assertFalse(query["ScanIndexForward"])
        with self.assertRaises(ValueError):
            run.latest("PLAN", "2026-01-14T21:00")

    def test_transactions_touch_each_key_once(self):
        run = Run("R1")
        alert = SEED["alerts"][6]
        plans = [claim(run, SEED["bundles"][0], "V1", SEED["as_of"]),
                 confirm(run, "A07", "F07", SEED["as_of"]),
                 new_alert(run, alert, "2026-01-14", "agra-khandauli-01", "F07")]
        for plan in plans:
            keys = set()
            for action in plan:
                op = next(iter(action.values()))
                item = op.get("Key") or op["Item"]
                self.assertEqual(item["pk"], run.pk)
                self.assertIn("ConditionExpression", op)
                self.assertNotIn(item["sk"], keys)
                keys.add(item["sk"])
