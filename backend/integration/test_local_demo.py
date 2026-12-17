"""Local replay seed, time-bounded reads and reset isolation."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local_demo import BUCKET, Run, offline_stack


class LocalReplayTests(unittest.TestCase):
    def setUp(self):
        self.demo = self.enterContext(offline_stack())
        self.run = Run("R1")
        self.demo.seed(self.run)

    def test_seed_and_capture_boundary(self):
        status = self.demo.status(self.run)
        self.assertEqual(status["state"], "READY")
        self.assertEqual(status["counts"], {"FARMER": 10, "ALERT": 10, "CONFIRM": 6,
                                            "BUNDLE": 3, "FORECAST": 3, "CLAIM": 0})
        self.assertEqual(len(list(self.demo.rows(self.run, "ONCE"))), 10)
        with self.assertRaises(LookupError):
            self.demo.snapshot(self.run, "2026-01-14T20:59+05:30")
        for clock, count in [("14T21:00", 3), ("14T23:59", 3), ("15T00:00", 4), ("15T03:00", 4)]:
            snap = self.demo.snapshot(self.run, f"2026-01-{clock}+05:30")
            self.assertEqual(len(snap["models"]), count)
            self.assertTrue(snap["simulated"])

    def test_reset_is_isolated_and_retry_safe(self):
        other = Run("R2")
        self.demo.seed(other)
        for run in (other, self.run):
            self.demo.table.put_item(Item=run.item("CLAIM", {"bundle_id": "B1", "volunteer_id": "V1"}))
        before = self.demo.status(other)
        fresh = self.demo.reset(self.run)
        self.assertNotEqual(fresh, self.run)
        self.assertEqual(self.demo.reset(self.run), fresh)
        self.assertEqual(self.demo.status(self.run)["state"], "CLOSED")
        self.assertEqual(self.demo.status(fresh)["counts"]["CLAIM"], 0)
        self.assertEqual(self.demo.status(other), before)
        self.assertEqual(before["counts"]["CLAIM"], 1)
        with self.assertRaises(KeyError):
            self.demo.reset(Run("missing"))

    def test_corrupt_object_is_rejected(self):
        row = next(self.demo.rows(self.run, "FORECAST"))
        self.demo.s3.put_object(Bucket=BUCKET, Key=row["object_key"], Body=b"{}")
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.demo.snapshot(self.run, row["fetched_at"])
