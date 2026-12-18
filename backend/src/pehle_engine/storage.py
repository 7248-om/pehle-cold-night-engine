"""Run-scoped keys and DynamoDB resource queries. No network calls on import."""

import re
from dataclasses import dataclass
from datetime import datetime, timezone

# Keys follow the API's opaque IDs. Never interpolate raw composite keys.
ENTITIES = {
    "FARMER": ("farmer_id",),
    "VOLUNTEER": ("volunteer_id",),
    "COORDINATOR": ("coordinator_id",),
    "CROP": ("crop", "stage"),
    "ZONE": ("zone_id",),
    "SHELTER": ("shelter_id",),
    "POINT": ("point_id",),
    "STOCK": ("point_id", "item_type", "size"),
    "BUNDLE": ("bundle_id",),
    "CLAIM": ("bundle_id",),
    "ALERT": ("alert_id",),
    "CONFIRM": ("alert_id",),
    "HISTORY": ("night", "farmer_id"),
    "ONCE": ("night", "zone_id", "audience", "recipient_id"),
    "FORECAST": ("zone_id", "fetched_at"),
    "DECISION": ("zone_id", "crop", "stage", "fetched_at"),
    "PLAN": ("fetched_at",),
    "APPROVAL": (),
    "AUDIT": ("timestamp", "event_id"),
}


def token(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,128}", value):
        raise ValueError("Expected a nonempty ID without delimiters")
    return value


def utc(value):
    stamp = datetime.fromisoformat(value)
    if stamp.utcoffset() is None:
        raise ValueError("A timestamp needs a UTC offset")
    return stamp.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def request_key(coordinator_id, request_id):
    return {"pk": "OWNER#" + token(coordinator_id), "sk": "REQUEST#" + token(request_id)}


@dataclass(frozen=True)
class Run:
    run_id: str

    def __post_init__(self):
        token(self.run_id)

    @property
    def pk(self):
        return "RUN#" + self.run_id

    @property
    def meta(self):
        return {"pk": self.pk, "sk": "META"}

    def key(self, kind, **fields):
        parts = [kind]
        for name in ENTITIES[kind]:
            value = fields[name]
            parts.append(utc(value) if name in ("timestamp", "fetched_at") else token(value))
        return {"pk": self.pk, "sk": "#".join(parts)}

    def item(self, kind, record):
        if "pk" in record or "sk" in record:
            raise ValueError("Storage keys are assigned by the server")
        return {**record, **self.key(kind, **record)}

    def collection(self, kind):
        if kind not in ENTITIES:
            raise ValueError("Unknown collection")
        return {
            "KeyConditionExpression": "pk = :pk AND begins_with(sk, :prefix)",
            "ExpressionAttributeValues": {":pk": self.pk, ":prefix": kind + "#"},
            "ConsistentRead": True,
        }

    def latest(self, kind, as_of, **scope):
        """Newest forecast, crop decision or plan available at the requested time."""
        if kind not in ("FORECAST", "DECISION", "PLAN"):
            raise ValueError("Expected a versioned forecast, decision or plan")
        end = self.key(kind, fetched_at=as_of, **scope)["sk"]
        return {
            "KeyConditionExpression": "pk = :pk AND sk BETWEEN :start AND :end",
            "ExpressionAttributeValues": {
                ":pk": self.pk, ":start": end.rsplit("#", 1)[0] + "#", ":end": end,
            },
            "ScanIndexForward": False, "Limit": 1, "ConsistentRead": True,
        }
