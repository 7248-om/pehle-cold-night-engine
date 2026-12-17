"""Offline Pehle storage sandbox. Only this process can see its Moto resources."""

import hashlib
import json
import re
import sys
from contextlib import contextmanager
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from uuid import uuid4
from urllib.parse import parse_qs, urlsplit
from botocore.exceptions import ClientError

import boto3
from moto import mock_aws

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "src"))
from pehle_engine.storage import Run, utc
from replay import advance
from pehle_engine.forecast_alerts import FORECAST, PRACTICE
from pehle_engine.presentation import decision_view
from local_api import LocalAPI, Problem, invalid
from aws_trace import SdkTrace, parse_since

REGION = "ap-south-1"
BUCKET = "pehle-local-demo"
KINDS = {"zones": "ZONE", "farmers": "FARMER", "shelters": "SHELTER",
         "collection_points": "POINT", "stock": "STOCK", "bundles": "BUNDLE",
         "volunteers": "VOLUNTEER", "alerts": "ALERT", "confirmations": "CONFIRM",
         "alert_history": "HISTORY", "claims": "CLAIM"}


def fixture(name):
    return json.loads((ROOT / "data" / name).read_text(encoding="utf-8"), parse_float=Decimal)


@contextmanager
def offline_stack():
    with mock_aws():
        session = boto3.Session(region_name=REGION, aws_access_key_id="mock",
                                aws_secret_access_key="mock")
        s3 = session.client("s3")
        s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION})
        table = session.resource("dynamodb").create_table(
            TableName="pehle-state-local", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": k, "AttributeType": "S"} for k in ("pk", "sk")],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}])
        yield Demo(table, s3, session.client("dynamodb"))


class Demo:
    def __init__(self, table, s3, client):
        self.client = client
        self.table = table
        self.s3 = s3

    def metadata(self, run):
        result = self.table.get_item(Key=run.meta, ConsistentRead=True)
        if "Item" not in result:
            raise KeyError(run.run_id)
        return result["Item"]

    def rows(self, run, kind):
        query = run.collection(kind)
        while True:
            page = self.table.query(**query)
            yield from page["Items"]
            if "LastEvaluatedKey" not in page:
                break
            query["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    def snapshot(self, run, as_of):
        meta = self.metadata(run)
        query = run.latest("FORECAST", as_of, zone_id=meta["forecast_zone_id"])
        rows = self.table.query(**query)["Items"]
        if not rows:
            raise LookupError("No forecast at this time")
        row = rows[0]
        data = self.s3.get_object(Bucket=BUCKET, Key=row["object_key"])["Body"].read()
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError("Forecast checksum mismatch")
        return json.loads(data)

    def seed(self, run, scenario=PRACTICE):
        seed = fixture("community.demo.json")
        if scenario == FORECAST:
            seed["alerts"], seed["confirmations"] = [], []
        night = seed["as_of"][:10]
        zone = seed["forecast_zone_id"]
        meta = {**run.meta, "state": "SEEDING", "owner": "C1", "scenario": scenario,
                "night": night, "as_of": seed["as_of"], "forecast_zone_id": zone,
                "policy": fixture("cost_loss.demo.json"), "revision": 0}
        self.table.put_item(Item=meta, ConditionExpression="attribute_not_exists(pk)")
        items = [run.item(kind, row) for name, kind in KINDS.items() for row in seed[name]]
        items.append(run.item("COORDINATOR", {"coordinator_id": "C1", "name": "Demo coordinator"}))
        items.extend(run.item("CROP", row) for row in fixture("crops.json")["crops"])
        zones = {f["farmer_id"]: f["zone_id"] for f in seed["farmers"]}
        for alert in seed["alerts"]:
            actor = alert["farmer_id"]
            items.append(run.item("ONCE", {"night": night, "zone_id": zones[actor],
                                          "audience": "farmer", "recipient_id": actor,
                                          "alert_id": alert["alert_id"]}))
        base = json.loads((ROOT / "data" / seed["forecast_file"]).read_text())
        updates = json.loads((ROOT / "data/forecast_updates.demo.json").read_text())["updates"]
        for capture in [base, *updates]:
            at = utc(capture["fetched_at"])
            key = f"runs/{run.run_id}/forecasts/{at}.json"
            data = json.dumps({**capture, "zone_id": zone, "simulated": True,
                               "source": "demo-placeholder-snapshot"}, sort_keys=True).encode()
            self.s3.put_object(Bucket=BUCKET, Key=key, Body=data, ContentType="application/json")
            items.append(run.item("FORECAST", {"zone_id": zone, "fetched_at": at, "simulated": True,
                                               "object_key": key, "sha256": hashlib.sha256(data).hexdigest()}))
        if len({i["sk"] for i in items}) != len(items):
            raise ValueError("Duplicate demo keys")
        with self.table.batch_writer() as writer:
            for item in items:
                writer.put_item(Item=item)
        for row in self.rows(run, "FORECAST"):
            self.snapshot(run, row["fetched_at"])
        self.table.put_item(Item={**meta, "state": "READY"})
        advance(self, run, meta["as_of"])

    def reset(self, run):
        meta = self.metadata(run)
        if meta["state"] == "CLOSED":
            return Run(meta["replacement"])
        if meta["state"] != "READY":
            raise ValueError("Run is not ready")
        fresh = Run(uuid4().hex)
        self.seed(fresh, meta["scenario"])
        self.table.put_item(Item={**meta, "state": "CLOSED", "replacement": fresh.run_id})
        return fresh

    def status(self, run):
        meta = self.metadata(run)
        return {"run_id": run.run_id, "state": meta["state"],
                "decision_count": len(list(self.rows(run, "DECISION"))), "replacement": meta.get("replacement"),
                "simulated": True, "as_of": meta["as_of"],
                "forecast_at": self.snapshot(run, meta["as_of"])["fetched_at"],
                "counts": {kind: len(list(self.rows(run, kind))) for kind in
                           ("FARMER", "ALERT", "CONFIRM", "BUNDLE", "CLAIM", "FORECAST")}}


ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}


class LocalHandler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        self.log_message("%s %s", self.command, code)

    def end_headers(self):
        origin = self.headers.get("Origin")
        self.send_header("Vary", "Origin")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Pehle-Local")
        super().end_headers()

    def do_OPTIONS(self):
        if self.headers.get("Origin") not in ORIGINS:
            return self.respond(403, {"error": {"code": "FORBIDDEN"}})
        self.send_response(204)
        self.end_headers()

    def route(self):
        try:
            origin = self.headers.get("Origin")
            if origin is not None and origin not in ORIGINS:
                raise Problem(403, "FORBIDDEN", "Origin is not allowed.")
            if self.headers.get("Host", "").split(":")[0] not in ("127.0.0.1", "localhost"):
                raise Problem(403, "FORBIDDEN", "Local host required.")
            if self.path.startswith("/v1/") or self.path == "/local/session":
                body = None
                if self.command != "GET":
                    length = int(self.headers.get("Content-Length", "0"))
                    if not 0 < length <= 4096 or self.headers.get_content_type() != "application/json":
                        invalid("Send a JSON object of at most 4096 bytes.")
                    body = json.loads(self.rfile.read(length))
                    if not isinstance(body, dict):
                        invalid("Expected a JSON object.")
                if self.path == "/local/session":
                    if self.command != "POST" or set(body) != {"run_id", "actor"}:
                        invalid("Expected run_id and actor.")
                    return self.respond(200, self.server.api.session(Run(body["run_id"]), body["actor"]))
                return self.respond(*self.server.api.request(
                    self.command, self.path, self.headers.get("Authorization"), body))
            if self.command == "GET":
                return self.status_route()
            if self.command == "POST":
                session = self.server.api.sessions.get(self.headers.get("Authorization"))
                if not session:
                    raise Problem(401, "UNAUTHENTICATED", "Select a local demo profile.")
                if session[1] != "COORDINATOR" or not self.path.startswith(f"/runs/{session[0].run_id}/"):
                    raise Problem(403, "FORBIDDEN", "Coordinator required.")
                return self.control_route()
            raise Problem(404, "NOT_FOUND", "Unknown route.")
        except Problem as exc:
            self.respond(exc.status, exc.body)
        except (ValueError, UnicodeError):
            self.respond(400, Problem(400, "INVALID_INPUT", "Invalid JSON or identifier.").body)
        except KeyError:
            self.respond(404, Problem(404, "NOT_FOUND", "Unknown record.").body)
        except ClientError:
            self.respond(503, Problem(503, "STORAGE_UNAVAILABLE", "Retry the request.").body)

    do_GET = do_POST = do_PUT = route

    def respond(self, status, body):
        data = json.dumps(body, indent=2).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def status_route(self):
        url = urlsplit(self.path)
        if url.path == "/local/trace":
            trace = getattr(self.server, "trace", None)
            if trace is None:
                raise Problem(404, "NOT_FOUND", "SDK trace is not enabled.")
            try:
                since = parse_since(url.query)
            except ValueError as error:
                invalid(str(error))
            return self.respond(200, trace.since(since))
        if self.path in ("/", "/local/status"):
            self.respond(200, self.server.demo.status(self.server.current))
            return
        match = re.fullmatch(r"/runs/([A-Za-z0-9_-]{1,128})", self.path)
        if match:
            try:
                return self.respond(200, self.server.demo.status(Run(match[1])))
            except KeyError:
                pass
        self.respond(404, {"error": "Unknown run"})

    def control_route(self):
        if self.headers.get("X-Pehle-Local") != "1":
            return self.respond(403, {"error": "Local header required"})
        url = urlsplit(self.path)
        match = re.fullmatch(r"/runs/([A-Za-z0-9_-]{1,128})/clock", url.path)
        if match:
            args = parse_qs(url.query, keep_blank_values=True)
            if set(args) - {"as_of", "farmer_id"} or "as_of" not in args or any(len(v) != 1 for v in args.values()):
                return self.respond(400, {"error": "Expected as_of and optional farmer_id"})
            try:
                result = advance(self.server.demo, Run(match[1]), args["as_of"][0],
                                 args.get("farmer_id", ["F07"])[0])
            except KeyError:
                return self.respond(404, {"error": "Unknown run or farmer"})
            except ValueError as error:
                return self.respond(400, {"error": str(error)})
            except ClientError:
                return self.respond(503, {"error": "Replay storage unavailable. Retry the request."})
            return self.respond(200, {**result, **decision_view(match[1], result)})
        match = re.fullmatch(r"/runs/([A-Za-z0-9_-]{1,128})/reset", self.path)
        if match:
            run = Run(match[1])
            try:
                fresh = self.server.demo.reset(run)
            except KeyError:
                return self.respond(404, {"error": "Unknown run"})
            if self.server.current == run:
                self.server.current = fresh
            return self.respond(200, self.server.demo.status(fresh))
        self.respond(404, {"error": "Unknown command"})


if __name__ == "__main__":
    with HTTPServer(("127.0.0.1", 8765), LocalHandler) as server, offline_stack() as demo:
        server.demo = demo
        server.api = LocalAPI(demo)
        server.trace = SdkTrace()
        server.trace.attach(demo.client, demo.table.meta.client, demo.s3)
        server.current = Run("R1")
        demo.seed(server.current)
        print("Pehle local replay at http://127.0.0.1:8765/ · Ctrl+C to stop", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
