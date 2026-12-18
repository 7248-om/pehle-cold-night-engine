import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from pehle_engine.field_plan import build_field_plan, captures, load_field_fixture
from pehle_engine.frost_window import frost_windows, interpolate_hourly, run_schedule, field_temperature
from pehle_engine.models import HourlyForecast, FrostWindow


class FrostTests(unittest.TestCase):
    def test_hours(self):
        def point(h, t, cloud=0, wind=0):
            return HourlyForecast(f"2026-01-15T0{h}:00:00+05:30", t, 0, cloud, wind)
        rows = interpolate_hourly([point(0, 4.5), point(3, 2.4)])
        self.assertEqual([h.temp_2m_c for h in rows], [4.5, 3.8, 3.1, 2.4])
        self.assertEqual([h.interpolated for h in rows], [False, True, True, False])
        data = load_field_fixture()
        for p in [point(0, 2, wind=10), point(0, 2, cloud=100)]:
            self.assertEqual(field_temperature(p, data["fields"][0], data["pooling"])["pooling_c"], 0)

    def test_windows(self):
        self.assertEqual(frost_windows(range(7,10), [-2,0,-2], -1.5), [FrostWindow(7,9)])
        self.assertEqual(len(frost_windows(range(4), [-2,0,0,-2], -1.5)), 2)
        self.assertFalse(frost_windows(range(3), [-2,0,-2], -1.1, 0, 2))
        profile = load_field_fixture()["actions"]["irrigate"]
        run = run_schedule(FrostWindow(7,9), profile, (3,13))
        self.assertEqual((run.start, run.stop, run.hours), (6,11,5))
        self.assertGreaterEqual(run_schedule(FrostWindow(12,12), profile, (3,13)).hours, 2)

    def test_replay(self):
        def plan(t, conservative=False):
            return build_field_plan(load_field_fixture(), captures(), "2026-01-"+t+":00+05:30", conservative)
        self.assertEqual(plan("14T20:59")["status"], "no_forecast")
        first = plan("14T21:15")
        for t, hours, total in [("14T21:15",5,46500),("15T00:00",6,46500),("15T03:00",5,0),("15T05:00",5,0)]:
            d = plan(t)
            self.assertEqual(d["fields"][0]["run"]["hours"], hours)
            self.assertEqual(d["plan"]["total_benefit_inr"], total)
            self.assertEqual(len(d["plan"]["chosen"])+len(d["plan"]["skipped"]), 3)
            for a,b in zip(d["fields"],plan(t,True)["fields"]):
                if a["run"]:
                    self.assertLessEqual(b["run"]["start"],a["run"]["start"])
                    self.assertGreaterEqual(b["run"]["stop"],a["run"]["stop"])
        self.assertEqual(plan("14T21:15"), first)
