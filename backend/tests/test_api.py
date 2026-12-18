"""Tests for API routes, validation, role enforcement, CORS, and contact sanitization (Task 17)."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(BACKEND), str(BACKEND / "src")]

from lambdas import api, evaluate_night  # noqa: E402
from pehle_engine.api_service import PehleApiApp  # noqa: E402
from pehle_engine.run_store import RunStore  # noqa: E402
from pehle_engine.storage import Run  # noqa: E402


def _req(app: PehleApiApp, method: str, path: str, *, role=None, actor_id=None, body=None, query=None, headers=None):
    hdrs = dict(headers or {})
    if role is not None:
        hdrs["x-pehle-role"] = role
    if actor_id is not None:
        hdrs["x-pehle-actor-id"] = actor_id
    event = {
        "httpMethod": method,
        "rawPath": path,
        "headers": hdrs,
        "queryStringParameters": query or {},
        "body": json.dumps(body) if body is not None else "",
    }
    res = api.handler(event, app=app)
    parsed = json.loads(res["body"]) if res["body"] else {}
    return res["statusCode"], res["headers"], parsed


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.app = PehleApiApp(store=RunStore())

    def test_field_access(self):
        _, _, meta = _req(self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
                          body={"scenario": "community.demo", "request_id": "field"})
        path = "/v1/runs/" + meta["run_id"] + "/field-plan"
        for role, actor, query, expected in [
            ("farmer", "F07", {}, 200), ("farmer", "F08", {}, 403),
            ("volunteer", "V1", {}, 403), ("farmer", "F07", {"pump_hours": "1"}, 403),
            ("coordinator", "C1", {"crew_hours": "25"}, 400),
            ("coordinator", "C1", {"as_of": "bad"}, 400)]:
            self.assertEqual(_req(self.app, "GET", path, role=role, actor_id=actor, query=query)[0], expected)

    def test_end_to_end_replay_confirm_dashboard_and_conflict(self):
        # 1. Start run (idempotent on same request_id)
        status, _, run1 = _req(
            self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
            body={"scenario": "community.demo", "request_id": "start-1"},
        )
        self.assertEqual(status, 201)
        status_retry, _, run_retry = _req(
            self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
            body={"scenario": "community.demo", "request_id": "start-1"},
        )
        self.assertEqual(status_retry, 200)
        self.assertEqual(run_retry["run_id"], run1["run_id"])
        run_id = run1["run_id"]

        # 2. Decisions at 21:15 and 503 before first forecast
        status_d, _, dec = _req(
            self.app, "GET", f"/v1/runs/{run_id}/decisions", role="coordinator", actor_id="C1",
            query={"farmer_id": "F07"},
        )
        self.assertEqual(status_d, 200)
        self.assertEqual(dec["risk_level"], "WATCH")
        self.assertIn("hourly", dec)
        status_503, _, err_503 = _req(
            self.app, "GET", f"/v1/runs/{run_id}/decisions", role="coordinator", actor_id="C1",
            query={"as_of": "2026-01-14T20:59:00+05:30"},
        )
        self.assertEqual(status_503, 503)
        self.assertEqual(err_503["error"]["code"], "FORECAST_UNAVAILABLE")
        self.assertTrue(err_503["error"]["retryable"])

        # 3. Alert & idempotent confirmation
        status_a, _, alert = _req(self.app, "GET", f"/v1/runs/{run_id}/alerts/A07", role="farmer", actor_id="F07")
        self.assertEqual(status_a, 200)
        self.assertEqual(alert["status"], "PENDING")
        status_c1, _, conf1 = _req(
            self.app, "PUT", f"/v1/runs/{run_id}/alerts/A07/confirmation", role="farmer", actor_id="F07",
            body={"farmer_id": "F07"},
        )
        self.assertEqual(status_c1, 200)
        self.assertEqual(conf1["status"], "CONFIRMED")
        status_c2, _, conf2 = _req(
            self.app, "PUT", f"/v1/runs/{run_id}/alerts/A07/confirmation", role="farmer", actor_id="F07",
            body={"farmer_id": "F07"},
        )
        self.assertEqual(status_c2, 200)
        self.assertEqual(conf1["confirmed_at"], conf2["confirmed_at"])

        _, _, refreshed = _req(
            self.app, "GET", f"/v1/runs/{run_id}/alerts/A07", role="farmer", actor_id="F07",
        )
        self.assertEqual(refreshed["confirmed_at"], conf1["confirmed_at"])

        # 4. Dashboard reflects 7/10 confirmed
        status_dash, _, dash = _req(self.app, "GET", f"/v1/runs/{run_id}/dashboard", role="coordinator", actor_id="C1")
        self.assertEqual(status_dash, 200)
        self.assertEqual((dash["confirmed"], dash["total"]), (7, 10))

        # 5. Dispatch + claim + repeat + conflict
        status_disp, _, disp = _req(self.app, "GET", f"/v1/runs/{run_id}/dispatch", role="volunteer", actor_id="V1")
        self.assertEqual(status_disp, 200)
        self.assertEqual(len(disp["bundles"]), 3)

        status_cl1, _, cl1 = _req(
            self.app, "PUT", f"/v1/runs/{run_id}/bundles/B1/claim", role="volunteer", actor_id="V1",
            body={"volunteer_id": "V1"},
        )
        self.assertEqual(status_cl1, 200)
        self.assertEqual(cl1["status"], "claimed")

        # Repeat by winner returns same claim
        status_cl1_rep, _, cl1_rep = _req(
            self.app, "PUT", f"/v1/runs/{run_id}/bundles/B1/claim", role="volunteer", actor_id="V1",
            body={"volunteer_id": "V1"},
        )
        self.assertEqual(status_cl1_rep, 200)
        self.assertEqual(cl1_rep["claimed_at"], cl1["claimed_at"])

        # Second volunteer gets 409 conflict + reroute
        status_cl2, _, cl2 = _req(
            self.app, "PUT", f"/v1/runs/{run_id}/bundles/B1/claim", role="volunteer", actor_id="V2",
            body={"volunteer_id": "V2"},
        )
        self.assertEqual(status_cl2, 409)
        self.assertEqual(cl2["error"]["code"], "ALREADY_CLAIMED")
        self.assertEqual(cl2["error"]["alternative_bundle_id"], "B2")

    def test_two_volunteers_race_and_retry(self):
        store = self.app.store
        meta, _ = store.create_or_get_run("C1", "community.demo", "race")
        rid = meta["run_id"]
        gate = Barrier(2, timeout=5)

        def attempt(actor):
            gate.wait()
            return _req(self.app, "PUT", f"/v1/runs/{rid}/bundles/B1/claim",
                        role="volunteer", actor_id=actor, body={"volunteer_id": actor})

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = sorted(pool.map(attempt, ["V1", "V2"]), key=lambda result: result[0])
        self.assertEqual([r[0] for r in results], [200, 409])
        self.assertEqual(results[1][2]["error"]["alternative_bundle_id"], "B2")
        winner = results[0][2]["volunteer_id"]
        loser = "V2" if winner == "V1" else "V1"
        receipt, created = store.claim_bundle(rid, "B1", winner, meta["as_of"])
        self.assertFalse(created)
        self.assertEqual(receipt, results[0][2])
        self.assertEqual(store.get_dispatch(rid)["stock"][0]["quantity"], 5)
        self.assertEqual(len(store._collection(Run(rid), "CLAIM")), 1)
        self.assertEqual(len(store._collection(Run(rid), "AUDIT")), 1)
        store.claim_bundle(rid, "B2", loser, meta["as_of"])
        self.assertEqual(store.get_dispatch(rid)["stock"][1]["quantity"], 0)

    def test_dispatch_lifecycle(self):
        store = self.app.store
        meta, _ = store.create_or_get_run("C1", "community.demo", "dispatch")
        rid = meta["run_id"]
        store.claim_bundle(rid, "B1", "V1", meta["as_of"])

        def change(actor, status, action, revision, **fields):
            result, _, payload = _req(self.app, "PUT", f"/v1/runs/{rid}/dispatch",
                actor_id=actor, role="coordinator" if actor == "C1" else "volunteer",
                body=dict(action=action, revision=revision, bundle_id="B1", **fields))
            self.assertEqual(result, status, payload)
            return payload

        change("C1", 200, "reassign", 0, volunteer_id="V2", destination_zone_id="agra-khandauli-02")
        change("V1", 403, "pickup", 1)
        change("V2", 200, "pickup", 1)
        change("V2", 409, "pickup", 1)
        result = change("V2", 200, "deliver", 2)
        change("V2", 409, "deliver", 2)
        self.assertEqual(result["stock"][0]["quantity"], 5)
        self.assertEqual(result["shelters"][1]["blankets_available"], 9)
        self.assertEqual(len(result["events"]), 4)
        # The coordinator records the shelter's receipt; stock and shelter counts do not change again.
        change("V2", 403, "verify", 3)
        verified = change("C1", 200, "verify", 3)
        change("C1", 409, "verify", 3)
        self.assertEqual(verified["bundles"][0]["status"], "verified")
        self.assertEqual(verified["shelters"][1]["blankets_available"], 9)
        self.assertEqual(verified["stock"][0]["quantity"], 5)
        last = verified["events"][-1]
        self.assertEqual((last["event"], last["actor"], last["shelter_id"]), ("verified", "C1", "S2"))

    def test_optional_approval_gate(self):
        store = self.app.store
        meta, _ = store.create_or_get_run("C1", "community.demo", "gate")
        rid = meta["run_id"]

        def dispatch(actor, status, action):
            result, _, payload = _req(self.app, "PUT", f"/v1/runs/{rid}/dispatch",
                actor_id=actor, role="coordinator" if actor == "C1" else "volunteer", body={"action": action})
            self.assertEqual(result, status, payload)
            return payload

        def claim(actor, bundle, status):
            result, _, payload = _req(self.app, "PUT", f"/v1/runs/{rid}/bundles/{bundle}/claim",
                role="volunteer", actor_id=actor, body={"volunteer_id": actor})
            self.assertEqual(result, status, payload)
            return payload

        self.assertIsNone(store.get_dispatch(rid)["approval"])  # off by default
        first = claim("V1", "B1", 200)
        dispatch("V1", 403, "hold")
        self.assertEqual(dispatch("C1", 200, "hold")["approval"], "awaiting_approval")
        dispatch("C1", 409, "hold")
        self.assertEqual(claim("V2", "B2", 409)["error"]["code"], "AWAITING_APPROVAL")
        self.assertEqual(claim("V1", "B1", 200), first)  # a repeat of an earlier claim still returns it
        approved = dispatch("C1", 200, "approve")
        self.assertEqual(approved["approval"], "approved")
        gate = [e for e in approved["events"] if e["entity_id"] == "plan"]
        self.assertEqual(sorted(e["event"] for e in gate), ["approval_required", "plan_approved"])
        self.assertTrue(all(e["actor"] == "C1" for e in gate))
        dispatch("C1", 409, "approve")
        claim("V2", "B2", 200)

    def test_forecast_mode_is_separate_from_practice(self):
        _, _, meta = _req(self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
                          body={"scenario": "community.forecast", "request_id": "auto"})
        path = "/v1/runs/" + meta["run_id"]
        for _ in range(2):
            status, _, result = _req(self.app, "GET", path + "/decisions", role="coordinator",
                                     actor_id="C1", query={"farmer_id": "F09"})
            self.assertEqual(status, 200)
            self.assertFalse(result["decisions"][0]["should_alert"])
            self.assertEqual(result["single_rule"]["first_trigger"], "2026-01-14T21:00:00+05:30")
        self.assertEqual(_req(self.app, "GET", path + "/alerts/A09", role="farmer", actor_id="F09")[0], 404)
        _, _, alert = _req(self.app, "GET", path + "/alerts/A08", role="farmer", actor_id="F08")
        self.assertIn("रात एक बजे", alert["text"])
        _, _, dash = _req(self.app, "GET", path + "/dashboard", role="coordinator", actor_id="C1")
        self.assertEqual((dash["confirmed"], dash["total"], dash["community_size"]), (0, 8, 10))
        self.assertEqual(len(dash["alert_events"]), 8)
        self.assertEqual([r["farmer_id"] for r in dash["not_alerted"]], ["F03", "F09"])
        for row in dash["not_alerted"]:
            self.assertEqual((row["crop"], row["boundary_c"], row["models_met"], row["model_count"]),
                             ("wheat", -1.1, 0, 3))
            self.assertIn("in this replay", row["reason"])

    def test_dashboard_lists_alert_event_times(self):
        _, _, meta = _req(self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
                          body={"scenario": "community.forecast", "request_id": "events"})
        path = "/v1/runs/" + meta["run_id"]
        _req(self.app, "PUT", path + "/alerts/A07/confirmation", role="farmer", actor_id="F07",
             body={"farmer_id": "F07"})
        midnight = "2026-01-15T00:00:00+05:30"
        self.assertEqual(_req(self.app, "GET", path + "/decisions", role="coordinator", actor_id="C1",
                              query={"as_of": midnight})[0], 200)
        _, _, dash = _req(self.app, "GET", path + "/dashboard", role="coordinator", actor_id="C1",
                          query={"as_of": midnight})
        events = {e["alert_id"]: e for e in dash["alert_events"]}
        self.assertNotIn("A09", events)
        self.assertEqual(events["A07"]["status"], "CONFIRMED")
        self.assertIsNotNone(events["A07"]["confirmed_at"])
        self.assertIsNone(events["A07"]["reminded_at"])
        flagged = events["A01"]
        self.assertEqual([flagged[k] for k in ("status", "send_time", "reminded_at", "notified_at", "confirmed_at")],
                         ["FLAGGED", "2026-01-14T21:00:00+05:30", "2026-01-14T22:00:00+05:30", midnight, None])

    def test_forecast_clearance_stops_follow_up_without_reissuing(self):
        """Lite store mirror of the Moto clock test: clear unanswered, keep confirmed."""
        store = self.app.store
        _, _, meta = _req(self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
                          body={"scenario": "community.forecast", "request_id": "clear"})
        run_id, path = meta["run_id"], "/v1/runs/" + meta["run_id"]
        self.assertEqual(_req(self.app, "PUT", path + "/alerts/A07/confirmation", role="farmer",
                              actor_id="F07", body={"farmer_id": "F07"})[0], 200)

        real = evaluate_night.handler

        def warmer(event, *args, **kwargs):
            result = real(event, *args, **kwargs)
            if event["as_of"] >= "2026-01-15":
                for decision in result["decisions"]:
                    if decision["audience"] == "farmer" and decision["first_crossing"]:
                        decision.update(should_alert=False, timing_state="CLEARED")
            return result

        with patch.object(evaluate_night, "handler", warmer):
            store.advance_clock(run_id, "2026-01-15T00:00:00+05:30")
            store.advance_clock(run_id, "2026-01-15T03:00:00+05:30")
        alerts = {a["farmer_id"]: a for a in store._collection(Run(run_id), "ALERT")}
        self.assertEqual(len(alerts), 8)
        self.assertEqual(alerts["F07"]["status"], "CONFIRMED")
        self.assertEqual(alerts["F08"]["status"], "CLEARED")
        self.assertNotIn("notified_at", alerts["F08"])
        _, _, dash = _req(self.app, "GET", path + "/dashboard", role="coordinator", actor_id="C1")
        self.assertEqual((dash["confirmed"], dash["total"], dash["follow_up"]), (1, 1, []))
        self.assertEqual(dash["sent_total"], 8)
        _, _, cleared = _req(self.app, "GET", path + "/alerts/A08", role="farmer", actor_id="F08")
        self.assertEqual(cleared["status"], "CLEARED")

    def test_only_new_forecast_claims_require_an_open_window(self):
        store = self.app.store
        meta, _ = store.create_or_get_run("C1", "community.forecast", "claim-clock")
        rid = meta["run_id"]
        def reserve(bundle):
            return _req(self.app, "PUT", f"/v1/runs/{rid}/bundles/{bundle}/claim",
                        role="volunteer", actor_id="V1", body={"volunteer_id": "V1"})
        self.assertEqual(reserve("B1")[0], 409)
        store.advance_clock(rid, "2026-01-15T03:00:00+05:30")
        receipt = reserve("B1")
        self.assertEqual(receipt[0], 200)
        store.advance_clock(rid, "2026-01-15T05:00:00+05:30")
        self.assertEqual(reserve("B1")[2], receipt[2])
        self.assertEqual(reserve("B3")[0], 409)
        self.assertEqual(store.get_dispatch(rid)["stock"][0]["quantity"], 5)

    def test_validation_and_role_denials(self):
        _, _, run = _req(
            self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
            body={"scenario": "community.demo", "request_id": "r1"},
        )
        run_id = run["run_id"]

        # Unauthenticated
        s401, _, e401 = _req(self.app, "GET", f"/v1/runs/{run_id}/dashboard")
        self.assertEqual(s401, 401)
        self.assertEqual(e401["error"]["code"], "UNAUTHENTICATED")

        # Role denials (403)
        self.assertEqual(_req(self.app, "POST", "/v1/runs", role="farmer", actor_id="F07", body={"request_id": "x"})[0], 403)
        self.assertEqual(_req(self.app, "GET", f"/v1/runs/{run_id}/dashboard", role="farmer", actor_id="F07")[0], 403)
        self.assertEqual(_req(self.app, "GET", f"/v1/runs/{run_id}/alerts/A07", role="farmer", actor_id="F08")[0], 403)
        self.assertEqual(_req(self.app, "PUT", f"/v1/runs/{run_id}/alerts/A07/confirmation", role="coordinator", actor_id="C1", body={"farmer_id": "F07"})[0], 403)
        self.assertEqual(_req(self.app, "PUT", f"/v1/runs/{run_id}/bundles/B1/claim", role="farmer", actor_id="F07", body={"volunteer_id": "V1"})[0], 403)
        self.assertEqual(_req(self.app, "PUT", f"/v1/runs/{run_id}/bundles/B1/claim", role="volunteer", actor_id="V2", body={"volunteer_id": "V1"})[0], 403)

        # Input validation (400) & missing resources (404)
        s400, _, e400 = _req(self.app, "PUT", f"/v1/runs/{run_id}/alerts/A07/confirmation", role="farmer", actor_id="F07", body={})
        self.assertEqual(s400, 400)
        self.assertEqual(e400["error"]["code"], "INVALID_INPUT")
        self.assertEqual(_req(self.app, "GET", "/v1/runs/UNKNOWN/dashboard", role="coordinator", actor_id="C1")[0], 404)

    def test_cors_origins_and_contact_redaction_in_views_and_logs(self):
        _, _, run = _req(
            self.app, "POST", "/v1/runs", role="coordinator", actor_id="C1",
            body={"scenario": "community.demo", "request_id": "cors-1"},
        )
        run_id = run["run_id"]

        # Inject a synthetic contact attribute on stored farmer to assert response + log redaction.
        f_key = Run(run_id).key("FARMER", farmer_id="F07")
        self.app.store.items[(f_key["pk"], f_key["sk"])]["phone"] = "+91-9999900000"

        with self.assertLogs("pehle.api", level="INFO") as captured:
            status_ok, hdrs_ok, alert_body = _req(
                self.app, "GET", f"/v1/runs/{run_id}/alerts/A07", role="farmer", actor_id="F07",
                headers={"Origin": "http://localhost:5173"},
            )
            _req(
                self.app, "PUT", f"/v1/runs/{run_id}/alerts/A07/confirmation", role="farmer", actor_id="F07",
                body={"farmer_id": "F07", "phone": "+91-9999900000"},
                headers={"Origin": "http://localhost:5173"},
            )
        self.assertEqual(status_ok, 200)
        self.assertEqual(hdrs_ok.get("access-control-allow-origin"), "http://localhost:5173")
        self.assertNotIn("phone", json.dumps(alert_body))
        self.assertNotIn("9999900000", "\n".join(captured.output))

        # Disallowed origin receives no ACAO header and preflight 403
        status_bad, hdrs_bad, _ = _req(
            self.app, "GET", f"/v1/runs/{run_id}/dashboard", role="coordinator", actor_id="C1",
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(status_bad, 200)
        self.assertNotIn("access-control-allow-origin", hdrs_bad)
        status_opt, _, _ = _req(self.app, "OPTIONS", "/v1/runs", headers={"Origin": "https://evil.example"})
        self.assertEqual(status_opt, 403)
