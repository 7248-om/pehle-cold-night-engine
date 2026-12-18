"""Lambda entrypoint for the hosted demo: the replay API on real DynamoDB and S3."""

import base64
from pathlib import Path
import re
import os
import time

import boto3

from aws_trace import SdkTrace
from hosted_app import build_server, handle_event

_server = None


def handler(event, _context=None):
    global _server
    expires = int(os.environ.get("DEMO_EXPIRES_AT", "0"))
    if expires and time.time() >= expires:
        return {"statusCode": 410, "headers": {"content-type": "application/json"},
                "body": '{"error":{"code":"EXPIRED","message":"This demo has ended."}}'}
    path = event.get("rawPath", "")
    if event.get("requestContext", {}).get("http", {}).get("method") == "GET":
        if path in ("/", "/farm-worker.js") or re.fullmatch(r"/(?:assets/[\w.-]+\.(?:js|css)|pehle-voice/polly-[a-f0-9]{64}\.mp3)", path):
            file = Path(__file__).resolve().parents[1] / "site" / (path[1:] or "index.html")
            if not file.is_file():
                return {"statusCode": 404, "body": "Missing asset"}
            types = {".html": "text/html; charset=utf-8", ".js": "text/javascript",
                     ".css": "text/css", ".mp3": "audio/mpeg"}
            return {"statusCode": 200, "isBase64Encoded": True,
                    "headers": {"content-type": types[file.suffix],
                                "cache-control": "no-cache" if path == "/" else "public,max-age=3600"},
                    "body": base64.b64encode(file.read_bytes()).decode()}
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
        _server = build_server(table, s3, client, os.environ["PEHLE_S3_BUCKET"], origins, trace)
    return handle_event(_server, event)
