"""IAM-protected read-only preview of the synthetic night."""

import json

from .evaluate_night import handler as evaluate


def handler(event, _context=None):
    params = event.get("queryStringParameters") or {}
    if set(params) - {"as_of"}:
        return {"statusCode": 400, "body": json.dumps({"error": "Only as_of is supported"})}
    try:
        result = evaluate({"scenario": "community.demo", **params})
    except ValueError:
        return {"statusCode": 400, "body": json.dumps({"error": "Invalid replay timestamp"})}
    return {"statusCode": result.get("statusCode", 200),
            "headers": {"content-type": "application/json", "cache-control": "no-store"},
            "body": json.dumps(result)}
