"""Stage 1 over the API: notification, opening it once, reminders and previews."""
import sys
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from local_demo import LocalAPI, Run, advance, offline_stack
from local_api import Problem
from whatsapp import WhatsApp

BASE = "/v1/runs/night/farms/farm-F07/"


class NightApiTests(unittest.TestCase):
    def setUp(self):
        self.demo = self.enterContext(offline_stack())
        self.run_ = Run("night")
        self.demo.seed(self.run_, "community.forecast")
        self.api = LocalAPI(self.demo)
        self.auth = {a: "Bearer " + self.api.session(self.run_, a)["token"] for a in ("F07", "F08", "C1")}

    def get(self, query="", actor="F07"):
        return self.api.request("GET", BASE + "night" + query, self.auth[actor])[1]

    def open(self, actor="F07", body=None):
        return self.api.request("PUT", BASE + "alert/opened", self.auth[actor], body or {})[1]

    def refused(self, call):
        with self.assertRaises(Problem) as caught:
            call()
        return caught.exception.status, caught.exception.body["error"]["code"]

    def rows(self, kind):
        return list(self.demo.rows(self.run_, kind))

    def alert(self):
        return next(a for a in self.rows("ALERT") if a["farmer_id"] == "F07")

    def test_scheduled_check_sends_one_alert_however_the_clock_moves(self):
        for clock in ("14T21:15", "14T22:00", "15T00:00", "15T00:00", "14T21:15", "15T05:00"):
            advance(self.demo, self.run_, f"2026-01-{clock}:00+05:30")
        self.assertEqual(sum(a["farmer_id"] == "F07" for a in self.rows("ALERT")), 1)
        self.assertEqual(sum(o["recipient_id"] == "F07" for o in self.rows("ONCE")), 1)
        night = self.get()
        self.assertEqual(len(self.rows("NIGHT")[0]["checks"]), 3)
        self.assertEqual((night["state"], night["alert"]["alert_id"]), ("alert_sent", "A07"))
        self.assertFalse(night["alert"]["risk_passed"])

    def test_jumping_ahead_records_the_same_night_as_stepping(self):
        other = Run("jump")
        self.demo.seed(other, "community.forecast")
        for clock in ("15T00:00", "15T03:00"):
            advance(self.demo, self.run_, f"2026-01-{clock}:00+05:30")
        advance(self.demo, other, "2026-01-15T03:00:00+05:30")
        stepped, jumped = ({k: v for k, v in list(self.demo.rows(r, "NIGHT"))[0].items()
                            if k not in ("pk", "revision")} for r in (self.run_, other))
        self.assertEqual(stepped, jumped)

    def test_opening_is_recorded_once(self):
        first = self.open()
        self.assertEqual(first["state"], "alert_opened")
        self.assertEqual(first["alert"]["opened_at"], "2026-01-14T21:15:00+05:30")
        advance(self.demo, self.run_, "2026-01-14T21:30:00+05:30")
        again = self.open()
        self.assertEqual((again["alert"]["opened_at"], again["revision"]),
                         (first["alert"]["opened_at"], first["revision"]))
        self.assertEqual(sum(a["event"] == "opened" for a in self.rows("AUDIT")), 1)

    def test_opening_survives_later_checks_and_stops_the_reminder(self):
        self.open()
        advance(self.demo, self.run_, "2026-01-15T00:00:00+05:30")
        night = self.get()
        self.assertEqual((night["state"], night["alert"]["reminded_at"]), ("alert_opened", None))
        self.assertEqual(self.alert()["status"], "PENDING")

    def test_unopened_alert_gets_one_reminder(self):
        advance(self.demo, self.run_, "2026-01-14T22:00:00+05:30")
        self.assertEqual(self.get()["alert"]["reminded_at"], "2026-01-14T22:00:00+05:30")
        self.open()
        advance(self.demo, self.run_, "2026-01-15T00:00:00+05:30")
        self.assertEqual(self.alert()["status"], "REMINDED")

    def test_earlier_times_show_history_and_write_nothing(self):
        advance(self.demo, self.run_, "2026-01-14T22:00:00+05:30")
        self.open()
        before = self.rows("NIGHT")
        early = self.get("?as_of=2026-01-14T21:15:00%2B05:30")
        self.assertEqual((early["state"], early["read_only"]), ("alert_sent", True))
        self.assertIsNone(early["alert"]["opened_at"])
        self.assertEqual(self.rows("NIGHT"), before)
        self.assertEqual(self.refused(lambda: self.get("?as_of=2026-01-15T00:00:00%2B05:30")), (400, "INVALID_INPUT"))
        self.assertEqual(self.refused(lambda: self.get("?as_of=2026-01-14T20:59:00%2B05:30")), (503, "NO_FORECAST"))

    def test_only_the_owner_reads_or_opens(self):
        for actor in ("F08", "C1"):
            self.assertEqual(self.refused(lambda: self.get(actor=actor)), (403, "FORBIDDEN"))
            self.assertEqual(self.refused(lambda: self.open(actor)), (403, "FORBIDDEN"))
        self.assertEqual(self.refused(lambda: self.open(body={"at": "now"})), (400, "INVALID_INPUT"))
        self.assertEqual(self.refused(lambda: self.api.request(
            "GET", "/v1/runs/night/farms/farm-F99/night", self.auth["F07"])), (404, "NOT_FOUND"))

    def test_losing_a_race_to_open_returns_the_winning_record(self):
        real, raced = self.api.get, []

        def stale(key):
            row = real(key)
            if key["sk"].startswith("NIGHT") and len(raced) < 2:
                raced.append(1)
                if len(raced) == 2:
                    LocalAPI(self.demo).farm_request(
                        "PUT", self.run_, "FARMER", "F07", self.demo.metadata(self.run_), "farm-F07",
                        "alert/opened", "", {})
            return row
        with patch.object(self.api, "get", stale):
            self.assertEqual(self.open()["state"], "alert_opened")
        self.assertEqual(sum(a["event"] == "opened" for a in self.rows("AUDIT")), 1)

    def test_quiet_night_has_nothing_to_open(self):
        quiet, snapshot = Run("quiet"), self.demo.snapshot

        def warm(run, at):
            doc = snapshot(run, at)
            for rows in doc["models"].values():
                for hour in rows:
                    hour.update(temp_2m_c=15, dew_point_c=10)
            return doc
        with patch.object(self.demo, "snapshot", warm):
            self.demo.seed(quiet, "community.forecast")
            auth = "Bearer " + self.api.session(quiet, "F07")["token"]
            base = "/v1/runs/quiet/farms/farm-F07/"
            night = self.api.request("GET", base + "night", auth)[1]
            self.assertEqual((night["state"], night["alert"]), ("no_alert", None))
            self.assertEqual(self.refused(lambda: self.api.request("PUT", base + "alert/opened", auth, {})),
                             (409, "WRONG_STATE"))
        self.assertEqual(list(self.demo.rows(quiet, "ALERT")), [])

    def test_a_warmer_forecast_says_the_risk_has_passed(self):
        snapshot = self.demo.snapshot

        def warmer(run, at):
            doc = snapshot(run, at)
            if doc["fetched_at"].startswith("2026-01-15"):
                for rows in doc["models"].values():
                    for hour in rows:
                        hour.update(temp_2m_c=15, dew_point_c=10)
            return doc
        with patch.object(self.demo, "snapshot", warmer):
            advance(self.demo, self.run_, "2026-01-15T00:00:00+05:30")
            self.assertTrue(self.get()["alert"]["risk_passed"])
            self.assertFalse(self.get("?as_of=2026-01-14T21:15:00%2B05:30")["alert"]["risk_passed"])
        self.assertEqual(self.alert()["status"], "CLEARED")

    def test_whatsapp_gets_the_alert_once_per_night_and_shows_its_status(self):
        self.assertNotIn("message", self.get())
        calls = []

        def call(path, body=None):
            calls.append(body)
            return {"messages": [{"id": "wamid.1"}]}
        self.demo.use_messenger(WhatsApp("token", "111", "222", "910000012345",
                                         call=call, start=lambda work: work()))
        with redirect_stdout(StringIO()):
            self.demo.seed(Run("practice"), "community.demo")
            self.assertEqual(calls, [])
            self.demo.seed(Run("real"), "community.forecast")
            for clock in ("15T00:00", "14T21:15", "15T05:00"):
                advance(self.demo, Run("real"), f"2026-01-{clock}:00+05:30")
        self.assertEqual(len(calls), 1)
        auth = "Bearer " + self.api.session(Run("real"), "F07")["token"]
        night = self.api.request("GET", "/v1/runs/real/farms/farm-F07/night", auth)[1]
        for value in calls[0]["template"]["components"][0]["parameters"]:
            self.assertIn(value["text"], night["alert"]["text_hi"])
        self.assertEqual(night["message"],
                         {"channel": "whatsapp", "status": "accepted", "reason": None, "pending": False})


if __name__ == "__main__":
    unittest.main()
