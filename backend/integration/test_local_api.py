"""Exercise the HTTP parser and Moto-backed routes without opening a network port."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Lock
import io
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from local_demo import LocalAPI, LocalHandler, Run, offline_stack
from local_api import Problem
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

    def test_competing_claims_both_read_available_before_commit(self):
        api = self.server.api
        run = Run("R1")
        now = self.server.demo.metadata(run)["as_of"]
        gate = Barrier(2, timeout=5)
        # Moto is in-process. Serialize only its transaction execution after
        # both callers read the missing claim, forcing a stale conditional write.
        commit_lock = Lock()
        client = self.server.demo.client
        original = client.transact_write_items

        def synchronized(**kwargs):
            gate.wait()
            with commit_lock:
                return original(**kwargs)

        def attempt(actor):
            try:
                return api.claim_bundle(run, actor, "B1", now)
            except Problem as exc:
                self.assertEqual(exc.status, 409)
                return exc.body["error"]

        with patch.object(client, "transact_write_items", synchronized):
            with ThreadPoolExecutor(max_workers=2) as pool:
                responses = list(pool.map(attempt, ["V1", "V2"]))
        winner, = [r for r in responses if r.get("status") == "claimed"]
        conflict, = [r for r in responses if r.get("code") == "ALREADY_CLAIMED"]
        self.assertEqual(conflict["alternative_bundle_id"], "B2")
        self.assertEqual(api.claim_bundle(run, winner["volunteer_id"], "B1", now), winner)
        self.assertEqual(self.example("dispatch", "C1")["stock"][0]["quantity"], 5)
        for kind in ("CLAIM", "AUDIT"):
            self.assertEqual(len(list(self.server.demo.rows(run, kind))), 1)

    def test_donation_reassignment_and_delivery(self):
        def update(actor, expected, **fields):
            return self.send("PUT", "/v1/runs/R1/dispatch", expected, actor, fields)

        donate = dict(action="donate", bundle_id="D1", point_id="P1",
                      destination_zone_id="agra-khandauli-01", quantity=3)
        update("V1", 403, **donate)
        self.assertEqual(update("C1", 200, **donate)["stock"][0]["quantity"], 13)
        update("C1", 409, **donate)
        self.send("PUT", "/v1/runs/R1/bundles/D1/claim", 200, "V1", {"volunteer_id": "V1"})
        move = dict(action="reassign", bundle_id="D1", revision=1, volunteer_id="V2",
                    destination_zone_id="agra-khandauli-02")
        update("C1", 200, **move)
        update("C1", 409, **move)
        update("V1", 403, action="pickup", bundle_id="D1", revision=2)
        update("V2", 409, action="deliver", bundle_id="D1", revision=2)
        pickup = update("V2", 200, action="pickup", bundle_id="D1", revision=2)
        self.assertEqual(pickup["shelters"][1]["blankets_available"], 4)
        update("C1", 409, **move)
        result = update("V2", 200, action="deliver", bundle_id="D1", revision=3)
        update("V2", 409, action="deliver", bundle_id="D1", revision=3)
        self.assertEqual(result["shelters"][1]["blankets_available"], 7)
        self.assertEqual(result["stock"][0]["quantity"], 10)
        self.assertEqual(result["bundles"][-1]["status"], "delivered")
        self.assertCountEqual([e["event"] for e in result["events"]],
                              ["donated", "claimed", "reassigned", "picked_up", "delivered"])
        for actor in ("V1", "V2", "C1"):
            self.assertEqual(self.example("dispatch", actor), result)
        # Shelter receipt, recorded by the coordinator in one DynamoDB transaction.
        update("V2", 403, action="verify", bundle_id="D1", revision=4)
        verified = update("C1", 200, action="verify", bundle_id="D1", revision=4)
        update("C1", 409, action="verify", bundle_id="D1", revision=4)
        self.assertEqual(verified["bundles"][-1]["status"], "verified")
        self.assertEqual(verified["shelters"][1]["blankets_available"], 7)
        self.assertEqual(verified["stock"][0]["quantity"], 10)
        last, = [e for e in verified["events"] if e["event"] == "verified"]
        self.assertEqual((last["event"], last["actor"], last["shelter_id"]), ("verified", "C1", "S2"))

    def test_optional_approval_gate(self):
        def dispatch(actor, expected, action):
            return self.send("PUT", "/v1/runs/R1/dispatch", expected, actor, {"action": action})

        def claim(actor, bundle, expected):
            return self.send("PUT", f"/v1/runs/R1/bundles/{bundle}/claim", expected, actor, {"volunteer_id": actor})

        self.assertIsNone(self.example("dispatch", "C1")["approval"])
        first = claim("V1", "B1", 200)
        dispatch("V1", 403, "hold")
        self.assertEqual(dispatch("C1", 200, "hold")["approval"], "awaiting_approval")
        dispatch("C1", 409, "hold")
        self.assertEqual(claim("V2", "B2", 409)["error"]["code"], "AWAITING_APPROVAL")
        self.assertEqual(claim("V1", "B1", 200), first)
        approved = dispatch("C1", 200, "approve")
        self.assertEqual(approved["approval"], "approved")
        gate = sorted(e["event"] for e in approved["events"] if e["entity_id"] == "plan")
        self.assertEqual(gate, ["approval_required", "plan_approved"])
        dispatch("C1", 409, "approve")
        claim("V2", "B2", 200)

    def test_forecast_claim_clock(self):
        run = Run("window")
        self.server.demo.seed(run, "community.forecast")
        api = self.server.api
        auth = "Bearer " + api.session(run, "V1")["token"]
        def reserve(bid):
            return api.request("PUT", f"/v1/runs/window/bundles/{bid}/claim", auth, {"volunteer_id": "V1"})
        with self.assertRaises(Problem) as early:
            reserve("B1")
        self.assertEqual(early.exception.body["error"]["code"], "WINDOW_CLOSED")
        from replay import advance
        advance(self.server.demo, run, "2026-01-15T03:00:00+05:30")
        receipt = reserve("B1")
        self.assertEqual(receipt[0], 200)
        advance(self.server.demo, run, "2026-01-15T05:00:00+05:30")
        self.assertEqual(reserve("B1"), receipt)
        with self.assertRaises(Problem) as late:
            reserve("B3")
        self.assertEqual(late.exception.status, 409)
        self.assertEqual(len(list(self.server.demo.rows(run, "CLAIM"))), 1)

    def test_claim_retry_and_reroute(self):
        before = self.example("dispatch", "V1")
        self.assertEqual(before["zones"][0]["vulnerability_score"], 0.85)
        self.assertEqual(before["bundles"], [{**b, "item_type": "blanket"} for b in EXAMPLES["dispatch"]["response"]["bundles"]])
        winner = self.example("claim", "V1")
        self.assertEqual(self.example("claim", "V1"), winner)
        self.assertEqual(self.example("conflict", "V2"), EXAMPLES["conflict"]["response"])
        after = self.example("dispatch", "C1")
        self.assertEqual(after["stock"][0]["quantity"], before["stock"][0]["quantity"] - 5)
        self.assertEqual(after["bundles"][1]["status"], "available")
        self.assertEqual(len(list(self.server.demo.rows(Run("R1"), "CLAIM"))), 1)

    def test_sdk_trace_records_operations_without_item_data(self):
        self.send("GET", "/local/trace", 404)
        trace = SdkTrace()
        demo = self.server.demo
        trace.attach(demo.client, demo.table.meta.client, demo.s3)
        self.server.trace = trace
        mark = self.send("GET", "/local/trace?since=0", 200)["last"]
        self.example("claim", "V1")
        self.example("conflict", "V2")
        result = self.send("GET", f"/local/trace?since={mark}", 200)
        self.assertEqual((result["emulator"], result["simulated"]), ("Moto", True))
        writes = [e for e in result["entries"] if e["operation"] == "TransactWriteItems"]
        # One reservation commits; the second request reads B1 as taken and writes nothing.
        self.assertEqual([(w["service"], w["status"], w["error"]) for w in writes],
                         [("DynamoDB", 200, None)])
        for entry in result["entries"]:
            self.assertEqual(set(entry), {"seq", "at", "service", "operation", "status", "error", "reasons"})
        self.assertNotIn("B1", json.dumps(result))
        self.assertNotIn("V1", json.dumps(result))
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
        self.example("claim", "V2", 403)
        self.example("claim", "C1", 403)
        self.example("dashboard", "V1", 403)
        self.example("invalid", "F07")
        self.send("PUT", "/v1/runs/R1/bundles/B1/claim", 400, "V1", {"volunteer_id":"V1", "quantity":1})
        self.send("POST", "/v1/runs", 400, "C1", b"{bad")
        self.send("GET", "/v1/runs/R1/alerts/A99", 404, "F07")
        self.send("POST", "/runs/R1/reset", 403, "F07")
        self.assertEqual(self.example("dashboard", "C1")["confirmed"], 6)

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
