"""One in-app delivery per stage. Seeded alerts already represent the first send."""

from datetime import timedelta
from .timing import timestamp


def changes(alert, now):
    if alert["audience"] != "farmer":
        return {}
    sent = timestamp(alert["send_time"])
    status = alert["status"]
    fields = {}
    if status == "PENDING" and now >= sent + timedelta(hours=1):
        status = "REMINDED"
        fields.update(status=status, reminded_at=(sent + timedelta(hours=1)).isoformat())
    if status == "REMINDED" and now >= sent + timedelta(hours=3):
        fields.update(status="FLAGGED", notified_at=(sent + timedelta(hours=3)).isoformat())
    return fields


def updates(alert, now, clear=False):
    """Compare and set in the same transaction as the replay cursor."""
    fields = {"status": "CLEARED"} if clear else changes(alert, now)
    if not fields:
        return []
    names = {f"#{k}": k for k in fields}
    values = {f":{k}": v for k, v in fields.items()}
    return [{"Update": {
        "Key": {k: alert[k] for k in ("pk", "sk")},
        "ConditionExpression": "#status = :before",
        "UpdateExpression": "SET " + ", ".join(f"#{k} = :{k}" for k in fields),
        "ExpressionAttributeNames": names,
        "ExpressionAttributeValues": {**values, ":before": alert["status"]},
    }}]
