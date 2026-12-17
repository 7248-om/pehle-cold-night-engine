"""One forecast-driven farmer alert per run, recipient and night."""
from .timing import timestamp
from .transactions import new_alert
from .escalation import changes

FORECAST = "community.forecast"
PRACTICE = "community.demo"
FIELDS = ("zone_id", "crop", "stage")


def scope(farmer):
    return tuple(farmer[k] for k in FIELDS)


def farmer_decision(result):
    return next(d for d in result["decisions"] if d["audience"] == "farmer")


def create_alerts(run, farmers, decisions, existing, now, night):
    """Return conditional puts. The caller guards the entire clock commit."""
    for farmer in farmers:
        actor = farmer["farmer_id"]
        decision = decisions[scope(farmer)]
        window = decision.get("action_window")
        if (actor in existing or not decision["should_alert"] or not window
                or decision["timing_state"] != "OPEN"):
            continue
        sent = timestamp(decision["first_crossing"])
        if not sent <= now < timestamp(window["end"]):
            continue
        alert = dict(alert_id="A" + actor[1:], farmer_id=actor, audience="farmer",
                     send_time=sent.isoformat(), action_by=window["end"], status="PENDING",
                     source="forecast")
        alert.update(changes(alert, now))
        # new_alert includes a run readiness check already enforced by the caller.
        for operation in new_alert(run, alert, night, farmer["zone_id"], actor):
            if "Put" in operation:
                yield operation


def cleared(alert, farmers, decisions):
    if alert.get("source") != "forecast" or alert["status"] in ("CONFIRMED", "CLEARED"):
        return False
    decision = decisions[scope(farmers[alert["farmer_id"]])]
    return decision["timing_state"] == "CLEARED"


def dashboard_counts(meta, total, confirmed, queue):
    if meta["scenario"] != FORECAST:
        return {"total": total}
    return {"total": confirmed + len(queue), "community_size": total, "forecast_driven": True}
