"""DynamoDB write plans. The caller supplies authenticated IDs and server time."""

from .storage import Run, utc


def _put(item):
    return {"Put": {"Item": item, "ConditionExpression": "attribute_not_exists(pk)"}}


def _update(key, update, condition, values, names=None):
    return {"Update": {
        "Key": key, "UpdateExpression": update, "ConditionExpression": condition,
        "ExpressionAttributeValues": values,
        "ExpressionAttributeNames": names or {"#field": "status"},
    }}


def _ready(run):
    return {"ConditionCheck": {
        "Key": run.meta, "ConditionExpression": "#state = :ready",
        "ExpressionAttributeNames": {"#state": "state"},
        "ExpressionAttributeValues": {":ready": "READY"},
    }}


def _audit(run, at, event, entity_id, actor):
    return _put(run.item("AUDIT", {
        "timestamp": utc(at), "event_id": f"{event}.{entity_id}",
        "event": event, "entity_id": entity_id, "actor": actor,
    }))


def new_alert(run: Run, alert, night, zone_id, recipient_id):
    """Reserve the logical alert independently of its public alert_id."""
    if alert["audience"] == "farmer" and alert["farmer_id"] != recipient_id:
        raise ValueError("Alert owner and deduplication recipient must match")
    guard = run.item("ONCE", {
        "night": night, "zone_id": zone_id, "audience": alert["audience"],
        "recipient_id": recipient_id, "alert_id": alert["alert_id"],
    })
    return [_ready(run), _put(guard), _put(run.item("ALERT", alert)),
            _audit(run, alert["send_time"], "alerted", alert["alert_id"], "engine")]


def confirm(run: Run, alert_id, farmer_id, at):
    record = {"alert_id": alert_id, "farmer_id": farmer_id, "confirmed_at": utc(at)}
    return [
        _ready(run),
        _update(run.key("ALERT", alert_id=alert_id),
                "SET #field = :done, confirmed_at = :at",
                "farmer_id = :actor AND #field IN (:pending, :reminded, :flagged)",
                {":actor": farmer_id, ":pending": "PENDING", ":reminded": "REMINDED",
                 ":flagged": "FLAGGED", ":done": "CONFIRMED", ":at": record["confirmed_at"]}),
        _put(run.item("CONFIRM", record)),
        _audit(run, at, "confirmed", alert_id, farmer_id),
    ]


def claim(run: Run, bundle, volunteer_id, at):
    """Use the persisted bundle, never a client-supplied quantity or stock key."""
    bundle_id = bundle["bundle_id"]
    qty = bundle["quantity"]
    if qty <= 0 or int(qty) != qty:
        raise ValueError("Bundle quantity must be a positive integer")
    record = {"bundle_id": bundle_id, "volunteer_id": volunteer_id,
              "status": "claimed", "claimed_at": utc(at)}
    return [
        _ready(run),
        _update(run.key("BUNDLE", bundle_id=bundle_id),
                "SET #field = :claimed, volunteer_id = :actor",
                "#field = :available AND #qty = :qty AND point_id = :point "
                "AND item_type = :item AND #size = :size AND destination_zone_id = :zone",
                {":claimed": "claimed", ":actor": volunteer_id, ":available": "available",
                 ":qty": qty, ":point": bundle["point_id"], ":item": bundle["item_type"],
                 ":size": bundle["size"], ":zone": bundle["destination_zone_id"]},
                {"#field": "status", "#size": "size", "#qty": "quantity"}),
        _update(run.key("STOCK", **bundle), "SET #field = #field - :qty",
                "#field >= :qty", {":qty": qty}, {"#field": "quantity"}),
        _put(run.item("CLAIM", record)),
        _audit(run, at, "claimed", bundle_id, volunteer_id),
    ]


def transact_items(table_name, plan):
    """Encode for a standalone boto3 DynamoDB client's transact_write_items."""
    from boto3.dynamodb.types import TypeSerializer

    serializer = TypeSerializer()
    items = []
    for action in plan:
        operation, params = next(iter(action.items()))
        encoded = {"TableName": table_name, **params}
        for field in ("Key", "Item", "ExpressionAttributeValues"):
            if field in params:
                encoded[field] = {k: serializer.serialize(v) for k, v in params[field].items()}
        items.append({operation: encoded})
    return items
