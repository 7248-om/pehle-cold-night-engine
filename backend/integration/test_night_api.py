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



    def inputs(self, revision):
        return dict(revision=revision, people=3, hours_each=2, cloth_fields=None, diesel_l=None,
                    pump=[{"from": "2026-01-15T01:00:00+05:30", "to": "2026-01-15T07:00:00+05:30"}])

    def step(self, action, body, actor="F07"):
        return self.api.request("POST" if action in ("plan", "schedule") else "PUT",
                                BASE + action, self.auth[actor], body)[1]

    def test_farm_resources(self):
        body = self.inputs(self.get()["revision"])
        self.assertEqual(self.refused(lambda: self.step("resources", body))[0], 409)
        body = self.inputs(self.open()["revision"])
        self.assertEqual(self.refused(lambda: self.step("resources", body, "F08"))[0], 403)
        for bad in (dict(people=True), dict(pump=body["pump"]*2), dict(diesel_l=-1)):
            self.assertEqual(self.refused(lambda: self.step("resources", body | bad))[0], 400)
        saved = self.step("resources", body)
        self.assertEqual(saved["state"], "resources_entered")
        self.assertEqual(self.get()["resources"]["pump_minutes"], 360)
        self.assertEqual(self.refused(lambda: self.step("resources", body))[0], 409)
        self.assertNotIn("resources", self.get("?as_of=2026-01-14T21:00:00%2B05:30"))

    def make_schedule(self):
        saved = self.step("resources", self.inputs(self.open()["revision"]))
        return self.step("plan", dict(revision=saved["revision"], conservative=False))

    def test_schedule_survives_and_marks_forecast_change(self):
        plan = self.make_schedule()
        self.assertTrue(plan["tasks"])
        self.assertFalse(plan["outdated"])
        self.assertEqual(plan["tasks"], self.get()["tasks"])
        advance(self.demo, self.run_, "2026-01-15T00:00:00+05:30")
        changed = self.get()
        self.assertTrue(changed["outdated"])
        self.assertEqual(changed["tasks"], plan["tasks"])
        self.assertEqual(self.get()["revision"], changed["revision"])
        updated = self.step("plan", dict(revision=changed["revision"], conservative=False))
        self.assertEqual(updated["tasks"], changed["proposal"]["tasks"])
        self.assertFalse(updated["outdated"])
        self.assertFalse(self.get("?as_of=2026-01-14T21:15:00%2B05:30")["outdated"])

    def test_done_is_separate_from_open_and_revision_guarded(self):
        plan = self.make_schedule()
        self.assertFalse(plan["completed"])
        body = dict(revision=plan["revision"], field_id="A")
        self.assertEqual(self.refused(lambda: self.step("done", body | {"field_id": "C"}))[0], 400)
        result = self.step("done", body)
        self.assertEqual(result["completed"]["A"], plan["now"])
        self.assertEqual(self.refused(lambda: self.step("done", body))[0], 409)
        self.assertEqual(self.get()["completed"], result["completed"])


    def test_morning_review_without_a_schedule(self):
        values = {"A": "clear", "B": "changes", "C": "unseen"}
        body = dict(revision=self.open()["revision"], observations=values)
        self.assertEqual(self.refused(lambda: self.step("observations", body))[0], 400)
        advance(self.demo, self.run_, "2026-01-15T08:00:00+05:30")
        body["revision"] = self.get()["revision"]
        self.step("observations", body)
        self.assertEqual(self.get()["observations"], values)
        self.assertNotIn("observations", self.get("?as_of=2026-01-15T05:00:00%2B05:30"))

    def test_partial_replan_reserves_completed_work(self):
        inputs = self.inputs(self.open()["revision"])
        saved = self.step("resources", inputs | {"people": 5, "cloth_fields": 2})
        plan = self.step("plan", dict(revision=saved["revision"], conservative=False))
        self.assertEqual(len(plan["tasks"]), 2)
        result = self.step("done", dict(revision=plan["revision"], field_id="A"))
        revised = self.step("plan", dict(revision=result["revision"], conservative=True))
        self.assertEqual(revised["completed"], result["completed"])
        self.assertEqual([t for t in revised["tasks"] if t["field_id"] == "A"],
                         [t for t in plan["tasks"] if t["field_id"] == "A"])
        self.assertLessEqual(sum(t["crew_minutes"] for t in revised["tasks"]), 600)

    def test_pump_completion_requires_finished_run(self):
        inputs = self.inputs(self.open()["revision"])
        saved = self.step("resources", inputs | {"cloth_fields": 0, "pump": [
            {"from": "2026-01-14T21:00:00+05:30", "to": "2026-01-15T07:00:00+05:30"}]})
        plan = self.step("plan", dict(revision=saved["revision"], conservative=False))
        task = plan["tasks"][0]
        body = dict(revision=plan["revision"], field_id=task["field_id"])
        self.assertEqual(self.refused(lambda: self.step("done", body))[0], 400)
        advance(self.demo, self.run_, "2026-01-15T08:00:00+05:30")
        body["revision"] = self.get()["revision"]
        self.assertEqual(self.step("done", body)["state"], "action_done")
        self.assertFalse(self.get("?as_of=2026-01-15T05:00:00%2B05:30")["completed"])

    def test_pump_outage_replans_unfinished_work(self):
        inputs = self.inputs(self.open()["revision"])
        saved = self.step("resources", inputs | {"people": 3, "hours_each": 3, "cloth_fields": 1, "pump": [
            {"from": "2026-01-14T22:00:00+05:30", "to": "2026-01-15T07:00:00+05:30"}]})
        plan = self.step("plan", dict(revision=saved["revision"], conservative=False))
        self.assertIn("irrigate", [t["action"] for t in plan["tasks"]])
        body = {"revision": plan["revision"], "from": "2026-01-15T01:00:00+05:30",
                "to": "2026-01-15T03:00:00+05:30"}
        self.assertEqual(self.refused(lambda: self.step("outage", body, "F08"))[0], 403)
        self.assertEqual(self.refused(lambda: self.step("outage", body | {"to": "x"}))[0], 400)
        result = self.step("outage", body)
        self.assertNotIn("irrigate", [t["action"] for t in result["tasks"]])
        self.assertEqual(result["outage"]["pump_minutes_lost"], 120)
        self.assertEqual(self.get()["outage"], result["outage"])
        history = self.get()["plan_history"]
        self.assertEqual([p["plan_id"] for p in history], [plan["plan_id"], result["plan_id"]])
        self.assertEqual(history[-1]["outage"], result["outage"])
        self.assertEqual(self.get("?as_of=2026-01-14T21:00:00%2B05:30")["plan_history"], [])
        self.assertEqual(self.refused(lambda: self.step("outage", body))[0], 409)


if __name__ == "__main__":
    unittest.main()
