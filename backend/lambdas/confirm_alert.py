"""Lambda handler: record farmer 'Done' confirmation and halt Step Functions escalation."""

from typing import Any


def handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """Record confirmation for an alert idempotently (DynamoDB integration pending)."""
    alert_id = event.get("alert_id")
    farmer_id = event.get("farmer_id")
    if not alert_id or not farmer_id:
        return {"statusCode": 400, "body": {"error": "alert_id and farmer_id are required"}}

    # TODO: PutItem confirmation in DynamoDB and update alert status to CONFIRMED
    # so the Step Functions wait/re-nudge loop terminates cleanly.
    return {
        "statusCode": 200,
        "body": {
            "alert_id": alert_id,
            "farmer_id": farmer_id,
            "status": "CONFIRMED_STUB",
        },
    }
