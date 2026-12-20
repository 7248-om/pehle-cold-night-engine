"""Live forecast fetch and tonight's check for one stored farm, using the unchanged engine.

The crop damage thresholds come from crops.json with their sources. Field cooling, protection
effectiveness and default costs still come from the labelled placeholders in fields.demo.json:
results say so in `assumptions` until someone qualified reviews them.
"""

import json
import re
from datetime import datetime, timedelta, timezone
from urllib.request import Request, urlopen

from pehle_engine.field_plan import build_field_plan
from pehle_engine.fields import DATA
from pehle_engine.forecast import IST, forecast_url, night_hours, normalize
from pehle_engine.models import ActionProfile, Field, ResourceInventory
from pehle_engine.timing import timestamp

BASE = "https://api.open-meteo.com/v1/forecast"
POSITIONS = {"low": 1.0, "middle": 0.4, "high": 0.0}
STALE_HOURS = 12
REFRESH_GAP_MIN = 10
ASSUMPTIONS = [
    "Forecast: Open-Meteo GFS and ICON for this zone's point, 9 PM–5 AM. Forecasts can change.",
    "Crop damage thresholds come from cited sources; admins can update them, and every change is versioned.",
    "Field cooling, protection effectiveness and default costs are placeholders, not yet reviewed by an agronomist.",
    "Model agreement is not a probability."]


def crop_rules():
    rows = json.loads((DATA / "crops.json").read_text(encoding="utf-8"))["crops"]
    return {(r["crop"], r["stage"]): r for r in rows}


def _defaults():
    return json.loads((DATA / "fields.demo.json").read_text(encoding="utf-8"))


def default_costs(area_acres):
    """Per-acre placeholder costs from the demo farm's low field, scaled by area."""
    base = {"irrigate": (400, 2), "cover": (1500, 4)}
    return {action: {"cost_inr": max(1, round(cost * area_acres)), "crew_h": max(1, round(crew * area_acres))}
            for action, (cost, crew) in base.items()}


def named(entry, names):
    """The engine's bilingual reason, with the farmer's own field name and no mention of a simulation."""
    key = re.escape(entry["field_id"])
    name = names.get(entry["field_id"]) or entry["field_id"]
    english = re.sub(rf"\b[Ff]ield {key}\b", lambda _: name, entry["text_en"])
    hindi = re.sub(rf"खेत {key}(?![A-Za-z0-9])", lambda _: name, entry["text_hi"])
    return {**entry, "name": name, "text_en": english.replace("in this simulation", "in this forecast"),
            "text_hi": hindi.replace("इस अभ्यास में", "इस पूर्वानुमान में")}


def evidence(row, rule, models, name):
    """What tonight's forecast says about one field, kept with a saved plan for the morning record."""
    return {"field_id": row["field_id"], "name": name, "crop": row["crop"], "position": row["position"],
            "threshold_c": row["t_crit_c"], "threshold_is_placeholder": row["t_crit_is_placeholder"],
            "models_met": round(row["score_pm"] * models / 1000), "model_count": models,
            "exposure": rule.get("minimum_exposure_hours", 1), "source": rule.get("source")}


def night_key(now):
    return night_hours(now)[0].date().isoformat()


def fetch_forecast(zone, now, fetcher=None):
    """Fetch tonight's 21:00–05:00 hours for one zone. Raises on any provider or shape problem."""
    hours = night_hours(now)
    url = forecast_url(BASE, hours, lat=zone["lat"], lon=zone["lon"])
    if fetcher is None:
        def fetcher(u):
            with urlopen(Request(u, headers={"User-Agent": "pehle-live"}), timeout=10) as response:
                return json.load(response)
    raw = fetcher(url)
    fetched = now.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    snapshot = normalize(raw, hours, fetched, url)
    snapshot.update(zone_id=zone["zone_id"], zone_name=zone["name"], lat=zone["lat"], lon=zone["lon"],
                    night=night_key(now))
    if getattr(fetcher, "synthetic", False):
        snapshot["source"] = getattr(fetcher, "label", "Synthetic test forecast")
    return snapshot


