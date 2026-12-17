"""Alert event times shared by both dashboard adapters."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from pehle_engine.forecast_alerts import alert_events  # noqa: E402

FARMERS = {"F01": {"name": "Meena", "zone_id": "z1"}, "F02": {"name": "Ravi", "zone_id": "z2"}}
ZONES = {"z1": "Market"}


def alert(alert_id, farmer_id, status, **times):
    return {"alert_id": alert_id, "farmer_id": farmer_id, "audience": "farmer", "status": status, **times}


class AlertEventTests(unittest.TestCase):
    def test_times_are_ist_and_missing_steps_stay_none(self):
        rows = alert_events(
            [alert("A02", "F02", "FLAGGED", send_time="2026-01-14T15:30:00Z",
                   reminded_at="2026-01-14T22:00:00+05:30", notified_at="2026-01-15T00:00:00+05:30"),
             alert("A01", "F01", "CONFIRMED", send_time="2026-01-14T21:00:00+05:30")],
            [{"alert_id": "A01", "farmer_id": "F01", "confirmed_at": "2026-01-14T21:02:00+05:30"}],
            FARMERS, ZONES)
        self.assertEqual([r["alert_id"] for r in rows], ["A01", "A02"])
        self.assertEqual(rows[0]["confirmed_at"], "2026-01-14T21:02:00+05:30")
        self.assertIsNone(rows[0]["reminded_at"])
        self.assertEqual(rows[1]["send_time"], "2026-01-14T21:00:00+05:30")
        self.assertEqual(rows[1]["notified_at"], "2026-01-15T00:00:00+05:30")
        self.assertEqual((rows[1]["name"], rows[1]["zone"]), ("Ravi", "z2"))

    def test_skips_cleared_and_non_farmer_alerts(self):
        rows = alert_events(
            [alert("A01", "F01", "CLEARED", send_time="2026-01-14T21:00:00+05:30"),
             {**alert("S1", "F01", "PENDING", send_time="2026-01-14T21:00:00+05:30"), "audience": "shelter"}],
            [], FARMERS, ZONES)
        self.assertEqual(rows, [])


if __name__ == "__main__":
    unittest.main()
