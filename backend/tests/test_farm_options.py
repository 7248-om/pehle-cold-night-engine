"""Strategy, resource, outage and money comparisons for the synthetic farm (A01–A03, A05)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from pehle_engine.farm_options import compare, read_compare, resource_advice
from pehle_engine.farm_work import change
from pehle_engine.field_plan import build_field_plan, captures
from pehle_engine.fields import load_field_fixture
from pehle_engine.models import ActionOption, ResourceInventory

MIDNIGHT = "2026-01-15T00:00:00+05:30"
EVENING = "2026-01-14T21:15:00+05:30"


def tasks(result):
    return [(t["field_id"], t["action"]) for t in result["tasks"]]


class StrategyTests(unittest.TestCase):
    def test_recommended_and_greedy_reconcile_with_the_solver(self):
        for overrides in ({}, {"crew_hours": 9, "pump_hours": 6}, {"crew_hours": 7, "pump_hours": 6}):
            data = compare(load_field_fixture(), captures(), MIDNIGHT, overrides)
            plan = build_field_plan(load_field_fixture(), captures(), MIDNIGHT, False, overrides)["plan"]
            rows = {s["scenario"]: s for s in data["scenarios"]}
            self.assertEqual(rows["recommended"]["net_benefit_inr"], plan["total_benefit_inr"])
            self.assertEqual(rows["greedy"]["net_benefit_inr"], plan["greedy"]["total_benefit_inr"])
            self.assertEqual(rows["no_action"]["net_benefit_inr"], 0)

    def test_budget_spends_less_for_the_same_field_count(self):
        data = compare(load_field_fixture(), captures(), MIDNIGHT, {"crew_hours": 9, "pump_hours": 6}, target=2)
        by = {s["strategy"]: s for s in data["strategies"]}
        self.assertEqual(tasks(by["recommended"]), [("A", "cover"), ("B", "cover")])
        self.assertEqual(tasks(by["budget"]), [("A", "cover"), ("B", "irrigate")])
        spend = lambda s: s["action_cost_inr"] + s["fuel_inr"]
        self.assertEqual((spend(by["recommended"]), spend(by["budget"])), (3500, 3180))
        self.assertGreater(by["recommended"]["net_benefit_inr"], by["budget"]["net_benefit_inr"])

    def test_infeasible_target_is_reported(self):
        data = compare(load_field_fixture(), captures(), MIDNIGHT, target=3)
        budget = next(s for s in data["strategies"] if s["strategy"] == "budget")
        self.assertFalse(budget["feasible"])
        self.assertIn("No plan protects 3", budget["why"])

    def test_conservative_widens_runs(self):
        data = compare(load_field_fixture(), captures(), MIDNIGHT)
        self.assertEqual([s["strategy"] for s in data["strategies"]], ["recommended", "budget", "conservative"])
        self.assertTrue(all(isinstance(s["net_benefit_inr"], int) for s in data["scenarios"]))

    def test_overnight_irrigation_cannot_share_one_pump(self):
        rows = {s["scenario"]: s for s in compare(load_field_fixture(), captures(), MIDNIGHT)["scenarios"]}
        night = rows["overnight_irrigation"]
        self.assertEqual(tasks(night), [("A", "irrigate"), ("B", "irrigate")])
        self.assertEqual((night["pump_h"], night["fuel_l"], night["fuel_inr"]), (20, 40, 3600))
        self.assertFalse(night["feasible"])

    def test_before_first_capture(self):
        self.assertEqual(compare(load_field_fixture(), captures(), "2026-01-14T20:59:00+05:30")["status"],
                         "no_forecast")

    def test_query_validation_and_role(self):
        get = lambda at: captures()
        with self.assertRaises(PermissionError):
            read_compare({}, "farmer", "F07", MIDNIGHT, get)
        for bad in ({"crew_hours": "-1"}, {"target": "4"}, {"pump_down": "01:30-03:00"},
                    {"pump_down": "08:00-09:00"}, {"pump_down": "03:00-01:00"}, {"other": "1"}):
            with self.assertRaises(ValueError, msg=bad):
                read_compare(bad, "coordinator", "C1", MIDNIGHT, get)


class ResourceAdviceTests(unittest.TestCase):
    def test_demo_needs_three_crew_hours(self):
        advice = compare(load_field_fixture(), captures(), MIDNIGHT)["resource_advice"]
        self.assertEqual((advice["extra_crew_h"], advice["extra_pump_h"]), (3, 0))
        self.assertEqual(advice["adds"][0]["field_id"], "B")
        self.assertEqual(advice["benefit_gain_inr"], 34000)

    def test_either_resource_alone_fails(self):
        fields = load_field_fixture()["fields"][:2]
        options = {"A": [ActionOption("A", "cover", 4, 0, 46500, 1000)],
                   "B": [ActionOption("B", "irrigate", 3, 6, 21900, 1000)]}
        limits = ResourceInventory(6, 3)
        from pehle_engine.triage import solve_exact
        current = solve_exact(fields, options, limits)
        advice = resource_advice(fields, options, limits, lambda chosen: True, current)
        self.assertEqual((advice["extra_crew_h"], advice["extra_pump_h"]), (1, 3))
        self.assertFalse(advice["crew_only_works"] or advice["pump_only_works"])
        self.assertIn("not enough", advice["why"])


class OutageTests(unittest.TestCase):
    def test_read_only_outage_drops_the_blocked_run(self):
        before = compare(load_field_fixture(), captures(), MIDNIGHT, {"crew_hours": 7, "pump_hours": 6})
        after = compare(load_field_fixture(), captures(), MIDNIGHT, {"crew_hours": 7, "pump_hours": 6},
                        pump_down="01:00-03:00")
        self.assertEqual(tasks(before["strategies"][0]), [("A", "cover"), ("B", "irrigate")])
        self.assertEqual(tasks(after["strategies"][0]), [("A", "cover")])
        self.assertEqual(after["pump_down"]["from"], "2026-01-15T01:00:00+05:30")

    def saved(self):
        cap = captures()[0]
        row = dict(night="2026-01-14", revision=1)
        res = change("resources", dict(revision=1, people=3, hours_each=3, cloth_fields=1, diesel_l=None,
                     pump=[{"from": "2026-01-14T22:00:00+05:30", "to": "2026-01-15T07:00:00+05:30"}]),
                     row, EVENING, cap)
        row["work"] = [dict(res, at=EVENING)]
        plan = change("plan", dict(revision=2, conservative=False), row, EVENING, cap)
        row["work"].append(dict(plan, at=EVENING))
        return row, cap

    def test_saved_schedule_replans_without_the_outage(self):
        row, cap = self.saved()
        self.assertEqual(tasks(row["work"][-1]), [("B", "irrigate"), ("A", "cover")])
        result = change("outage", {"revision": 3, "from": "2026-01-15T01:00:00+05:30",
                                   "to": "2026-01-15T03:00:00+05:30"}, row, EVENING, cap)
        self.assertEqual(tasks(result), [("A", "cover")])
        self.assertEqual(result["outage"]["pump_minutes_lost"], 120)
        self.assertEqual([w["to"][11:16] for w in result["resources"]["pump"]], ["01:00", "07:00"])
        self.assertIn("B", [s["field_id"] for s in result["skipped"]])

    def test_completed_work_is_kept(self):
        row, cap = self.saved()
        done = change("done", {"revision": 3, "field_id": "A"}, row, EVENING, cap)
        row["work"].append(dict(done, at=EVENING))
        result = change("outage", {"revision": 4, "from": "2026-01-14T22:00:00+05:30",
                                   "to": "2026-01-15T07:00:00+05:30"}, row, EVENING, cap)
        self.assertEqual(tasks(result), [("A", "cover")])
        self.assertEqual(result["completed"], {"A": EVENING})

    def test_outage_validation(self):
        row, cap = self.saved()
        for body in ({"revision": 3, "from": "2026-01-14T21:00:00+05:30", "to": "2026-01-14T22:00:00+05:30"},
                     {"revision": 3, "from": "2026-01-15T03:00:00+05:30", "to": "2026-01-15T01:00:00+05:30"},
                     {"revision": 3, "from": "2026-01-15T06:00:00+05:30", "to": "2026-01-15T08:00:00+05:30"},
                     {"revision": 3, "from": "x", "to": "2026-01-15T03:00:00+05:30"}):
            with self.assertRaises(ValueError, msg=body):
                change("outage", body, row, EVENING, cap)
        with self.assertRaises(ValueError):
            change("outage", {"revision": 1, "from": "2026-01-15T01:00:00+05:30",
                              "to": "2026-01-15T03:00:00+05:30"},
                   dict(night="2026-01-14", revision=1, work=[{}]), EVENING, cap)


if __name__ == "__main__":
    unittest.main()
