"""Offline consistency checks for the fictional replay starting state."""

import json
import unittest
from datetime import datetime
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


class CommunityTests(unittest.TestCase):
    def setUp(self):
        self.data = load("community.demo.json")
        self.scenario = self.data["scenario"]

    def index(self, table, key):
        rows = self.data[table]
        result = {row[key]: row for row in rows}
        self.assertEqual(len(rows), len(result))
        return result

    def test_community_links(self):
        d = self.data
        self.assertTrue(d["simulated"])
        self.assertEqual(load(d["forecast_file"])["zone_id"], d["forecast_zone_id"])
        zones = self.index("zones", "zone_id")
        self.assertIn(d["forecast_zone_id"], zones)
        for row in d["farmers"]:
            self.assertIn(row["zone_id"], zones)
        self.assertEqual(
            {(f["crop"], f["stage"]) for f in d["farmers"]},
            {(c["crop"], c["stage"]) for c in load("crops.json")["crops"]},
        )

    def test_dashboard_start_and_follow_up(self):
        farmers = self.index("farmers", "farmer_id")
        alerts = self.index("alerts", "alert_id")
        confirmations = self.index("confirmations", "alert_id")
        self.assertEqual(len(farmers), 10)
        self.assertCountEqual(farmers.keys(), [a["farmer_id"] for a in alerts.values()])
        self.index("alerts", "idempotency_key")
        self.assertEqual({i for i,a in alerts.items() if a["status"] == "CONFIRMED"}, set(confirmations))
        for key, record in confirmations.items():
            self.assertEqual(record["farmer_id"], alerts[key]["farmer_id"])
            self.assertTrue(datetime.fromisoformat(alerts[key]["send_time"]) <=
                            datetime.fromisoformat(record["confirmed_at"]) <=
                            datetime.fromisoformat(self.data["as_of"]))
        tap = self.scenario["confirm"]
        self.assertEqual(alerts[tap["alert_id"]]["farmer_id"], tap["farmer_id"])
        self.assertEqual(alerts[tap["alert_id"]]["status"], "PENDING")
        self.assertEqual(len(set(confirmations) | {tap["alert_id"]}), 7)
        unanswered = self.scenario["leave_unanswered"]
        self.assertNotEqual(unanswered, tap["alert_id"])
        self.assertEqual(alerts[unanswered]["status"], "PENDING")
        for record in self.data["alert_history"]:
            self.assertTrue(record["simulated"])
            self.assertIn(record["farmer_id"], farmers)
