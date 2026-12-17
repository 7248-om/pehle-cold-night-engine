"""Tests for API routes, validation, role enforcement, CORS, and contact sanitization (Task 17)."""

import json
import sys
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(BACKEND), str(BACKEND / "src")]

from lambdas import api  # noqa: E402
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
