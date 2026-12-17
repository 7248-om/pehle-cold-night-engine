"""Offline forecast boundary tests."""

import json
import os
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from lambdas import evaluate_night, ingest_forecast as ingest
from pehle_engine.forecast import night_hours, normalize


class IngestionTests(unittest.TestCase):
    def setUp(self):
        self.raw = json.loads((ROOT / "data/khandauli.raw.json").read_text())
        self.now = datetime.fromisoformat("2026-12-17T21:00:00+05:30")
        self.enterContext(patch.dict(os.environ, FORECAST_SOURCE_MODE="live"))
        self.enterContext(patch.object(ingest, "_last_good", None))
        self.clock = self.enterContext(patch.object(ingest, "datetime", wraps=datetime))
        self.clock.now.return_value = self.now
        self.fetch = self.enterContext(patch.object(ingest, "fetch", return_value=self.raw))

    def test_units_and_live_request(self):
        for key, unit, value in [
            ("temperature_2m_gfs_global", "°F", 32),
            ("dew_point_2m_gfs_global", "°F", 14),
            ("wind_speed_10m_gfs_global", "m/s", 2),
        ]:
            self.raw["hourly_units"][key] = unit
            self.raw["hourly"][key] = [value] * 9
        result = ingest.handler({})
        self.assertEqual(result["mode"], "live")
        self.assertIn("end_hour=2026-12-18T05:00", self.fetch.call_args.args[0])
        row = result["snapshot"]["models"]["gfs_global"][0]
        self.assertEqual((row["temp_2m_c"], row["dew_point_c"], row["wind_speed_kmh"]),
                         (0, -10, 7.2))

    def test_bad_values(self):
        for key, value in [("cloud_cover", 101), ("wind_speed_10m", -1),
                           ("dew_point_2m", None), ("temperature_2m", float("nan"))]:
            with self.subTest(key=key):
                series = self.raw["hourly"][key + "_icon_global"]
                original, series[3] = series[3], value
                with self.assertRaises(ValueError):
                    normalize(self.raw, night_hours(self.now), self.now.isoformat(), "test")
                series[3] = original

    def test_bad_unit_and_missing_hours_fall_back(self):
        units = self.raw["hourly_units"]
        units["temperature_2m_gfs_global"] = "K"
        self.assertEqual(ingest.handler({})["warnings"], ["INVALID_FORECAST"])
        units["temperature_2m_gfs_global"] = "°C"
        self.raw["hourly"]["time"].pop(4)
        result = ingest.handler({})
        self.assertEqual(result["mode"], "snapshot")
        self.assertIn("INVALID_FORECAST", result["warnings"])

    def test_timeout_uses_cached_capture_across_midnight(self):
        ingest.handler({})
        self.fetch.side_effect = TimeoutError
        self.clock.now.return_value += timedelta(hours=4)
        result = ingest.handler({})
        self.assertEqual(result["mode"], "cache")
        self.assertEqual(result["age_minutes"], 240)
        self.assertEqual(result["warnings"], ["FETCH_FAILED"])
        self.clock.now.return_value += timedelta(hours=6)
        unavailable = ingest.handler({})
        self.assertEqual(unavailable["statusCode"], 503)
        self.assertNotIn("snapshot", unavailable)
        self.assertNotIn("decisions", evaluate_night.handler(unavailable))

    def test_cold_start_timeout_and_staleness(self):
        self.fetch.side_effect = TimeoutError
        self.clock.now.return_value = datetime.fromisoformat("2026-12-17T20:31:10Z")
        result = ingest.handler({})
        self.assertEqual(result["mode"], "snapshot")
        self.assertEqual(result["age_minutes"], 720)
        self.assertTrue(result["stale"])
        self.assertEqual(evaluate_night.handler(result)["warnings"],
                         ["FETCH_FAILED", "STALE_FORECAST"])

    def test_replay_clock(self):
        os.environ["FORECAST_SOURCE_MODE"] = "snapshot"
        self.assertEqual(ingest.handler({"as_of": self.now.isoformat()})["age_minutes"], 418)
        for time in ("2026-12-17T12:00:00+05:30", "2026-12-18T21:00:00+05:30"):
            self.assertEqual(ingest.handler({"as_of": time})["statusCode"], 503)
        with self.assertRaises(ValueError):
            ingest.handler({"as_of": "2026-12-17T21:00:00"})
        self.fetch.assert_not_called()

    def test_expired_capture(self):
        with self.assertRaises(ValueError):
            ingest.result({"fetched_at": (self.now - timedelta(days=1)).isoformat()},
                          "cache", self.now)


class NetworkTests(unittest.TestCase):
    def test_network_timeout_is_bounded(self):
        with patch.object(ingest, "urlopen", side_effect=TimeoutError) as request:
            with self.assertRaises(TimeoutError):
                ingest.fetch("https://example.invalid")
            request.assert_called_once_with("https://example.invalid", timeout=5)
