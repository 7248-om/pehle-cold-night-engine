"""Offline replay, immutable decision versions and clock isolation."""

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from botocore.exceptions import ClientError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local_demo import LocalAPI, BUCKET, Run, advance, offline_stack
from lambdas import evaluate_night

START = "2026-01-14T21:15+05:30"
MIDNIGHT = "2026-01-15T00:00+05:30"
THREE = "2026-01-15T03:00+05:30"
END = "2026-01-15T05:00+05:30"


class ClockTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, FORECAST_SOURCE_MODE="live"))
        self.fetch = self.enterContext(patch("lambdas.ingest_forecast.fetch", side_effect=AssertionError))
        self.demo = self.enterContext(offline_stack())
        self.run = Run("R1")
        self.demo.seed(self.run)

    def test_generated_alerts_clear_and_rewinds_do_not_reissue(self):
        run = Run("forecast")
        demo = self.demo
        demo.seed(run, "community.forecast")
        api = LocalAPI(demo)
        def alerts():
            return {a["farmer_id"]: a for a in demo.rows(run, "ALERT")}

        initial = alerts()
        self.assertEqual(len(initial), 8)
        self.assertNotIn("F09", initial)
        self.assertNotIn("F03", initial)
        self.assertEqual(initial["F08"]["action_by"], "2026-01-15T01:00:00+05:30")
        # Sita is checked field by field. Her coldest field can freeze at 1 AM.
        self.assertEqual(initial["F07"]["action_by"], "2026-01-14T23:00:00+05:30")
        advance(demo, run, START)
        self.assertEqual(initial, alerts())
        auth = "Bearer " + api.session(run, "F07")["token"]
        api.request("PUT", "/v1/runs/forecast/alerts/A07/confirmation", auth, {"farmer_id": "F07"})
        snapshot = demo.snapshot
        def warmer(run, at):
            doc = snapshot(run, at)
            if doc["fetched_at"].startswith("2026-01-15"):
                for rows in doc["models"].values():
                    for hour in rows:
                        hour.update(temp_2m_c=15, dew_point_c=10)
            return doc
        with patch.object(demo, "snapshot", warmer):
            advance(demo, run, MIDNIGHT)
            self.assertEqual(alerts()["F08"]["status"], "CLEARED")
            self.assertEqual(alerts()["F07"]["status"], "CONFIRMED")
            self.assertEqual(api.dashboard(run, demo.metadata(run))["follow_up"], [])
            advance(demo, run, START)
            advance(demo, run, THREE)
        self.assertEqual(len(alerts()), 8)
        self.assertEqual(len(list(demo.rows(run, "ONCE"))), 8)
        self.assertNotIn("notified_at", alerts()["F08"])

    def test_retry_rewind_and_expiry(self):
        d, run = self.demo, self.run
        baseline = advance(d, run, START)
        self.assertEqual(d.status(run)["decision_count"], 8)
        result = advance(d, run, THREE)
        prior = d.metadata(run)
        self.assertEqual(advance(d, run, THREE), result)
        early = advance(d, run, START)
        self.assertTrue(early["read_only"])
        self.assertEqual(early["decisions"], baseline["decisions"])
        self.assertNotIn("model_d", early["assessment"]["hourly"])
        self.assertEqual(d.metadata(run), prior)
        self.assertEqual(d.status(run)["decision_count"], 24)
        expired = advance(d, run, END)
        self.assertEqual(expired["age_minutes"], 120)
        self.assertTrue(all(row["timing_state"] == "EXPIRED" for row in expired["decisions"]))
        self.assertEqual(d.status(run)["decision_count"], 24)
        self.assertEqual(len(list(d.rows(run, "ALERT"))), 10)
        self.fetch.assert_not_called()

    def test_jump_matches_steps_and_reuses_prior_results(self):
        other = Run("R2")
        self.demo.seed(other)
        jumped = advance(self.demo, other, THREE)
        with patch("lambdas.evaluate_night._score", wraps=evaluate_night._score) as scoring:
            advance(self.demo, self.run, MIDNIGHT)
            self.assertEqual(scoring.call_count, 8)
        stepped = advance(self.demo, self.run, THREE)
        self.assertEqual(jumped["decisions"], stepped["decisions"])
        self.assertEqual([r["first_crossing"] for r in stepped["decisions"]],
                         ["2026-01-14T21:00:00+05:30"])
        self.assertEqual(advance(self.demo, self.run, THREE, "F03")["crop_rule"]["crop"], "wheat")

    def test_jump_to_midnight_records_reminder_and_flag_times(self):
        advance(self.demo, self.run, MIDNIGHT)
        def alert():
            return next(a for a in self.demo.rows(self.run, "ALERT") if a["alert_id"] == "A08")
        flagged = alert()
        self.assertEqual((flagged["status"], flagged["reminded_at"]),
                         ("FLAGGED", "2026-01-14T22:00:00+05:30"))
        advance(self.demo, self.run, START)
        self.assertEqual(alert(), flagged)

    def test_corrupt_future_capture_not_read_early(self):
        row = list(self.demo.rows(self.run, "FORECAST"))[-1]
        self.demo.s3.put_object(Bucket=BUCKET, Key=row["object_key"], Body=b"{}")
        advance(self.demo, self.run, MIDNIGHT)
        before = self.demo.metadata(self.run)
        with self.assertRaisesRegex(ValueError, "checksum"):
            advance(self.demo, self.run, THREE)
        self.assertEqual(self.demo.metadata(self.run), before)

    def test_conflicting_record_rolls_back_cursor_and_other_writes(self):
        d, run = self.demo, self.run
        before = d.metadata(run)
        d.table.put_item(Item=run.item("DECISION", {
            "zone_id": "agra-khandauli-01", "crop": "potato", "stage": "green_foliage",
            "fetched_at": THREE}))
        with self.assertRaises(ClientError):
            advance(d, run, THREE)
        self.assertEqual(d.metadata(run), before)
        self.assertEqual(d.status(run)["decision_count"], 9)

    def test_unavailable_clocks_and_closed_run(self):
        for clock in ("2026-01-14T20:59+05:30", "2026-01-15T05:01+05:30", "2026-01-15T01:00"):
            with self.assertRaises(ValueError):
                advance(self.demo, self.run, clock)
        fresh = self.demo.reset(self.run)
        with self.assertRaisesRegex(ValueError, "closed"):
            advance(self.demo, self.run, MIDNIGHT)
        self.assertEqual(self.demo.status(fresh)["decision_count"], 8)
