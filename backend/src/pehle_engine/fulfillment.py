"""Shared dispatch transitions for the local DynamoDB and lightweight stores."""
import re
from .storage import token, utc


class StaleDispatch(Exception):
    pass


def history(rows):
    return [{k: v for k, v in row.items() if k not in ("pk", "sk")}
            for row in rows if row["event"] in ("claimed", "donated", "reassigned", "picked_up", "delivered",
                                                "verified", "approval_required", "plan_approved")]


AWAITING = "awaiting_approval"


def awaiting_approval(record):
    """True while the coordinator has asked to approve the pickup plan and has not yet (T6.5)."""
    return bool(record) and record.get("status") == AWAITING


def approval_gate(run, get, role, actor, action, at):
    """Optional gate, off by default: 'hold' stops new claims once; 'approve' reopens them once."""
    if role != "coordinator":
        raise PermissionError("Only the coordinator can hold or approve the pickup plan.")
    key = run.key("APPROVAL")
    old = get(key)
    if action == "hold":
        if old:
            raise StaleDispatch("Approval was already switched on for this night. Refresh dispatch.")
        record, expected, event = dict(key, status=AWAITING, held_by=actor, held_at=utc(at)), None, "approval_required"
    else:
        if not awaiting_approval(old):
            raise StaleDispatch("Nothing is waiting for approval. Refresh dispatch.")
        record = {**old, "status": "approved", "approved_by": actor, "approved_at": utc(at)}
        expected, event = {"status": AWAITING}, "plan_approved"
    audit = run.item("AUDIT", dict(timestamp=utc(at), event_id=f"{event}.plan", event=event,
                                   actor=actor, entity_id="plan", revision=0))
    return [(record, expected), (audit, None)]


def transition(run, get, shelters, role, actor, body, at):
    """Return (new record, expected old fields) pairs for one atomic commit."""
    action = body.get("action")
    if action in ("hold", "approve"):
        return approval_gate(run, get, role, actor, action, at)
    if action not in ("donate", "reassign", "pickup", "deliver", "verify"):
        raise ValueError("Unknown dispatch action")
    # verify: the coordinator records that the destination shelter reported receiving the bundle.
    coordinator = action in ("donate", "reassign", "verify")
    if role != ("coordinator" if coordinator else "volunteer"):
        raise PermissionError("This role cannot perform that action.")
    bid = token(body.get("bundle_id"))
    key = run.key("BUNDLE", bundle_id=bid)
    old = get(key)
    changes = []
    details = {}
    if action == "donate":
        if not re.fullmatch(r"D[1-9][0-9]{0,7}", bid):
            raise ValueError("Invalid donation identifier")
        if old:
            raise StaleDispatch("Donation already recorded. Refresh dispatch.")
        qty = body.get("quantity")
        if type(qty) is not int or not 1 <= qty <= 999:
            raise ValueError("Enter 1–999 whole blankets.")
        point = token(body.get("point_id"))
        bundle = dict(key, bundle_id=bid, point_id=point, quantity=qty, item_type="blanket",
                      size="adult", status="available", destination_zone_id=token(body.get("destination_zone_id")))
        stock = get(run.key("STOCK", **bundle))
        if not stock or not get(run.key("POINT", point_id=point)):
            raise ValueError("Unknown collection point")
        changes.append(({**stock, "quantity": stock["quantity"] + qty}, {"quantity": stock["quantity"]}))
        expected = None
        event = "donated"
    else:
        required = {"deliver": "picked_up", "verify": "delivered"}.get(action, "claimed")
        if not old or old["status"] != required:
            raise StaleDispatch("Bundle state changed. Refresh dispatch.")
        if type(body.get("revision")) is not int or body["revision"] != old.get("revision", 0):
            raise StaleDispatch("Assignment changed. Refresh dispatch.")
        expected = {k: old.get(k) for k in ("status", "revision", "volunteer_id")}
        bundle = dict(old)
        if action == "verify":
            bundle["status"] = event = "verified"
        elif coordinator:
            target = token(body.get("volunteer_id"))
            zone = token(body.get("destination_zone_id"))
            if not get(run.key("VOLUNTEER", volunteer_id=target)):
                raise ValueError("Unknown volunteer")
            if target == old["volunteer_id"] and zone == old["destination_zone_id"]:
                raise ValueError("Change the volunteer or destination.")
            details.update(previous_volunteer=old["volunteer_id"], previous_zone=old["destination_zone_id"])
            bundle.update(volunteer_id=target, destination_zone_id=zone, reassigned=True)
            event = "reassigned"
        else:
            if actor != old["volunteer_id"]:
                raise PermissionError("Only the assigned volunteer can do that.")
            event = "picked_up" if action == "pickup" else "delivered"
            bundle["status"] = event
        details["volunteer_id"] = bundle["volunteer_id"]

    shelter = next((s for s in shelters if s["zone_id"] == bundle["destination_zone_id"]), None)
    if not shelter:
        raise ValueError("Destination needs a shelter")
    if action == "verify":
        details["shelter_id"] = shelter["shelter_id"]
    if action == "deliver":
        available = shelter["blankets_available"]
        changes.append(({**shelter, "blankets_available": available + bundle["quantity"]},
                        {"blankets_available": available}))
    revision = int(bundle.get("revision", 0)) + 1
    bundle["revision"] = revision
    audit = run.item("AUDIT", dict(timestamp=utc(at), event_id=f"{event}.{bid}.{revision}",
        event=event, actor=actor, entity_id=bid, revision=revision, quantity=bundle["quantity"],
        point_id=bundle["point_id"], destination_zone_id=bundle["destination_zone_id"], **details))
    return changes + [(bundle, expected), (audit, None)]


def conditional_put(record, expected):
    put = {"Item": record, "ConditionExpression": "attribute_not_exists(pk)"}
    if expected:
        put["ExpressionAttributeNames"] = {"#" + k: k for k in expected}
        put["ExpressionAttributeValues"] = {":" + k: v for k, v in expected.items() if v is not None}
        put["ConditionExpression"] = " AND ".join(
            f"attribute_not_exists(#{k})" if v is None else f"#{k} = :{k}" for k, v in expected.items())
    return {"Put": put}


def claim_open(meta, bundle):
    """Use the server clock and destination, independent of the selected farmer."""
    from .forecast_alerts import PRACTICE
    if meta["scenario"] == PRACTICE:
        return True
    from lambdas.evaluate_night import handler
    result = handler({"scenario": PRACTICE, "as_of": meta["as_of"],
                      "zone_id": bundle["destination_zone_id"]})
    return any(d["audience"] == "volunteer" and d["timing_state"] == "OPEN"
               for d in result.get("decisions", []))
