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


def farm_alert(run, night, zone_id, farmer_id, now):
    """Conditional puts for a farm's one alert, built from its own fields."""
    alert = dict(alert_id=night["alert"]["alert_id"], farmer_id=farmer_id, audience="farmer",
                 send_time=night["alert"]["sent_at"], action_by=night["alert"]["action_by"],
                 status="PENDING", source="forecast", farm_id=night["farm_id"])
    alert.update(changes(alert, now))
    return [op for op in new_alert(run, alert, night["night"], zone_id, farmer_id) if "Put" in op]


def cleared(alert, farmers, decisions):
    if alert.get("source") != "forecast" or alert["status"] in ("CONFIRMED", "CLEARED"):
        return False
    decision = decisions[scope(farmers[alert["farmer_id"]])]
    return decision["timing_state"] == "CLEARED"


def dashboard_counts(meta, total, confirmed, queue):
    if meta["scenario"] != FORECAST:
        return {"total": total}
    return {"total": confirmed + len(queue), "community_size": total, "forecast_driven": True}


EVENT_FIELDS = ("send_time", "reminded_at", "notified_at", "confirmed_at")


def alert_events(alerts, confirmations, farmers, zone_names):
    """Times each farmer alert was sent, reminded, flagged and confirmed, in IST.

    Shared by both API adapters. Missing steps stay None. Cleared alerts are left out.
    """
    confirmed = {c["alert_id"]: c["confirmed_at"] for c in confirmations if c.get("confirmed_at")}
    rows = []
    for alert in alerts:
        if alert.get("audience", "farmer") != "farmer" or alert["status"] == "CLEARED":
            continue
        farmer = farmers.get(alert["farmer_id"], {})
        times = {**{k: alert.get(k) for k in EVENT_FIELDS}, "confirmed_at":
                 alert.get("confirmed_at") or confirmed.get(alert["alert_id"])}
        rows.append({"alert_id": alert["alert_id"], "farmer_id": alert["farmer_id"],
                     "name": farmer.get("name", alert["farmer_id"]),
                     "zone": zone_names.get(farmer.get("zone_id"), farmer.get("zone_id", "")),
                     "status": alert["status"],
                     **{k: timestamp(v).isoformat() if v else None for k, v in times.items()}})
    return sorted(rows, key=lambda r: (r["send_time"] or "", r["farmer_id"]))


def not_alerted_farmers(farmers, alerts, evaluations, zone_names):
    """Farmers screened without an active alert, with crop rule and model counts."""
    farmer_alerts = [a for a in alerts if a.get("audience", "farmer") == "farmer"]
    alerted = {a["farmer_id"] for a in farmer_alerts if a["status"] != "CLEARED"}
    cleared_ids = {a["farmer_id"] for a in farmer_alerts if a["status"] == "CLEARED"}
    rows = []
    for farmer in sorted(farmers, key=lambda f: f["farmer_id"]):
        fid = farmer["farmer_id"]
        if fid in alerted:
            continue
        result = evaluations.get(scope(farmer))
        if not result:
            continue
        hourly = result["assessment"]["hourly"]
        model_count = len(hourly)
        models_met = sum(1 for series in hourly.values() if any(row["meets_rule"] for row in series))
        rule = result["crop_rule"]
        boundary_c = rule["damage_threshold_c"]
        hours = rule.get("minimum_exposure_hours") or 0
        threshold_pct = round(farmer_decision(result)["threshold"] * 100)
        if fid in cleared_ids:
            reason = "Updated forecast cleared this alert in this replay."
        elif models_met == 0:
            duration = f" for {hours}h" if hours else ""
            reason = f"0/{model_count} models met the {boundary_c:g}°C boundary{duration} in this replay."
        else:
            reason = (f"{models_met}/{model_count} models met {boundary_c:g}°C, "
                      f"below the {threshold_pct}% cutoff in this replay.")
        rows.append({
            "farmer_id": fid,
            "name": farmer.get("name", fid),
            "zone": zone_names.get(farmer.get("zone_id"), farmer.get("zone_id", "")),
            "crop": farmer["crop"],
            "stage": farmer["stage"],
            "boundary_c": boundary_c,
            "minimum_exposure_hours": hours,
            "models_met": models_met,
            "model_count": model_count,
            "reason": reason,
        })
    return rows
