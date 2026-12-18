"""One in-app delivery per stage. Seeded alerts already represent the first send."""

from datetime import timedelta
from .timing import timestamp


def changes(alert, now):
    # Opening the alert is enough to stop reminders and the call list.
    if alert["audience"] != "farmer" or alert.get("opened_at"):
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
        "ConditionExpression": "#status = :before AND attribute_not_exists(opened_at)" if not clear
                               else "#status = :before",
        "UpdateExpression": "SET " + ", ".join(f"#{k} = :{k}" for k in fields),
        "ExpressionAttributeNames": names,
        "ExpressionAttributeValues": {**values, ":before": alert["status"]},
    }}]
