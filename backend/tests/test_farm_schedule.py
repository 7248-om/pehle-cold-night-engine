import unittest

from pehle_engine.field_plan import build_field_plan, captures
from pehle_engine.fields import load_field_fixture


class FarmScheduleTests(unittest.TestCase):
    def test_extra_hours_cannot_double_book_one_pump(self):
        for crew in (5, 6):
            plan = build_field_plan(load_field_fixture(), captures(), "2026-01-15T00:00:00+05:30",
                                    overrides={"crew_hours": crew, "pump_hours": 12})["plan"]
            for result in (plan, plan["greedy"]):
                self.assertLessEqual(sum(o["action"] == "irrigate" for o in result["chosen"]), 1)
            self.assertEqual(plan["sensitivity"]["extra_pump_hour_gain_inr"], 0)

    def test_limits_and_availability(self):
        base = dict(people=4, cloth_fields=0, diesel_l=12,
                    pump=[{"from": "2026-01-15T01:00:00+05:30", "to": "2026-01-15T07:00:00+05:30"}])
        def choose(**limits):
            return build_field_plan(load_field_fixture(), captures(), "2026-01-15T00:00:00+05:30",
                                    overrides={"crew_hours": 8, "pump_hours": 6},
                                    availability=base | limits)["plan"]["chosen"]
        self.assertEqual(len(choose()), 1)
        self.assertFalse(choose(diesel_l=0))
        self.assertFalse(choose(pump=[]))
        self.assertFalse(choose(people=1))
        self.assertEqual(choose(cloth_fields=1, pump=[])[0]["action"], "cover")
