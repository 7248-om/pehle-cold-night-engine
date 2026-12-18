"""The hosted Lambda adapter, driven like the website drives it, against Moto."""

import base64
import json
import os
import subprocess
import tempfile
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from local_demo import BUCKET, Run, offline_stack
from hosted_app import LOBBY, build_server, handle_event
from aws_trace import SdkTrace


def event(method, path, token=None, body=None, b64=False, local=False):
    path, _, query = path.partition("?")
    headers = {"host": "abc.execute-api.ap-south-1.amazonaws.com"}
    if token:
        headers["authorization"] = "Bearer " + token
    if local:
        headers["x-pehle-local"] = "1"
    raw = None
    if body is not None:
        headers["content-type"] = "application/json"
        raw = json.dumps(body)
        if b64:
            raw = base64.b64encode(raw.encode()).decode()
    return {"rawPath": path, "rawQueryString": query, "headers": headers, "body": raw,
            "isBase64Encoded": b64, "requestContext": {"http": {"method": method, "path": path}}}


class HostedTests(unittest.TestCase):
    def setUp(self):
        self.demo = self.enterContext(offline_stack())
        self.server = build_server(self.demo.table, self.demo.s3, self.demo.client, BUCKET, None)

    def call(self, expected, *args, server=None, **kwargs):
        response = handle_event(server or self.server, event(*args, **kwargs))
        self.assertEqual(response["statusCode"], expected, response["body"])
        self.assertNotIn("Access-Control-Allow-Origin", response["headers"])
        return json.loads(response["body"])

    def session(self, run_id, actor, **kwargs):
        return self.call(200, "POST", "/local/session", body={"run_id": run_id, "actor": actor}, **kwargs)["token"]

    def start(self, request_id="visitor-1"):
        lobby = self.call(200, "GET", "/local/status")
        self.assertEqual(lobby["run_id"], "R1")
        token = self.session("R1", "C1")
        meta = self.call(201, "POST", "/v1/runs", token, {"scenario": "community.forecast", "request_id": request_id})
        self.assertNotEqual(meta["run_id"], "R1")
        return token, meta["run_id"]

    def test_resume_after_replay_cleanup(self):
        from pehle_engine.storage import request_key
        token, run_id = self.start()
        mapping = self.server.api.get(request_key("C1", "visitor-1"))
        self.assertEqual(mapping["expires_at"], self.demo.metadata(Run(run_id))["expires_at"])
        self.demo.table.delete_item(Key=Run(run_id).meta)
        result = self.call(410, "POST", "/v1/runs", token,
                           {"scenario": "community.forecast", "request_id": "visitor-1"})
        self.assertEqual(result["error"]["code"], "REPLAY_EXPIRED")

    def test_visitor_gets_own_run_and_the_lobby_stays_untouched(self):
        lobby_token, run_id = self.start()
        self.call(403, "GET", "/v1/runs/R1/dashboard", lobby_token)
        self.call(403, "POST", "/runs/R1/reset", lobby_token, local=True)
        self.call(403, "POST", "/runs/R1/clock?as_of=2026-01-15T00:00:00%2B05:30", lobby_token, local=True)
        coordinator = self.session(run_id, "C1")
        dashboard = self.call(200, "GET", f"/v1/runs/{run_id}/dashboard", coordinator)
        self.assertEqual((dashboard["confirmed"], dashboard["total"]), (0, 8))
        self.assertEqual(self.demo.metadata(LOBBY)["state"], "READY")

    def test_sessions_survive_a_second_container_and_confirm_once(self):
        _, run_id = self.start()
        farmer = self.session(run_id, "F07", b64=True)
        other = build_server(self.demo.table, self.demo.s3, self.demo.client, BUCKET, None)
        alert = self.call(200, "GET", f"/v1/runs/{run_id}/alerts/A07", farmer, server=other)
        path = f"/v1/runs/{run_id}/alerts/A07/confirmation"
        first = self.call(200, "PUT", path, farmer, {"farmer_id": "F07"}, server=other)
        again = self.call(200, "PUT", path, farmer, {"farmer_id": "F07"})
        self.assertEqual(first, again)
        self.assertEqual(alert["alert_id"], "A07")
        self.call(401, "GET", f"/v1/runs/{run_id}/alerts/A07", "not-a-session")

    def test_clock_reset_and_expiry(self):
        _, run_id = self.start()
        coordinator = self.session(run_id, "C1")
        self.call(200, "POST", f"/runs/{run_id}/clock?as_of=2026-01-15T00:00:00%2B05:30", coordinator, local=True)
        fresh = self.call(200, "POST", f"/runs/{run_id}/reset", coordinator, local=True)
        self.assertNotEqual(fresh["run_id"], run_id)
        now = time.time()
        rows = list(self.demo.rows(Run(fresh["run_id"]), "FARMER"))
        self.assertTrue(rows and all(now < r["expires_at"] <= now + 48 * 3600 + 5 for r in rows))
        self.assertNotIn("expires_at", self.demo.metadata(LOBBY))
        self.assertFalse(any("expires_at" in r for r in self.demo.rows(LOBBY, "FARMER")))

    def test_trace_lists_operations_only(self):
        trace = SdkTrace()
        trace.attach(self.demo.client, self.demo.table.meta.client, self.demo.s3)
        self.server.trace = trace
        self.start("visitor-trace")
        entries = self.call(200, "GET", "/local/trace?since=0")["entries"]
        self.assertTrue(any(e["operation"] == "PutItem" for e in entries))
        self.assertNotIn("F07", json.dumps(entries))

    def test_lobby_seeding_is_idempotent(self):
        build_server(self.demo.table, self.demo.s3, self.demo.client, BUCKET, None)
        self.assertEqual(len(list(self.demo.rows(LOBBY, "FARMER"))), 10)


    def test_lambda_package_imports_without_moto(self):
        with tempfile.TemporaryDirectory() as dest:
            subprocess.run(["make", "build-HostedFunction", f"ARTIFACTS_DIR={dest}"],
                           cwd=ROOT, capture_output=True, check=True)
            subprocess.run([sys.executable, "-c", "import sys; sys.modules['moto'] = None\n"
                            "from lambdas import hosted; assert hosted.handler"],
                           cwd=dest, env={**os.environ, "PYTHONPATH": ""}, check=True)


if __name__ == "__main__":
    unittest.main()


class HostedExpiryTests(unittest.TestCase):
    def test_expiry_precedes_storage_access(self):
        from unittest.mock import patch
        from lambdas import hosted
        with patch.dict(os.environ, {"DEMO_EXPIRES_AT": "1"}):
            response = hosted.handler(event("GET", "/local/status"))
        self.assertEqual(response["statusCode"], 410)
        self.assertEqual(json.loads(response["body"])["error"]["code"], "EXPIRED")
