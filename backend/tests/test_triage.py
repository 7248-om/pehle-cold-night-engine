import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from pehle_engine.fields import load_field_fixture
from pehle_engine.models import ResourceInventory
from pehle_engine.triage import options_for, sensitivity, solve_exact, solve_greedy


class Guide(unittest.TestCase):
    def test_worked_example(self):
        data = load_field_fixture()
        fields = data["fields"]
        options = {f.field_id: list(options_for(f, data["actions"], score, 2))
                   for f, score in zip(fields, [600, 500, 300])}
        r = data["resources"]
        plan = solve_exact(fields, options, r)
        self.assertEqual([(o.field_id, o.action) for o in plan.chosen], [("A", "cover")])
        self.assertEqual(plan.total_benefit_inr, 27300)
        self.assertEqual(solve_greedy(fields, options, r)["total_benefit_inr"], 17600)
        self.assertEqual(sensitivity(fields, options, r, 27300),
                         dict(extra_crew_hour_gain_inr=10650, extra_pump_hour_gain_inr=950))
        self.assertEqual([solve_exact(fields, options, ResourceInventory(h, 3)).total_benefit_inr
                          for h in range(7, 11)], [37950, 37950, 43300, 43300])
        with self.assertRaises(ValueError):
            solve_exact(fields * 4, options, r)
