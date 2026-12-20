"""Offline Pehle storage sandbox. Only this process can see its Moto resources."""

import hashlib
import time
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
KINDS = {"zones": "ZONE", "farmers": "FARMER", "alerts": "ALERT",
         "confirmations": "CONFIRM", "alert_history": "HISTORY"}


def fixture(name):
    return json.loads((ROOT / "data" / name).read_text(encoding="utf-8"), parse_float=Decimal)


@contextmanager
def offline_stack():
    from moto import mock_aws  # local only; the hosted Lambda uses real AWS clients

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
    def __init__(self, table, s3, client, bucket=BUCKET, ttl_seconds=None):
        self.client = client
        self.table = table
        self.s3 = s3
        self.bucket = bucket
        # Hosted runs expire through DynamoDB TTL. Local Moto runs never set it.
        self.ttl_seconds = ttl_seconds
        # Local only, and only when .env switches it on. See whatsapp.py.
        self.messenger = self.on_alert = None

    def use_messenger(self, messenger):
        from whatsapp import alert_values  # the hosted Lambda does not ship this file

        self.messenger = messenger
        self.on_alert = lambda run, alert: messenger.send(run.run_id, alert_values(alert))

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
        data = self.s3.get_object(Bucket=self.bucket, Key=row["object_key"])["Body"].read()
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError("Forecast checksum mismatch")
        return json.loads(data)

    def seed(self, run, scenario=PRACTICE, expires=True):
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
        farm = fixture("fields.demo.json")
        items.append(run.item("FARM", {**farm["farm"], "pooling": farm["pooling"], "placeholder": True}))
        items.extend(run.item("FIELD", row) for row in farm["fields"])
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
            self.s3.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType="application/json")
            items.append(run.item("FORECAST", {"zone_id": zone, "fetched_at": at, "simulated": True,
                                               "object_key": key, "sha256": hashlib.sha256(data).hexdigest()}))
        if len({i["sk"] for i in items}) != len(items):
            raise ValueError("Duplicate demo keys")
        if self.ttl_seconds and expires:
            expires_at = int(time.time()) + self.ttl_seconds
            items = [{**item, "expires_at": expires_at} for item in items]
            meta = {**meta, "expires_at": expires_at}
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
                           ("FARMER", "ALERT", "CONFIRM", "FORECAST")}}


ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
LOCAL_HOSTS = ("127.0.0.1", "localhost")


class Server:
    """What one route() call needs. LocalHandler and the hosted Lambda each build one."""

    def __init__(self, demo, api, trace=None, current=None, origins=ORIGINS,
                 hosts=LOCAL_HOSTS, lobby=None):
        self.demo, self.api, self.trace, self.current = demo, api, trace, current
        self.origins, self.hosts = origins, hosts
        # Hosted only: the shared run used to start each visitor's own replay. Never advanced or reset.
        self.lobby = lobby


def content_type(headers):
    return (headers.get("Content-Type") or "").split(";")[0].strip().lower()


def route(server, method, path, headers, read_body):
    """Return (status, body) for one request. headers needs a case-insensitive get()."""
    try:
        origin = headers.get("Origin")
        if origin is not None and server.origins is not None and origin not in server.origins:
            raise Problem(403, "FORBIDDEN", "Origin is not allowed.")
        if server.hosts and (headers.get("Host") or "").split(":")[0] not in server.hosts:
            raise Problem(403, "FORBIDDEN", "Local host required.")
        if path.startswith("/v2/"):
            live = getattr(server, "live", None)
            if live is None:
                raise Problem(404, "NOT_FOUND", "Live mode is not enabled on this server.")
            body = None
            if method not in ("GET", "POST", "PUT", "DELETE"):
                raise Problem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")
            photo_upload = method == "POST" and re.fullmatch(r"/v2/farms/[a-z0-9-]{1,64}/photos(\?.*)?", path)
            if photo_upload:
                # Raw JPEG bytes, checked and cleaned by live.photos before storage.
                length = int(headers.get("Content-Length") or "0")
                if not 0 < length <= 2 * 1024 * 1024 or content_type(headers) != "image/jpeg":
                    invalid("Send one JPEG photo of at most 2 MB.")
                body = read_body(length)
            elif method in ("POST", "PUT"):
                length, most = int(headers.get("Content-Length") or "0"), 16384
                if method == "POST" and path == "/v2/plant-check":
                    from plant_check import MAX_BODY as most  # one photo inside the JSON
                if not 0 < length <= most or content_type(headers) != "application/json":
                    invalid(f"Send a JSON object of at most {most} bytes.")
                body = json.loads(read_body(length))
                if not isinstance(body, dict):
                    invalid("Expected a JSON object.")
            return live.handle(method, path, headers.get("Authorization"), body)
        plant = re.fullmatch(r"/v1/runs/([^/?]+)/plant-check", path)
        if plant:
            return plant_route(server, method, plant[1], headers, read_body)
        if path.startswith("/v1/") or path == "/local/session":
            body = None
            if method != "GET":
                length = int(headers.get("Content-Length") or "0")
                if not 0 < length <= 4096 or content_type(headers) != "application/json":
                    invalid("Send a JSON object of at most 4096 bytes.")
                body = json.loads(read_body(length))
                if not isinstance(body, dict):
                    invalid("Expected a JSON object.")
            if path == "/local/session":
                if method != "POST" or set(body) != {"run_id", "actor"}:
                    invalid("Expected run_id and actor.")
                return 200, server.api.session(Run(body["run_id"]), body["actor"])
            found = server.api.lookup(headers.get("Authorization"))
            if server.lobby and found and found[0] == server.lobby and not (method == "POST" and path == "/v1/runs"):
                raise Problem(403, "FORBIDDEN", "Start your own replay first.")
            return server.api.request(method, path, headers.get("Authorization"), body)
        if method == "GET":
            return status_route(server, path)
        if method == "POST":
            session = server.api.lookup(headers.get("Authorization"))
            if not session:
                raise Problem(401, "UNAUTHENTICATED", "Select a local demo profile.")
            if session[1] != "COORDINATOR" or not path.startswith(f"/runs/{session[0].run_id}/"):
                raise Problem(403, "FORBIDDEN", "Coordinator required.")
            if server.lobby and session[0] == server.lobby:
                raise Problem(403, "FORBIDDEN", "Start your own replay first.")
            return control_route(server, path, headers)
        raise Problem(404, "NOT_FOUND", "Unknown route.")
    except Problem as exc:
        return exc.status, exc.body
    except (ValueError, UnicodeError):
        return 400, Problem(400, "INVALID_INPUT", "Invalid JSON or identifier.").body
    except KeyError:
        return 404, Problem(404, "NOT_FOUND", "Unknown record.").body
    except ClientError:
        return 503, Problem(503, "STORAGE_UNAVAILABLE", "Retry the request.").body