def fixture_for(farm, rules=None):
    """The engine's fixture shape, built from a stored farm instead of the demo file."""
    demo = _defaults()
    rules = rules or crop_rules()
    profiles = {row["action"]: ActionProfile(**row) for row in demo["actions"]}
    fields = []
    for row in farm["fields"]:
        fields.append(Field(
            field_id=row["field_id"], farm_id=farm["farm_id"], crop=row["crop"], stage=row["stage"],
            position=row["position"], depression=POSITIONS[row["position"]], area_acres=row["area_acres"],
            value_inr=row["value_inr"], allowed_actions=("irrigate", "cover"),
            action_costs=row["action_costs"], placeholder=True))
    return {"farm": {"farm_id": farm["farm_id"], "farmer_id": farm["owner_id"], "zone_id": farm["zone_id"]},
            "pooling": demo["pooling"], "night": demo["night"],
            "resources": ResourceInventory(**farm["resources"]),
            "fuel_price_inr_per_l": demo["fuel_price_inr_per_l"],
            "actions": profiles, "rules": rules, "fields": tuple(sorted(fields, key=lambda f: f.field_id))}


def tonight(farm, captures, now, rules=None):
    """Summarise tonight for one farm. `captures` are this zone's snapshots for this night."""
    names = {f["field_id"]: f.get("name") or f["field_id"] for f in farm["fields"]}
    base = {"farm_id": farm["farm_id"], "night": night_key(now), "as_of": now.isoformat(),
            "simulated": False}
    if not farm["fields"]:
        return {**base, "status": "no_fields"}
    usable = [c for c in captures if timestamp(c["fetched_at"]) <= now]
    if not usable:
        return {**base, "status": "no_forecast"}
    fixture = fixture_for(farm, rules)
    plan = build_field_plan(fixture, usable, now.isoformat())
    latest = max(usable, key=lambda c: timestamp(c["fetched_at"]))
    base["simulated"] = latest.get("source") != "Open-Meteo"
    base["forecast_source"] = latest.get("source")
    fetched = timestamp(plan["forecast_fetched_at"])
    age_h = (now - fetched).total_seconds() / 3600
    fields, timing = [], {}
    for row in plan["fields"]:
        timing[row["field_id"]] = row
        lows = [h["field_c"] for h in row["hourly"]]
        fields.append({
            **evidence(row, fixture["rules"][row["crop"], row["stage"]], len(latest["models"]), names.get(row["field_id"])),
            "stage": row["stage"], "agreement": row["score_text"],
            "cover_by": row.get("cover_by"), "run": row["run"] and {k: row["run"][k] for k in ("start", "stop")},
            "lowest_field_c": round(min(lows), 1) if lows else None,
            "frost_windows": row["windows"], "at_risk": bool(row["windows"]),
            # Hour by hour for the night scene: the planner's own estimate, before any protection.
            "hourly": [{"hour": h["hour"], "field_c": round(h["field_c"], 2), "interpolated": h["interpolated"]} for h in row["hourly"]]})
    chosen = plan["plan"].get("chosen", [])
    costs = {f["field_id"]: f["action_costs"] for f in farm["fields"]}
    tasks = []
    for c in chosen:
        row = timing[c["field_id"]]
        when = ({"start": row["run"]["start"], "stop": row["run"]["stop"]} if c["action"] == "irrigate"
                else {"by": row.get("cover_by")})
        tasks.append({"field_id": c["field_id"], "name": names.get(c["field_id"]), "action": c["action"],
                      "crew_h": c["crew_h"], "pump_h": c["pump_h"],
                      "cost_inr": costs[c["field_id"]][c["action"]]["cost_inr"],
                      "benefit_inr": c["benefit_inr"], **when})
    reasons = {"no_window": "No frost hours in tonight's forecast.",
               "too_late": "The time to start has passed.",
               "negative_benefit": "Estimated benefit does not exceed the cost.",
               "action_not_allowed": "No eligible action.",
               "no_resources": "Not enough people or pump hours left for this field."}
    skipped = [{**named(s, names), "why": reasons.get(s["reason"], s["why"])} for s in plan["plan"].get("skipped", [])]
    return {**base, "status": "ok", "forecast_fetched_at": fetched.isoformat(),
            "forecast_age_h": round(age_h, 1), "stale": age_h >= STALE_HOURS,
            "at_risk": any(f["at_risk"] for f in fields), "fields": fields, "tasks": tasks,
            "action_cost_inr": sum(t["cost_inr"] for t in tasks),
            "skipped": skipped,
            "resources": plan["plan"]["resources"],
            "assumptions": ASSUMPTIONS}


def ist_now():
    return datetime.now(IST)


def refresh_due(captures, now):
    if not captures:
        return True
    latest = max(timestamp(c["fetched_at"]) for c in captures)
    return now - latest >= timedelta(minutes=REFRESH_GAP_MIN)
