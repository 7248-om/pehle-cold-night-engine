"""Lambda entrypoint for the hosted demo: the replay API on real DynamoDB and S3."""

import base64
from pathlib import Path
import re
import os
import time

import boto3
from botocore.exceptions import ClientError

from aws_trace import SdkTrace
from hosted_app import build_live, build_server, handle_event, handle_task

_server = None


def live_on():
    return os.environ.get("PEHLE_LIVE") == "on"


STATIC = re.compile(r"/(?:|farm-worker\.js|assets/[\w.-]+\.(?:js|css)|pehle-voice/polly-[a-f0-9]{64}\.mp3)")


def is_live_request(event):
    """Live mode is a real service: the demo's expiry date does not switch it or the site files off."""
    if not live_on():
        return False
    path = event.get("rawPath", "")
    return path.startswith("/v2/") or bool(STATIC.fullmatch(path))


def _live(table, s3):
    if not live_on():
        return None
    ssm = boto3.client("ssm")
    name = os.environ.get("PEHLE_LIVE_SECRET_PARAM", "/pehle/live/secret")
    secret = ssm.get_parameter(Name=name, WithDecryption=True)["Parameter"]["Value"].encode()
    live = build_live(table, s3, os.environ["PEHLE_S3_BUCKET"], secret,
                      os.environ.get("PEHLE_MAIL_FROM", ""), boto3.client("ses"))
    live.plant = _plant(ssm, os.environ.get("PEHLE_GEMINI_PARAM", ""))
    return live


def _plant(ssm, name):
    """The plant photo helper, only when the team has stored a Gemini key. The site works without it."""
    if not name:
        return None
    from plant_check import PlantChecker
    try:
        key = ssm.get_parameter(Name=name, WithDecryption=True)["Parameter"]["Value"].strip()
    except ClientError as error:
        print("[pehle plant] off:", error.response["Error"]["Code"], flush=True)
        return None
    return PlantChecker(key, timeout=12) if key else None  # two tries must end before the Lambda does


def handler(event, _context=None):
    if "pehle_live" in event:  # scheduler or operator; API Gateway events never carry this key
        return handle_task(_get_server().live, event)
    expires = int(os.environ.get("DEMO_EXPIRES_AT", "0"))
    if expires and time.time() >= expires and not is_live_request(event):
        return {"statusCode": 410, "headers": {"content-type": "application/json"},
                "body": '{"error":{"code":"EXPIRED","message":"This demo has ended."}}'}
    path = event.get("rawPath", "")
    if event.get("requestContext", {}).get("http", {}).get("method") == "GET":
        if STATIC.fullmatch(path):
            file = Path(__file__).resolve().parents[1] / "site" / (path[1:] or "index.html")
            if not file.is_file():
                return {"statusCode": 404, "body": "Missing asset"}
            types = {".html": "text/html; charset=utf-8", ".js": "text/javascript",
                     ".css": "text/css", ".mp3": "audio/mpeg"}
            return {"statusCode": 200, "isBase64Encoded": True,
                    "headers": {"content-type": types[file.suffix],
                                "cache-control": "no-cache" if path == "/" else "public,max-age=3600"},
                    "body": base64.b64encode(file.read_bytes()).decode()}
    return handle_event(_get_server(), event)


def _get_server():
    global _server
    if _server is None:
        table = boto3.resource("dynamodb").Table(os.environ["PEHLE_TABLE"])
        s3 = boto3.client("s3")
        client = boto3.client("dynamodb")
        # Service and operation names only, per container. Never items or keys.
        trace = SdkTrace()
        trace.attach(client, table.meta.client, s3)
        # None skips the Origin check. The hosted API sends no CORS headers, so browsers
        # block JSON writes from other sites; the site itself is same-origin via CloudFront.
        origins = {o for o in os.environ.get("SITE_ORIGINS", "").split(",") if o} or None
        _server = build_server(table, s3, client, os.environ["PEHLE_S3_BUCKET"], origins, trace,
                               live=_live(table, s3))
    return _server