def plant_route(server, method, run_id, headers, read_body):
    """Sick-plant photo question. Reads nothing from and writes nothing to the replay."""
    import plant_check

    session = server.api.lookup(headers.get("Authorization"))
    if not session:
        raise Problem(401, "UNAUTHENTICATED", "Select a local demo profile.")
    if session[0].run_id != run_id:
        raise Problem(403, "FORBIDDEN", "This profile belongs to another replay.")
    checker = getattr(server, "plant", None)
    if method == "GET":
        return 200, {"on": checker is not None}
    if method != "POST":
        raise Problem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")
    if checker is None:
        raise Problem(503, "AI_OFF", "The plant photo helper is not set up on this server.")
    length = int(headers.get("Content-Length") or "0")
    if not 0 < length <= plant_check.MAX_BODY or content_type(headers) != "application/json":
        invalid("Send one JPEG photo of at most 2 MB.")
    body = json.loads(read_body(length))
    if not isinstance(body, dict):
        invalid("Expected a JSON object.")
    try:
        return 200, checker.check(body)
    except plant_check.PlantError as error:
        raise Problem(error.status, error.code, str(error)) from None


def status_route(server, path):
    url = urlsplit(path)
    if url.path == "/local/trace":
        if server.trace is None:
            raise Problem(404, "NOT_FOUND", "SDK trace is not enabled.")
        try:
            since = parse_since(url.query)
        except ValueError as error:
            invalid(str(error))
        return 200, server.trace.since(since)
    if path in ("/", "/local/status"):
        return 200, {**server.demo.status(server.current), "sends_messages": bool(server.demo.messenger)}
    match = re.fullmatch(r"/runs/([A-Za-z0-9_-]{1,128})", path)
    if match:
        try:
            return 200, server.demo.status(Run(match[1]))
        except KeyError:
            pass
    return 404, {"error": "Unknown run"}


def control_route(server, path, headers):
    if headers.get("X-Pehle-Local") != "1":
        return 403, {"error": "Local header required"}
    url = urlsplit(path)
    match = re.fullmatch(r"/runs/([A-Za-z0-9_-]{1,128})/clock", url.path)
    if match:
        args = parse_qs(url.query, keep_blank_values=True)
        if set(args) - {"as_of", "farmer_id"} or "as_of" not in args or any(len(v) != 1 for v in args.values()):
            return 400, {"error": "Expected as_of and optional farmer_id"}
        try:
            result = advance(server.demo, Run(match[1]), args["as_of"][0],
                             args.get("farmer_id", ["F07"])[0])
        except KeyError:
            return 404, {"error": "Unknown run or farmer"}
        except ValueError as error:
            return 400, {"error": str(error)}
        except ClientError:
            return 503, {"error": "Replay storage unavailable. Retry the request."}
        return 200, {**result, **decision_view(match[1], result)}
    match = re.fullmatch(r"/runs/([A-Za-z0-9_-]{1,128})/reset", path)
    if match:
        run = Run(match[1])
        try:
            fresh = server.demo.reset(run)
        except KeyError:
            return 404, {"error": "Unknown run"}
        if server.current == run:
            server.current = fresh
        return 200, server.demo.status(fresh)
    return 404, {"error": "Unknown command"}


