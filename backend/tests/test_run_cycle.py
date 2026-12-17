"""Tests for schedule vs replay routing, idempotent decision persistence, and backward scrubbing (Task 16)."""

import json
import os
import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

BACKEND = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(BACKEND), str(BACKEND / "src")]

from lambdas import ingest_forecast, run_cycle  # noqa: E402
from pehle_engine.run_store import RunStore  # noqa: E402


class RunCycleTests(unittest.TestCase):
    def setUp(self):
        self.store = RunStore()
        self.meta, _ = self.store.create_or_get_run("C1", "community.demo", "req-16")
        self.run_id = self.meta["run_id"]

    def test_schedule_is_disabled_during_replay(self):
        with patch.dict(os.environ, FORECAST_SOURCE_MODE="snapshot", ENABLE_NIGHTLY_CHECK="true"):
            res = run_cycle.handler({"source": "aws.scheduler"}, store=self.store)
            self.assertEqual(res["status"], "skipped")
            self.assertEqual(res["reason"], "SCHEDULE_DISABLED_DURING_REPLAY")
            self.assertEqual(ingest_forecast.handler({"source": "aws.scheduler"})["status"], "skipped")

        with patch.dict(os.environ, FORECAST_SOURCE_MODE="live", ENABLE_NIGHTLY_CHECK="true", REPLAY_CLOCK_ISO="2026-12-17T21:00:00+05:30"):
            res = run_cycle.handler({"trigger": "schedule"}, store=self.store)
            self.assertEqual(res["status"], "skipped")

        with patch.dict(os.environ, FORECAST_SOURCE_MODE="live", ENABLE_NIGHTLY_CHECK="false", REPLAY_CLOCK_ISO=""):
            res = run_cycle.handler({"source": "aws.scheduler"}, store=self.store)
            self.assertEqual(res["status"], "skipped")

        with patch.dict(os.environ, FORECAST_SOURCE_MODE="live", ENABLE_NIGHTLY_CHECK="true", REPLAY_CLOCK_ISO=""):
            res = run_cycle.handler({"source": "aws.scheduler", "replay_mode": True}, store=self.store)
            self.assertEqual(res["status"], "skipped")

    def test_schedule_routes_through_ingest_and_evaluate_when_live_enabled(self):
        raw = json.loads((BACKEND / "data/khandauli.raw.json").read_text(encoding="utf-8"))
        now = datetime.fromisoformat("2026-12-17T21:00:00+05:30")
        with (
            patch.dict(os.environ, FORECAST_SOURCE_MODE="live", ENABLE_NIGHTLY_CHECK="true", REPLAY_CLOCK_ISO=""),
            patch.object(ingest_forecast, "datetime", wraps=datetime) as mock_dt,
            patch.object(ingest_forecast, "fetch", return_value=raw),
        ):
            mock_dt.now.return_value = now
            res = run_cycle.handler({"source": "aws.scheduler", "run_id": self.run_id}, store=self.store)
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["mode"], "live")
        persisted = self.store.list_decisions(self.run_id, "agra-khandauli-01", "potato", "green_foliage")
        self.assertEqual(len(persisted), 1)

    def test_replay_persists_once_across_retries_and_backward_scrubbing(self):
        # Scrub to 03:00 IST -> persists captures for 21:00, 00:00, and 03:00 once (3 decision records).
        first = run_cycle.handler(
            {"scenario": "community.demo", "run_id": self.run_id, "as_of": "2026-01-15T03:00:00+05:30"},
            store=self.store,
        )
        self.assertEqual(first["status"], "ok")
        self.assertGreater(first["persisted_writes"], 0)
        decisions_after_first = self.store.list_decisions(self.run_id, "agra-khandauli-01", "potato", "green_foliage")
        self.assertEqual(len(decisions_after_first), 3)
        self.assertEqual(decisions_after_first[-1]["payload"]["decisions"], first["decisions"])

        # Retry at 03:00 -> zero new persisted writes.
        retry = run_cycle.handler(
            {"scenario": "community.demo", "run_id": self.run_id, "as_of": "2026-01-15T03:00:00+05:30"},
            store=self.store,
        )
        self.assertEqual(retry["persisted_writes"], 0)
        self.assertEqual(len(self.store.list_decisions(self.run_id, "agra-khandauli-01", "potato", "green_foliage")), 3)

        # Backward scrub to 21:00 -> zero new writes, latest_decision excludes 00:00 and 03:00.
        rewound = run_cycle.handler(
            {"scenario": "community.demo", "run_id": self.run_id, "as_of": "2026-01-14T21:00:00+05:30"},
            store=self.store,
        )
        self.assertEqual(rewound["persisted_writes"], 0)
        self.assertEqual([d["first_crossing"] for d in rewound["decisions"]], ["2026-01-14T21:00:00+05:30", None, None])
        queried = self.store.latest_decision(self.run_id, "2026-01-14T21:00:00+05:30", "agra-khandauli-01", "potato", "green_foliage")
        self.assertIsNotNone(queried)
        self.assertEqual(queried["fetched_at"], "2026-01-14T15:30:00Z")
