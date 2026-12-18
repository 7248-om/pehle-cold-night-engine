"""Stage 1: one field check per capture, one alert per farm, and what each time can see."""
import unittest

from pehle_engine.field_plan import build_field_plan, captures
from pehle_engine.fields import load_field_fixture
from pehle_engine.night_flow import check_fields, night_view, record_check, state_at
from pehle_engine.timing import timestamp

START = {"farm_id": "farm-F07", "night": "2026-01-14"}


def at(clock):
    return timestamp(f"2026-01-{'14' if clock >= '12' else '15'}T{clock}:00+05:30")


class NightFlowTests(unittest.TestCase):
    def setUp(self):
        self.farm = load_field_fixture()

    def check(self, models):
        return check_fields(self.farm["fields"], self.farm["rules"], self.farm["pooling"], models)

    def warm(self):
        models = captures()[0]["models"]
        return {m: [{**h, "temp_2m_c": 15, "dew_point_c": 10} for h in rows] for m, rows in models.items()}

    def test_each_field_is_scored_against_its_own_threshold(self):
        rows = self.check(captures()[0]["models"])
        self.assertEqual([(r["field_id"], r["crop"], r["at_risk"], r["models_met"], r["model_count"]) for r in rows],
                         [("A", "potato", True, 3, 3), ("B", "mustard", True, 3, 3), ("C", "wheat", False, 0, 3)])
        self.assertEqual([r["threshold_is_placeholder"] for r in rows], [False, True, False])

    def test_scores_match_the_field_plan(self):
        for capture in captures():
            plan = build_field_plan(self.farm, [capture], capture["fetched_at"])
            self.assertEqual([r["score_pm"] for r in self.check(capture["models"])],
                             [f["score_pm"] for f in plan["fields"]])

    def test_a_score_equal_to_the_cutoff_does_not_alert(self):
        rules = {k: {**r, "cost_weight": 1, "loss_weight": 1} for k, r in self.farm["rules"].items()}
        rows = check_fields(self.farm["fields"], rules, self.farm["pooling"], captures()[0]["models"])
        self.assertEqual([r["score_pm"] for r in rows], [1000, 1000, 0])
        self.assertFalse(any(r["at_risk"] for r in rows))

    def test_first_crossing_creates_the_only_alert(self):
        night = dict(START)
        for capture in captures():
            night = record_check(night, self.check(capture["models"]), timestamp(capture["fetched_at"]), "A07")
        alert = night["alert"]
        self.assertEqual((alert["alert_id"], alert["sent_at"]), ("A07", "2026-01-14T21:00:00+05:30"))
        self.assertEqual(alert["action_by"], "2026-01-14T23:00:00+05:30")
        self.assertEqual([f["field_id"] for f in alert["fields_at_risk"]], ["A", "B"])
        self.assertEqual(len(night["checks"]), 3)

    def test_message_names_the_crops_and_the_deadline_in_words(self):
        alert = record_check(START, self.check(captures()[0]["models"]), at("21:00"), "A07")["alert"]
        self.assertIn("आलू और सरसों", alert["text_hi"])
        self.assertIn("रात ग्यारह बजे से पहले", alert["text_hi"])
        self.assertIn("potato and mustard", alert["text_en"])
        self.assertIn("before 11:00 PM", alert["text_en"])

    def test_quiet_night_then_a_later_capture_crosses(self):
        night = record_check(START, self.check(self.warm()), at("21:00"), "A07")
        self.assertEqual((night["alert"], state_at(night, at("21:15"))), (None, "no_alert"))
        night = record_check(night, self.check(captures()[0]["models"]), at("00:00"), "A07")
        self.assertEqual(state_at(night, at("00:00")), "alert_sent")
        self.assertEqual(state_at(night, at("22:00")), "no_alert")

    def test_deadline_shrinks_to_the_first_frost_hour_then_disappears(self):
        rows = [{**r, "first_frost": "2026-01-15T01:00:00+05:30"} if r["at_risk"] else r
                for r in self.check(captures()[0]["models"])]
        self.assertEqual(record_check(START, rows, at("00:00"), "A07")["alert"]["action_by"],
                         "2026-01-15T01:00:00+05:30")
        late = record_check(START, rows, at("03:00"), "A07")["alert"]
        self.assertIsNone(late["action_by"])
        self.assertIn("अभी देखें", late["text_hi"])

    def test_view_hides_what_had_not_happened_and_marks_old_data(self):
        night = record_check(START, self.check(captures()[0]["models"]), at("21:00"), "A07")
        night["times"]["alert_opened"] = at("22:30").isoformat()
        capture = {"fetched_at": at("21:00").isoformat(), "source": "demo"}
        status = {"reminded_at": at("22:00").isoformat()}
        early = night_view(night, status, at("21:15"), at("22:30"), capture)
        self.assertEqual((early["state"], early["read_only"]), ("alert_sent", True))
        self.assertIsNone(early["alert"]["opened_at"])
        self.assertIsNone(early["alert"]["reminded_at"])
        now = night_view(night, status, at("22:30"), at("22:30"), capture)
        self.assertEqual((now["state"], now["read_only"]), ("alert_opened", False))
        self.assertIsNotNone(now["alert"]["reminded_at"])
        self.assertFalse(night_view(night, status, at("00:00"), at("00:00"), capture)["forecast"]["stale"])
        self.assertTrue(night_view(night, status, at("00:01"), at("00:01"), capture)["forecast"]["stale"])


if __name__ == "__main__":
    unittest.main()