class LocalHandler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        self.log_message("%s %s", self.command, code)

    def end_headers(self):
        origin = self.headers.get("Origin")
        self.send_header("Vary", "Origin")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Pehle-Local")
        super().end_headers()

    def do_OPTIONS(self):
        if self.headers.get("Origin") not in ORIGINS:
            return self.respond(403, {"error": {"code": "FORBIDDEN"}})
        self.send_response(204)
        self.end_headers()

    def route(self):
        server = self.server
        for name, default in (("origins", ORIGINS), ("hosts", LOCAL_HOSTS), ("lobby", None), ("trace", None)):
            if not hasattr(server, name):
                setattr(server, name, default)
        self.respond(*route(server, self.command, self.path, self.headers, self.rfile.read))

    do_GET = do_POST = do_PUT = do_DELETE = route

    def respond(self, status, body):
        from live.api import Binary

        if isinstance(body, Binary):
            data, kind = body.data, body.content_type
        else:
            data, kind = json.dumps(body, indent=2).encode(), "application/json"
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)


import os

LIVE_DIR = Path(os.environ.get("PEHLE_LIVE_DIR") or ROOT / ".live")


def live_api():
    """Live mode on this machine: a private JSON store in backend/.live. Sign-in codes print in
    the console, and are emailed too when .env has a Gmail account.

    Browser tests set PEHLE_LIVE_DIR to a throwaway folder, PEHLE_LIVE_OUTBOX to read codes,
    and PEHLE_LIVE_FAKE_FORECAST=cold|mild|down so they never call Open-Meteo.
    """
    from live.api import LiveAPI
    from live.auth import load_secret, local_mailer
    from live.photos import LocalPhotos
    from live.store import FileStore
    from whatsapp import load_settings

    mailer, mail_note = local_mailer(load_settings(names=("GMAIL_USER", "GMAIL_APP_PASSWORD")),
                                     outbox=os.environ.get("PEHLE_LIVE_OUTBOX"))
    print(mail_note, flush=True)
    fetcher = None
    if os.environ.get("PEHLE_LIVE_FAKE_FORECAST"):
        from live.testing import fake_fetcher
        fetcher = fake_fetcher(os.environ["PEHLE_LIVE_FAKE_FORECAST"])
    return LiveAPI(FileStore(LIVE_DIR / "store.json"), load_secret(LIVE_DIR),
                   mailer, fetcher=fetcher,
                   codes_per_window=int(os.environ.get("PEHLE_LIVE_CODES_PER_WINDOW", "3")),
                   photos=LocalPhotos(LIVE_DIR / "photos"))


def live_scheduler(api, minutes):
    """Fetch every zone's forecast and re-check its farms from 3 PM to 7 AM IST."""
    import threading

    def loop():
        while True:
            hour = api.now().hour
            if hour >= 15 or hour < 7:
                try:
                    for result in api.refresh_all():
                        print("[pehle live] forecast", result, flush=True)
                    for farm_id in api.follow_up():
                        print("[pehle live] follow-up for", farm_id, flush=True)
                except Exception as error:  # keep the server up; the board shows the stale forecast
                    print("[pehle live] scheduled refresh failed:", type(error).__name__, flush=True)
            time.sleep(minutes * 60)

    threading.Thread(target=loop, daemon=True, name="pehle-live-refresh").start()


if __name__ == "__main__" and sys.argv[1:2] == ["bootstrap-admin"]:
    if len(sys.argv) != 4:
        sys.exit("Usage: python backend/local_demo.py bootstrap-admin EMAIL 'FULL NAME'")
    admin = live_api().bootstrap_admin(sys.argv[2], sys.argv[3])
    print(f"Admin {admin['email']} created. Start the server, open /?app=live and sign in with this email.")
    sys.exit(0)

if __name__ == "__main__":
    import plant_check
    from whatsapp import from_settings, load_settings

    messenger, messenger_note = from_settings(load_settings())
    plant, plant_note = plant_check.from_settings(load_settings(names=plant_check.NAMES))
    with HTTPServer(("127.0.0.1", 8765), LocalHandler) as server, offline_stack() as demo:
        server.demo = demo
        server.plant = plant
        server.api = LocalAPI(demo)
        server.trace = SdkTrace()
        server.trace.attach(demo.client, demo.table.meta.client, demo.s3)
        server.live = live_api()
        server.live.plant = plant
        refresh = int(os.environ.get("PEHLE_LIVE_REFRESH_MINUTES", "60"))
        if refresh > 0:
            live_scheduler(server.live, refresh)
        server.current = Run("R1")
        demo.seed(server.current)
        if messenger:
            demo.use_messenger(messenger)
            server.live.phone, server.live.phone_status = messenger.send, messenger.status
        print("Pehle local replay at http://127.0.0.1:8765/ · Ctrl+C to stop", flush=True)
        print(f"Live mode: /v2 · store {LIVE_DIR} · sign-in codes print here · forecast refresh "
              f"{'every %d min' % refresh if refresh > 0 else 'off'}", flush=True)
        print(messenger_note, flush=True)
        print(plant_note, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
