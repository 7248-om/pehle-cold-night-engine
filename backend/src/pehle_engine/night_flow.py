"""One farm, one frost night: the 21:00 field check and the states it moves through.

Pure functions. The replay clock supplies the time and stores what these return.
"""
from datetime import timedelta
from fractions import Fraction

from .fields import load_field_fixture
from .frost_window import agreement, field_temperature, frost_windows, interpolate_hourly
from .hindi import farm_alert_en, farm_alert_hi
from .models import Field, HourlyForecast
from .timing import timestamp

# In the order a night moves through them. Later stages append to this list.
STATES = ("forecast_ready", "no_alert", "alert_sent", "alert_opened")
REVIEW_MINUTES = 120  # Demo placeholder: time to read and plan before the first frost hour.
STALE_MINUTES = 180


def check_fields(fields, rules, pooling, models):
    """Score every field against its own crop threshold for one stored forecast."""
    series = [interpolate_hourly([HourlyForecast(**h) for h in rows]) for rows in models.values()]
    times = [timestamp(h.hour) for h in series[0]]
    if any([timestamp(h.hour) for h in s] != times for s in series):
        raise ValueError("Model hours differ")
    hours = [int((t - times[0]).total_seconds() // 3600) for t in times]
    rows = []
    for field in sorted(fields, key=lambda f: f.field_id):
        rule = rules[field.crop, field.stage]
        limit, exposure = rule["damage_threshold_c"], rule.get("minimum_exposure_hours", 1)
        curves = [[field_temperature(h, field, pooling)["field_c"] for h in s] for s in series]
        _, score, _ = agreement(curves, hours, limit, exposure, False)
        windows = [w for c in curves for w in frost_windows(hours, c, limit, 0, exposure)]
        cutoff = Fraction(str(rule["cost_weight"])) / Fraction(str(rule["loss_weight"]))
        rows.append({
            "field_id": field.field_id, "crop": field.crop, "score_pm": score,
            "models_met": round(score * len(curves) / 1000), "model_count": len(curves),
            "threshold_c": limit, "threshold_is_placeholder": rule["is_demo_placeholder"],
            "at_risk": Fraction(score, 1000) > cutoff,
            "first_frost": times[hours.index(min(w.first for w in windows))].isoformat() if windows else None,
        })
    return rows


def build_alert(rows, at, alert_id):
    """The farm's single alert, or None when no field is at risk."""
    risky = [r for r in rows if r["at_risk"]]
    if not risky:
        return None
    first = min(timestamp(r["first_frost"]) for r in risky)
    review = first - timedelta(minutes=REVIEW_MINUTES)
    # With under two hours left, the first frost hour is the deadline. Once it has come, there is none.
    action_by = review if review > at else first if first > at else None
    crops = list(dict.fromkeys(r["crop"] for r in risky))
    return {"alert_id": alert_id, "sent_at": at.isoformat(),
            "action_by": action_by.isoformat() if action_by else None,
            "text_hi": farm_alert_hi(crops, action_by), "text_en": farm_alert_en(crops, action_by),
            "fields_at_risk": [{k: r[k] for k in ("field_id", "crop", "score_pm", "models_met", "model_count",
                                                  "threshold_c", "threshold_is_placeholder")} for r in risky]}


def record_check(night, rows, at, alert_id):
    """Add one capture's check. The first capture with a field at risk creates the alert, once."""
    stamp = at.isoformat()
    night = {**night, "checks": [*night.get("checks", []), {"at": stamp, "fields": rows}],
             "times": {"forecast_ready": stamp, **night.get("times", {})},
             "revision": night.get("revision", 0) + 1}
    if not night.get("alert"):
        alert = build_alert(rows, at, alert_id)
        night["alert"] = alert
        night["times"].setdefault("alert_sent" if alert else "no_alert", stamp)
    return night


def state_at(night, now):
    reached = [(timestamp(t), STATES.index(s), s) for s, t in night["times"].items() if timestamp(t) <= now]
    return max(reached)[2] if reached else None


def night_view(night, status_row, now, cursor, capture):
    """What the farmer sees at `now`. Going back shows only what had happened by then."""
    def seen(value):
        return value if value and timestamp(value) <= now else None

    check = [c for c in night["checks"] if timestamp(c["at"]) <= now][-1]
    fetched = timestamp(capture["fetched_at"])
    age = int((now - fetched).total_seconds() // 60)
    alert = night.get("alert")
    if alert and seen(alert["sent_at"]):
        alert = {**alert, "audio_url": None, "opened_at": seen(night["times"].get("alert_opened")),
                 "reminded_at": seen(status_row.get("reminded_at")),
                 # A newer forecast can lift the risk. The alert stays, and says so.
                 "risk_passed": not any(f["at_risk"] for f in check["fields"])}
    else:
        alert = None
    fixture = load_field_fixture()
    rules = {f.field_id: fixture["rules"][f.crop, f.stage] for f in fixture["fields"]}
    work = next((w for w in reversed(night.get("work", [])) if seen(w["at"])), {})
    if "plan_id" in work:
        work = {**work, "outdated": timestamp(work["forecast_fetched_at"]) != fetched}
    history = {}
    for w in night.get("work", []):
        if "plan_id" in w and seen(w["at"]) and w["plan_id"] not in history:
            history[w["plan_id"]] = {
                "plan_id": w["plan_id"], "at": w["at"], "forecast_fetched_at": w["forecast_fetched_at"],
                "conservative": w["conservative"], "benefit": w["benefit"], "outage": w.get("outage"),
                "tasks": [{k: t[k] for k in ("field_id", "action", "by", "stop")} for t in w["tasks"]]}
    return {"farm_id": night["farm_id"], "night": night["night"], "state": state_at(night, now),
            **work,
            "plan_history": list(history.values()),
            "revision": night["revision"], "now": now.isoformat(), "read_only": now < cursor, "simulated": True,
            "forecast": {"fetched_at": fetched.isoformat(), "age_minutes": age,
                         "stale": age > STALE_MINUTES, "source": capture["source"]},
            "fields": [{**{k: f[k] for k in ("field_id", "crop", "at_risk", "models_met", "model_count",
                                             "threshold_c", "threshold_is_placeholder")},
                        "source": rules[f["field_id"]]["source"],
                        "exposure": rules[f["field_id"]].get("minimum_exposure_hours", 1)}
                       for f in check["fields"]],
            "alert": alert}


def field_from_row(row):
    return Field(**{k: tuple(v) if k == "allowed_actions" else v for k, v in row.items()
                    if k in Field.__dataclass_fields__})
