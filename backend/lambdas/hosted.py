"""Lambda entrypoint for the hosted demo: the replay API on real DynamoDB and S3."""

import os

import boto3

from aws_trace import SdkTrace
from hosted_app import build_server, handle_event

_server = None


def handler(event, _context=None):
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
        _server = build_server(table, s3, client, os.environ["PEHLE_S3_BUCKET"], origins, trace)
    return handle_event(_server, event)
