"""The lightweight replay also handles jumps and read-only previews."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from pehle_engine.run_store import RunStore


class EscalationTests(unittest.TestCase):
    def test_jump_to_midnight(self):
        store = RunStore()
        meta, _ = store.create_or_get_run("C1", "community.demo", "demo")
        run = meta["run_id"]
        store.confirm_alert(run, "A07", "F07", meta["as_of"])
        store.advance_clock(run, "2026-01-15T00:00:00+05:30")
        self.assertNotIn("reminded_at", store.get_alert(run, "A07"))
        flagged = store.get_alert(run, "A08")
        self.assertEqual(flagged["status"], "FLAGGED")
        self.assertEqual(flagged["reminded_at"], "2026-01-14T22:00:00+05:30")
        store.advance_clock(run, "2026-01-14T21:15:00+05:30")
        self.assertEqual(store.get_alert(run, "A08"), flagged)
