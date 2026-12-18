"""Exercise the HTTP parser and Moto-backed routes without opening a network port."""

import io
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from local_demo import LocalAPI, LocalHandler, Run, offline_stack
from aws_trace import SdkTrace

EXAMPLES = json.loads((ROOT.parent / "docs/api-examples.json").read_text())
ORIGIN = "http://localhost:5173"


class QuietHandler(LocalHandler):
    def log_message(self, *args):
        pass


class LocalApiTests(unittest.TestCase):
    def setUp(self):
        demo = self.enterContext(offline_stack())
        demo.seed(Run("R1"))
        self.server = SimpleNamespace(demo=demo, current=Run("R1"), api=LocalAPI(demo))
        self.tokens = {}

    def test_field_parity(self):
        from pehle_engine.field_plan import captures, read_plan
        from urllib.parse import urlencode
        path = "/v1/runs/R1/field-plan"
        for tick in ("14T20:59", "14T21:15", "15T00:00", "15T03:00", "14T21:15"):
            query = {"as_of": "2026-01-" + tick + ":00+05:30"}
            result = self.send("GET", path + "?" + urlencode(query), 200, "C1")
            expected = read_plan(query, "coordinator", "C1", None, lambda at: captures())
            self.assertEqual(result, json.loads(json.dumps(expected)))
        self.send("GET", path + "?pump_hours=4", 403, "F07")
        self.send("GET", path + "?crew_hours=-1", 400, "C1")

    def test_field_comparison_route(self):
        from pehle_engine.farm_options import read_compare
        from pehle_engine.field_plan import captures
        from urllib.parse import urlencode
        path = "/v1/runs/R1/field-plan/compare"
        for query in ({"as_of": "2026-01-15T00:00:00+05:30"},
                      {"as_of": "2026-01-15T00:00:00+05:30", "crew_hours": "9", "pump_hours": "6", "target": "2"},
                      {"as_of": "2026-01-15T00:00:00+05:30", "pump_down": "01:00-03:00"}):
            result = self.send("GET", path + "?" + urlencode(query), 200, "C1")
            expected = read_compare(query, "coordinator", "C1", None, lambda at: captures())
            self.assertEqual(result, json.loads(json.dumps(expected)))
        self.send("GET", path, 403, "F07")
        self.send("GET", path + "?target=9", 400, "C1")
        self.send("GET", path + "?pump_down=01:30-02:00", 400, "C1")
        self.send("POST", path, 405, "C1", {})

    def send(self, method, path, expected, actor=None, body=None, origin=ORIGIN):
        headers = ["Host: 127.0.0.1:8765", f"Origin: {origin}", "X-Pehle-Local: 1"]
        if actor:
            if actor not in self.tokens:
                self.tokens[actor] = self.send("POST", "/local/session", 200,
                    body={"actor": actor, "run_id": "R1"})["token"]
            headers.append("Authorization: Bearer " + self.tokens[actor])
        data = b""
        if body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            headers.extend(["Content-Type: application/json", f"Content-Length: {len(data)}"])
        request = "\r\n".join([f"{method} {path} HTTP/1.0", *headers, "", ""]).encode() + data
        sock = Mock()
        sock.makefile.return_value = io.BytesIO(request)
        output = io.BytesIO()
        sock.sendall.side_effect = output.write
        QuietHandler(sock, ("127.0.0.1", 50000), self.server)
        head, data = output.getvalue().split(b"\r\n\r\n", 1)
        self.assertEqual(int(head.split()[1]), expected, data)
        self.assertEqual(b"Access-Control-Allow-Origin: http://localhost:5173" in head, origin == ORIGIN)
        return json.loads(data) if data else None

    def example(self, name, actor, expected=None):
        ex = EXAMPLES[name]
        return self.send(ex["method"], ex["path"], expected or ex["status"], actor, ex.get("body"))

    def test_confirmation_and_dashboard(self):
        self.assertEqual(self.example("dashboard", "C1")["confirmed"], 6)
        alert = self.example("alert", "F07")
        self.assertEqual(alert, {**EXAMPLES["alert"]["response"], "farmer_name": "Sita",
                                 "crop": "potato", "stage": "green_foliage"})
        self.send("POST", "/runs/R1/clock?as_of=2026-01-14T15:46Z", 200, "C1")
        confirmed = self.example("confirm", "F07")
        self.assertEqual(confirmed, EXAMPLES["confirm"]["response"])
        dashboard = self.example("dashboard", "C1")
        for key, value in EXAMPLES["dashboard"]["response"].items():
            self.assertEqual(dashboard[key], value)
        refreshed = self.example("alert", "F07")
        self.assertEqual({k: refreshed[k] for k in confirmed}, confirmed)
        self.send("POST", "/runs/R1/clock?as_of=2026-01-14T16:00Z", 200, "C1")
        self.assertEqual(self.example("confirm", "F07"), confirmed)
        self.assertEqual(len(list(self.server.demo.rows(Run("R1"), "AUDIT"))), 1)

    def test_reminder_boundary_and_follow_up(self):
        def tick(at):
            self.send("POST", "/runs/R1/clock?as_of=2026-01-14T" + at + "Z", 200, "C1")

        def alerts():
            return {a["alert_id"]: a for a in self.server.demo.rows(Run("R1"), "ALERT")}

        self.example("confirm", "F07")
        tick("16:29:59")
        self.assertEqual(alerts()["A08"]["status"], "PENDING")
        tick("16:30")
        self.assertNotIn("reminded_at", alerts()["A07"])
        self.assertEqual(alerts()["A08"]["status"], "REMINDED")
        self.send("PUT", "/v1/runs/R1/alerts/A08/confirmation", 200, "F08", {"farmer_id": "F08"})
        tick("17:00")
        self.send("PUT", "/v1/runs/R1/alerts/A09/confirmation", 200, "F09", {"farmer_id": "F09"})
        tick("18:30")
        rows = alerts()
        for key in ("A07", "A08", "A09"):
            self.assertEqual(rows[key]["status"], "CONFIRMED")
            self.assertNotIn("notified_at", rows[key])
        self.assertEqual(rows["A10"]["reminded_at"], "2026-01-14T22:00:00+05:30")
        self.assertEqual(rows["A10"]["notified_at"], "2026-01-15T00:00:00+05:30")
        dashboard = self.example("dashboard", "C1")
        self.assertEqual([r["status"] for r in dashboard["follow_up"]], ["FLAGGED"])
        events = {e["alert_id"]: e for e in dashboard["alert_events"]}
        self.assertEqual([events["A10"][k] for k in ("status", "reminded_at", "notified_at", "confirmed_at")],
                         ["FLAGGED", "2026-01-14T22:00:00+05:30", "2026-01-15T00:00:00+05:30", None])
        self.assertEqual(events["A08"]["reminded_at"], "2026-01-14T22:00:00+05:30")
        self.assertIsNotNone(events["A08"]["confirmed_at"])
        self.assertIsNone(events["A08"]["notified_at"])
        tick("18:30")
        tick("16:30")
        self.assertEqual(rows, alerts())

    def test_sdk_trace_records_operations_without_item_data(self):
        self.send("GET", "/local/trace", 404)
        trace = SdkTrace()
        demo = self.server.demo
        trace.attach(demo.client, demo.table.meta.client, demo.s3)
        self.server.trace = trace
        mark = self.send("GET", "/local/trace?since=0", 200)["last"]
        self.example("confirm", "F07")
        self.example("confirm", "F07")
        result = self.send("GET", f"/local/trace?since={mark}", 200)
        self.assertEqual((result["emulator"], result["simulated"]), ("Moto", True))
        writes = [e for e in result["entries"] if e["operation"] == "TransactWriteItems"]
        # One confirmation commits; the repeat reads the saved receipt and writes nothing.
        self.assertEqual([(w["service"], w["status"], w["error"]) for w in writes],
                         [("DynamoDB", 200, None)])
        for entry in result["entries"]:
            self.assertEqual(set(entry), {"seq", "at", "service", "operation", "status", "error", "reasons"})
        self.assertNotIn("A07", json.dumps(result))
        self.assertNotIn("F07", json.dumps(result))
        for query in ("since=-1", "since=x", "since=1&since=2", "other=1"):
            self.send("GET", f"/local/trace?{query}", 400)

    def test_request_retry_and_run_isolation(self):
        created = self.example("replay", "C1")
        self.assertEqual(created, self.example("replay", "C1", 200))
        self.send("GET", f"/v1/runs/{created['run_id']}/dashboard", 403, "C1")
        decisions = self.example("decisions", "C1")
        self.assertEqual(decisions["risk_level"], "WATCH")
        self.assertEqual(decisions["decisions"][0]["timing_state"], "OPEN")
        self.assertEqual(decisions["single_rule"]["first_trigger"], "2026-01-14T21:00:00+05:30")
        self.assertNotIn("contact", json.dumps(decisions))

    def test_denial_and_input_validation(self):
        self.example("alert", None, 401)
        self.example("alert", "F08", 403)
        self.example("confirm", "F08", 403)
        self.example("dashboard", "F07", 403)
        self.example("invalid", "F07")
        self.send("PUT", "/v1/runs/R1/alerts/A07/confirmation", 400, "F07", {"farmer_id": "F07", "extra": 1})
        self.send("POST", "/v1/runs", 400, "C1", b"{bad")
        self.send("GET", "/v1/runs/R1/alerts/A99", 404, "F07")
        self.send("POST", "/runs/R1/reset", 403, "F07")
        self.assertEqual(self.example("dashboard", "C1")["confirmed"], 6)

    def test_dispatch_routes_are_gone(self):
        self.send("GET", "/v1/runs/R1/dispatch", 404, "C1")
        self.send("PUT", "/v1/runs/R1/bundles/B1/claim", 404, "C1", {"volunteer_id": "V1"})
        self.send("POST", "/local/session", 404, body={"actor": "V1", "run_id": "R1"})

    def test_cors_and_closed_run(self):
        self.send("OPTIONS", "/v1/runs", 204)
        self.send("OPTIONS", "/v1/runs", 403, origin="https://example.org")
        self.send("GET", "/", 403, origin="https://example.org")
        self.example("alert", "F07")
        self.send("POST", "/runs/R1/reset", 200, "C1")
        self.example("confirm", "F07", 409)

    def test_forecast_dashboard_lists_unalerted_wheat_farmers(self):
        created = self.send("POST", "/v1/runs", 201, "C1",
                            {"scenario": "community.forecast", "request_id": "wheat-why"})
        run_id = created["run_id"]
        self.tokens["C1"] = self.send("POST", "/local/session", 200,
                                      body={"actor": "C1", "run_id": run_id})["token"]
        dash_2115 = self.send("GET", f"/v1/runs/{run_id}/dashboard", 200, "C1")
        self.assertEqual([r["farmer_id"] for r in dash_2115["not_alerted"]], ["F03", "F09"])
        for row in dash_2115["not_alerted"]:
            self.assertEqual((row["crop"], row["boundary_c"], row["models_met"], row["model_count"]),
                             ("wheat", -1.1, 0, 3))
            self.assertIn("in this replay", row["reason"])
        self.send("POST", f"/runs/{run_id}/clock?as_of=2026-01-14T18:30:00Z", 200, "C1")
        dash_0000 = self.send("GET", f"/v1/runs/{run_id}/dashboard", 200, "C1")
        self.assertEqual([r["model_count"] for r in dash_0000["not_alerted"]], [4, 4])
