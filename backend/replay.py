"""Offline clock adapter for Pehle's scheduled ingestion and evaluation handlers."""

import json
from decimal import Decimal

from lambdas import evaluate_night, ingest_forecast
from pehle_engine.escalation import updates
from pehle_engine.forecast_alerts import FORECAST, cleared, create_alerts, farmer_decision
from pehle_engine.forecast import night_hours
from pehle_engine.timing import timestamp, timed_decisions
from pehle_engine.transactions import transact_items


def native(value):
    """Convert DynamoDB number attributes back into ordinary JSON numbers."""
    def number(n):
        return int(n) if n.as_tuple().exponent == 0 else float(n)
    return json.loads(json.dumps(value, default=number))


def advance(demo, run, as_of, farmer_id="F07"):
    meta = demo.metadata(run)
    if meta["state"] != "READY":
        raise ValueError("Replay is closed")
    now = timestamp(as_of)
    cursor = timestamp(meta["as_of"])
    hours = night_hours(cursor)
    if not hours[0] <= now <= hours[-1]:
        raise ValueError("Choose a clock time within the synthetic forecast night")
    preview = now < cursor
    farmers = {row["farmer_id"]: row for row in demo.rows(run, "FARMER")}
    chosen = farmers[farmer_id]
    fields = ("zone_id", "crop", "stage")
    scopes = sorted({tuple(f[k] for k in fields) for f in farmers.values()})
    crops = native(list(demo.rows(run, "CROP")))
    policy = native(meta["policy"])
    captures = []
    for row in demo.rows(run, "FORECAST"):
        at = timestamp(row["fetched_at"])
        if row["zone_id"] != meta["forecast_zone_id"] or at > now:
            continue
        snapshot = demo.snapshot(run, row["fetched_at"])
        if timestamp(snapshot["fetched_at"]) != at:
            raise ValueError("Forecast capture time mismatch")
        event = ingest_forecast.handler({"as_of": at.isoformat()}, replay_snapshot=snapshot)
        captures.append((at, event, row["sha256"]))
    if not captures:
        raise ValueError("No eligible forecast capture")

    pending = []
    decisions = {}
    result = None
    for values in scopes:
        scope = dict(zip(fields, values))
        selected = all(chosen[k] == v for k, v in scope.items())
        if preview and not selected:
            continue
        history = []
        for at, event, digest in captures:
            if meta.get("evaluated") and at <= cursor:
                key = run.key("DECISION", **scope, fetched_at=at.isoformat())
                stored = demo.table.get_item(Key=key, ConsistentRead=True).get("Item")
                if not stored or stored["forecast_sha256"] != digest:
                    raise ValueError("Decision history is missing or mismatched")
                history.append((at, native(stored["result"])))
                continue
            scored = evaluate_night.handler({**event, **scope}, previous=history,
                                            crops=crops, policy=policy)
            if scored["status"] != "ok":
                raise ValueError("Forecast unavailable")
            history.append((at, scored))
            if not preview:
                record = run.item("DECISION", {
                    **scope, "fetched_at": at.isoformat(), "forecast_sha256": digest,
                    "result": json.loads(json.dumps(scored), parse_float=Decimal),
                })
                pending.append({"Put": {"Item": record, "ConditionExpression": "attribute_not_exists(pk)"}})
        current = timed_decisions(history, now)
        decisions[values] = farmer_decision(current)
        if selected:
            result = current

    if not preview and (pending or now > cursor):
        alerts = list(demo.rows(run, "ALERT"))
        if meta["scenario"] == FORECAST:
            pending.extend(create_alerts(run, farmers.values(), decisions,
                                         {a["farmer_id"] for a in alerts}, now, meta["night"]))
        for alert in alerts:
            pending.extend(updates(alert, now, cleared(alert, farmers, decisions)))
        # Commit every newly crossed capture and the cursor together, or neither.
        pending.append({"Update": {
            "Key": run.meta,
            "ConditionExpression": "#state = :ready AND revision = :old",
            "UpdateExpression": "SET as_of = :now, revision = :next, evaluated = :yes",
            "ExpressionAttributeNames": {"#state": "state"},
            "ExpressionAttributeValues": {":ready": "READY", ":old": meta["revision"],
                                          ":next": meta["revision"] + 1, ":yes": True,
                                          ":now": now.isoformat()},
        }})
        demo.client.transact_write_items(TransactItems=transact_items(demo.table.name, pending))
    result.update(run_id=run.run_id, farmer_id=farmer_id, as_of=now.isoformat(),
                  age_minutes=int((now - captures[-1][0]).total_seconds() // 60),
                  read_only=preview, cursor=(cursor if preview else now).isoformat())
    return native(result)
