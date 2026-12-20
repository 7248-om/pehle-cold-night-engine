"""The Moto replay API, run against real DynamoDB and S3 for the hosted demo.

Same routes and the same code path as local_demo.py. Differences:
- sessions are DynamoDB items (Lambda containers do not share memory) and expire by TTL;
- run R1 is a shared lobby, used only to start each visitor's own replay;
- seeded runs and sessions carry `expires_at` so DynamoDB TTL removes them.
Every record is the synthetic demo night. No real farmer data.
"""

import base64
import hashlib
import json
import os
import time

from botocore.exceptions import ClientError

from local_api import LocalAPI, Problem
from local_demo import Demo, Server, route
from pehle_engine.storage import Run

LOBBY = Run("R1")
TTL_SECONDS = 48 * 3600


class Headers(dict):
    """Case-insensitive header lookup for API Gateway's lowercase headers."""

    def get(self, name, default=None):
        return super().get(name.lower(), default)


class HostedAPI(LocalAPI):
    def _key(self, authorization):
        digest = hashlib.sha256(authorization.encode()).hexdigest()
        return {"pk": "SESSION#" + digest, "sk": "SESSION"}

    def remember(self, authorization, run, role, actor):
        self.demo.table.put_item(Item={**self._key(authorization), "run_id": run.run_id, "role": role,
                                       "actor": actor, "expires_at": int(time.time()) + TTL_SECONDS})

    def lookup(self, authorization):
        if not isinstance(authorization, str) or not authorization.startswith("Bearer ") or len(authorization) > 200:
            return None
        item = self.demo.table.get_item(Key=self._key(authorization), ConsistentRead=True).get("Item")
        if not item or int(item["expires_at"]) < time.time():
            return None
        return Run(item["run_id"]), item["role"], item["actor"]


def ensure_lobby(demo):
    """Seed the shared lobby run once. Safe when two cold starts race."""
    for _ in range(20):
        try:
            if demo.metadata(LOBBY)["state"] == "READY":
                return
        except KeyError:
            try:
                demo.seed(LOBBY, expires=False)
                return
            except ClientError as error:
                if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                    raise
        time.sleep(0.5)
    raise RuntimeError("Lobby run is not ready")


def build_live(table, s3, bucket, secret, sender, ses):
    """Live mode on AWS: users and farms in DynamoDB (LIVE# keys), photos in private S3, codes by SES."""
    from live.api import LiveAPI
    from live.auth import SesMailer
    from live.photos import S3Photos
    from live.store import DynamoStore

    if not secret or len(secret) < 32:
        raise RuntimeError("The live sign-in secret is missing or too short")
    if not sender or "@" not in sender:
        raise RuntimeError("PEHLE_MAIL_FROM must be a verified SES sender")
    live = LiveAPI(DynamoStore(table), secret, SesMailer(ses, sender), photos=S3Photos(s3, bucket))
    live.guests = os.environ.get("PEHLE_LIVE_GUESTS", "on") != "off"
    return live


def build_server(table, s3, client, bucket, origins, trace=None, live=None):
    demo = Demo(table, s3, client, bucket=bucket, ttl_seconds=TTL_SECONDS)
    ensure_lobby(demo)
    server = Server(demo, HostedAPI(demo), trace=trace, current=LOBBY, origins=origins, hosts=None, lobby=LOBBY)
    server.live = live
    return server


def handle_task(live, task):
    """Direct Lambda invocations (EventBridge Scheduler or an AWS operator), never API Gateway."""
    if live is None:
        return {"ok": False, "error": "Live mode is off on this stack."}
    kind = task.get("pehle_live")
    if kind == "refresh":
        results = live.refresh_all()
        reminders = live.follow_up() if hasattr(live, "follow_up") else []
        return {"ok": True, "zones": results, "reminders": len(reminders)}
    if kind == "bootstrap-admin":
        from live.api import LiveProblem
        try:
            admin = live.bootstrap_admin(task.get("email", ""), task.get("name", ""))
        except LiveProblem as error:
            return {"ok": False, "error": error.body["error"]["code"]}
        return {"ok": True, "user_id": admin["user_id"]}
    return {"ok": False, "error": "Unknown task."}


def handle_event(server, event):
    """API Gateway HTTP API (payload 2.0) event → response."""
    http = event["requestContext"]["http"]
    path = event.get("rawPath") or http["path"]
    if event.get("rawQueryString"):
        path += "?" + event["rawQueryString"]
    raw = event.get("body") or ""
    data = base64.b64decode(raw) if event.get("isBase64Encoded") else raw.encode()
    headers = Headers({k.lower(): v for k, v in (event.get("headers") or {}).items()})
    if data and "content-length" not in headers:
        headers["content-length"] = str(len(data))
    status, body = route(server, http["method"], path, headers, lambda n: data[:n])
    from live.api import Binary

    if isinstance(body, Binary):  # a crop photo: private, never cached by shared caches
        return {"statusCode": status, "isBase64Encoded": True, "body": base64.b64encode(body.data).decode(),
                "headers": {"Content-Type": body.content_type, "Cache-Control": "private, no-store",
                            "X-Content-Type-Options": "nosniff"}}
    return {"statusCode": status, "body": json.dumps(body),
            "headers": {"Content-Type": "application/json", "Cache-Control": "no-store",
                        "X-Content-Type-Options": "nosniff"}}
