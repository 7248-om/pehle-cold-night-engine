"""Phase 2 tests: decision explanations, multi-night comparison, and farm suggestions."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))

from pehle_engine.explanations import explain_skipped, resolve_explanation, validate_explanation
from pehle_engine.farm_options import compare
from pehle_engine.farm_suggestions import build_farm_suggestions
from pehle_engine.field_plan import build_field_plan, captures
from pehle_engine.fields import load_field_fixture
from pehle_engine.models import ActionOption, ResourceInventory
from pehle_engine.multi_night import compare_nights, load_demo_night_forecasts, read_multi_night
from pehle_engine.storage import Run
from pehle_engine.triage import solve_exact
from local_api import LocalAPI
from local_demo import offline_stack

MIDNIGHT = "2026-01-15T00:00:00+05:30"


class DecisionExplanationTests(unittest.TestCase):
    def test_demo_compare_explains_skipped_field_in_en_and_hi(self):
        data = compare(load_field_fixture(), captures(), MIDNIGHT)
        skipped = {s["field_id"]: s for s in data["skipped"]}
        self.assertIn("B", skipped)
        self.assertIn("C", skipped)
        b = skipped["B"]
        self.assertEqual(b["binding_constraint"], "crew_only")
        self.assertEqual(b["smallest_change"]["extra_crew_h"], 3)
        self.assertEqual(b["smallest_change"]["extra_pump_h"], 0)
        self.assertEqual(b["explanation_source"], "deterministic")
        self.assertIn("Field B", b["text_en"])
        self.assertIn("खेत B", b["text_hi"])
        self.assertEqual(skipped["C"]["binding_constraint"], "no_window")

    def test_extra_labour_alone_cannot_help_when_pump_binds(self):
        fields = load_field_fixture()["fields"][:2]
        options = {
            "A": [ActionOption("A", "cover", 4, 0, 46500, 1000)],
            "B": [ActionOption("B", "irrigate", 3, 6, 21900, 1000)],
        }
        # 8 crew hours covers A + B (7h needed), so labour is not short; pump (3h vs 6h) binds.
        limits = ResourceInventory(crew_hours=8, pump_hours=3)
        plan = solve_exact(fields, options, limits)
        skipped = explain_skipped(fields, options, {}, limits, lambda _: True, plan)
        self.assertEqual(len(skipped), 1)
        b = skipped[0]
        self.assertEqual(b["field_id"], "B")
        self.assertEqual(b["binding_constraint"], "pump_only")
        self.assertFalse(b["smallest_change"]["crew_only_works"])
        self.assertTrue(b["smallest_change"]["pump_only_works"])
        self.assertEqual((b["smallest_change"]["extra_crew_h"], b["smallest_change"]["extra_pump_h"]), (0, 3))
        self.assertIn("Adding crew hours alone cannot include field B", b["text_en"])
        self.assertIn("केवल काम के घंटे बढ़ाने से खेत B नहीं जुड़ सकता", b["text_hi"])

    def test_neither_crew_nor_pump_alone_helps(self):
        fields = load_field_fixture()["fields"][:2]
        options = {
            "A": [ActionOption("A", "cover", 4, 0, 46500, 1000)],
            "B": [ActionOption("B", "irrigate", 3, 6, 21900, 1000)],
        }
        limits = ResourceInventory(crew_hours=6, pump_hours=3)
        plan = solve_exact(fields, options, limits)
        b = explain_skipped(fields, options, {}, limits, lambda _: True, plan)[0]
        self.assertEqual(b["binding_constraint"], "both_crew_and_pump")
        self.assertFalse(b["smallest_change"]["crew_only_works"])
        self.assertFalse(b["smallest_change"]["pump_only_works"])
        self.assertEqual((b["smallest_change"]["extra_crew_h"], b["smallest_change"]["extra_pump_h"]), (1, 3))

    def test_outage_explanation_is_reported(self):
        data = compare(load_field_fixture(), captures(), MIDNIGHT, {"crew_hours": 7, "pump_hours": 6},
                       pump_down="01:00-03:00")
        skipped = {s["field_id"]: s for s in data["skipped"]}
        self.assertIn("B", skipped)
        self.assertTrue(skipped["B"]["text_en"])
        self.assertTrue(skipped["B"]["text_hi"])

    def test_field_plan_carries_bilingual_skipped_explanations(self):
        plan = build_field_plan(load_field_fixture(), captures(), MIDNIGHT)["plan"]
        b = next(s for s in plan["skipped"] if s["field_id"] == "B")
        self.assertEqual(b["explanation_source"], "deterministic")
        self.assertIn("text_en", b)
        self.assertIn("text_hi", b)

    def test_validator_rejects_changed_numbers_decisions_and_errors(self):
        deterministic = "Field B is skipped. Smallest change: +0 crew h and +3 pump h to pump field B (₹21,900)."
        expected_nums = [0, 3, 21900]
        expected_dec = {"field_id": "B", "skipped": ["B"], "suggested_action": "irrigate"}

        # Default uses deterministic text without calling any rewriter.
        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec)
        self.assertEqual(text, deterministic)
        self.assertEqual(meta["source"], "deterministic")

        # Valid rewrite preserving numbers and decision is accepted.
        good = "Field B is skipped for now; adding 0 crew h and 3 pump h allows pump on field B (+₹21,900)."
        self.assertEqual(validate_explanation(good, expected_nums, expected_dec), (True, None))
        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec, lambda _: good)
        self.assertEqual(meta["source"], "rewriter")

        # Changed number rejected -> fallback.
        bad_num = "Field B is skipped; adding 0 crew h and 2 pump h allows pump on field B (+₹21,900)."
        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec, lambda _: bad_num)
        self.assertEqual(text, deterministic)
        self.assertEqual(meta["fallback_reason"], "numbers_mismatch")

        # Flipped decision rejected -> fallback.
        bad_dec = "Field B is scheduled. Adding 0 crew h and 3 pump h allows pump (+₹21,900)."
        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec, lambda _: bad_dec)
        self.assertEqual(text, deterministic)
        self.assertEqual(meta["fallback_reason"], "decision_flipped")

        # Flipped action rejected -> fallback.
        bad_act = "Field B is skipped; adding 0 crew h and 3 pump h allows cover on field B (+₹21,900)."
        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec, lambda _: bad_act)
        self.assertEqual(text, deterministic)
        self.assertEqual(meta["fallback_reason"], "action_flipped")

        # Forbidden claim rejected -> fallback.
        bad_claim = "Field B is skipped; frost probability needs 0 crew h and 3 pump h for pump (+₹21,900)."
        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec, lambda _: bad_claim)
        self.assertEqual(text, deterministic)
        self.assertEqual(meta["fallback_reason"], "forbidden_claim")

        # Exception falls back cleanly.
        def boom(_):
            raise RuntimeError("Bedrock unavailable")

        text, meta = resolve_explanation(deterministic, expected_nums, expected_dec, boom)
        self.assertEqual(text, deterministic)
        self.assertEqual(meta["fallback_reason"], "rewriter_error")


class MultiNightTests(unittest.TestCase):
    def test_compares_two_dated_forecasts_and_keeps_tasks_separate(self):
        result = compare_nights(
            load_field_fixture(),
            load_demo_night_forecasts(),
            ["2026-01-14", "2026-12-17"],
        )
        self.assertTrue(result["tasks_kept_separate"])
        by_night = {n["night"]: n for n in result["nights"]}
        self.assertEqual(by_night["2026-01-14"]["status"], "ok")
        self.assertEqual(by_night["2026-12-17"]["status"], "ok")
        self.assertTrue(by_night["2026-01-14"]["tasks"])
        self.assertEqual(by_night["2026-12-17"]["tasks"], [])
        self.assertTrue(all(t["night"] == "2026-01-14" for t in by_night["2026-01-14"]["tasks"]))

    def test_missing_forecast_is_shown_explicitly(self):
        result = compare_nights(
            load_field_fixture(),
            load_demo_night_forecasts(),
            ["2026-01-14", "2026-01-16"],
        )
        missing = result["nights"][1]
        self.assertEqual(missing["status"], "missing_forecast")
        self.assertEqual(missing["tasks"], [])
        self.assertIn("2026-01-16", missing["missing_reason_en"])
        self.assertIn("2026-01-16", missing["missing_reason_hi"])

    def test_rejects_bad_dates_duplicates_and_other_zone(self):
        forecasts = load_demo_night_forecasts()
        with self.assertRaises(ValueError):
            compare_nights(load_field_fixture(), forecasts, ["not-a-date"])
        with self.assertRaises(ValueError):
            compare_nights(load_field_fixture(), forecasts, ["2026-01-14", "2026-01-14"])
        wrong_zone = [{"zone_id": "other-zone", **forecasts["2026-12-17"][0]}]
        wrong_zone[0]["zone_id"] = "other-zone"
        with self.assertRaises(ValueError):
            compare_nights(load_field_fixture(), {"2026-12-17": wrong_zone}, ["2026-12-17"])

    def test_role_checks_and_local_api_route(self):
        with self.assertRaises(PermissionError):
            read_multi_night({}, "farmer", "F08")
        ok = read_multi_night({"nights": "2026-01-14,2026-01-16"}, "farmer", "F07")
        self.assertEqual([n["status"] for n in ok["nights"]], ["ok", "missing_forecast"])

        with offline_stack() as demo:
            run = Run("RMULTI")
            demo.seed(run)
            api = LocalAPI(demo)
            coord = api.session(run, "C1")["token"]
            sita = api.session(run, "F07")["token"]
            other = api.session(run, "F08")["token"]
            status, body = api.request(
                "GET", "/v1/runs/RMULTI/field-plan/multi-night?nights=2026-01-14,2026-12-17,2026-01-16",
                f"Bearer {coord}",
            )
            self.assertEqual(status, 200)
            self.assertEqual([n["status"] for n in body["nights"]], ["ok", "ok", "missing_forecast"])
            status_f07, _ = api.request(
                "GET", "/v1/runs/RMULTI/field-plan/multi-night?nights=2026-01-14",
                f"Bearer {sita}",
            )
            self.assertEqual(status_f07, 200)
            with self.assertRaises(Exception):
                api.request("GET", "/v1/runs/RMULTI/field-plan/multi-night", f"Bearer {other}")


class FarmSuggestionTests(unittest.TestCase):
    def setUp(self):
        self.fixture = load_field_fixture()
        self.fields = [
            {"field_id": f.field_id, "crop": f.crop, "position": f.position}
            for f in self.fixture["fields"]
        ]
        self.crops_before = (ROOT / "data" / "crops.json").read_text(encoding="utf-8")

    def test_no_history_returns_baseline_plan_unchanged(self):
        out = build_farm_suggestions("farm-F07", self.fields, [], current_night="2026-01-14")
        self.assertFalse(out["has_history"])
        self.assertTrue(out["thresholds_unchanged"])
        self.assertEqual(out["suggestions"], [])
        self.assertIn("baseline plan", out["baseline_note_en"])
        self.assertEqual((ROOT / "data" / "crops.json").read_text(encoding="utf-8"), self.crops_before)

    def test_same_farm_dated_observation_surfaces_and_ignores_other_farms(self):
        history = [
            {
                "farm_id": "farm-F08",
                "night": "2026-01-12",
                "observed_at": "2026-01-13T08:00:00+05:30",
                "observations": {"A": "changes", "B": "changes"},
            },
            {
                "farm_id": "farm-F07",
                "night": "2026-01-10",
                "observed_at": "2026-01-11T08:00:00+05:30",
                "observations": {"A": "clear", "B": "unseen"},
            },
            {
                "farm_id": "farm-F07",
                "night": "2026-01-12",
                "observed_at": "2026-01-13T08:00:00+05:30",
                "observations": {"A": "changes", "B": "unsure"},
            },
            # Same-night record must not be surfaced as prior history.
            {
                "farm_id": "farm-F07",
                "night": "2026-01-14",
                "observed_at": "2026-01-15T08:00:00+05:30",
                "observations": {"C": "changes"},
            },
        ]
        out = build_farm_suggestions("farm-F07", self.fields, history, current_night="2026-01-14")
        self.assertTrue(out["has_history"])
        self.assertTrue(out["thresholds_unchanged"])
        by_field = {s["field_id"]: s for s in out["suggestions"]}
        self.assertEqual(set(by_field.keys()), {"A", "B"})
        self.assertEqual(by_field["A"]["observation"], "changes")
        self.assertEqual(by_field["A"]["night"], "2026-01-12")
        self.assertIn("2026-01-12", by_field["A"]["text_en"])
        self.assertIn("2026-01-12", by_field["A"]["text_hi"])
        self.assertEqual(by_field["B"]["observation"], "unsure")
        # Ensure crop thresholds file stays completely untouched.
        crops = json.loads((ROOT / "data" / "crops.json").read_text(encoding="utf-8"))
        self.assertTrue(crops["crops"])
        self.assertEqual((ROOT / "data" / "crops.json").read_text(encoding="utf-8"), self.crops_before)


if __name__ == "__main__":
    unittest.main()
