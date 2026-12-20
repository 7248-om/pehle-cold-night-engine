"""Read-only "what if" views of one live farm, from the same engine calls as the demo's My field screen.

Nothing here is saved, changes a plan or sends an alert. Staff who can see the farm can open it too.
"""
from datetime import datetime, timedelta

from pehle_engine.farm_options import compare
from pehle_engine.field_plan import build_field_plan
from pehle_engine.multi_night import MAX_NIGHTS, compare_nights
from pehle_engine.timing import timestamp

from .night import ASSUMPTIONS, fixture_for, named, night_key

COMPARE_NOTES = ["Estimated benefit before diesel is agreement-weighted and excludes diesel, shown separately.",
                 *ASSUMPTIONS[2:]]
NIGHT_NOTES = ["Each night is planned independently with its own resource pool.",
               "Missing forecast dates are shown explicitly rather than filled with guesses.", *ASSUMPTIONS[2:]]


def whole(query, key, high):
    from .api import bad
    value = query.get(key)
    if value is None:
        return None
    if not value.isascii() or not value.isdigit() or len(value) > 2 or int(value) > high:
        bad(f"{key} must be a whole number from 0 to {high}.")
    return int(value)


def read(api, farm, view, query):
    from .api import LiveProblem, bad
    allowed = {"plan": {"conservative"}, "compare": {"target", "pump_down"}, "nights": {"conservative", "nights"}}
    if view not in allowed:
        raise LiveProblem(404, "NOT_FOUND", "Unknown route.")
    if set(query) - allowed[view] - {"crew_hours", "pump_hours"}:
        bad("Unknown what-if option.")
    safe = query.get("conservative", "false")
    if safe not in ("true", "false"):
        bad("conservative must be true or false.")
    hours = {k: whole(query, k, 24) for k in ("crew_hours", "pump_hours")}
    hours = {k: v for k, v in hours.items() if v is not None}
    now = api.now()
    names = {f["field_id"]: f["name"] for f in farm["fields"]}
    fixture = fixture_for(farm, api.rules())
    if view == "nights":
        # Tonight and the three nights before it, unless the farmer picked some of them.
        tonight = datetime.fromisoformat(night_key(now)).date()
        choices = [(tonight - timedelta(days=d)).isoformat() for d in range(MAX_NIGHTS)]
        picked = query["nights"].split(",") if query.get("nights") else choices[:2]
        if set(picked) - set(choices):
            bad("Choose tonight or one of the three nights before it.")
        stored = {n: api.captures(farm["zone_id"], n) for n in picked}
        # Before 9:15 PM the comparison still uses what is known now for tonight.
        stored = {n: [c for c in caps if timestamp(c["fetched_at"]) <= now] for n, caps in stored.items()}
        data = compare_nights(fixture, stored, picked, hours, safe == "true")
        for night in data["nights"]:
            night["simulated"] = night["status"] == "ok" and night["source"] != "Open-Meteo"
            night["skipped"] = [named(s, names) for s in night["skipped"]]
        return {**data, "simulated": any(n["simulated"] for n in data["nights"]), "choices": choices,
                "assumptions": NIGHT_NOTES}
    caps = [c for c in api.captures(farm["zone_id"], night_key(now)) if timestamp(c["fetched_at"]) <= now]
    if not caps:
        return {"status": "no_forecast", "as_of": now.isoformat()}
    simulated = max(caps, key=lambda c: timestamp(c["fetched_at"]))["source"] != "Open-Meteo"
    if view == "compare":
        data = compare(fixture, caps, now.isoformat(), hours, whole(query, "target", len(farm["fields"])),
                       query.get("pump_down"))
        return {**data, "simulated": simulated, "skipped": [named(s, names) for s in data["skipped"]],
                "assumptions": COMPARE_NOTES}
    data = build_field_plan(fixture, caps, now.isoformat(), safe == "true", hours)
    plan = {**data["plan"], "skipped": [named(s, names) for s in data["plan"]["skipped"]]}
    return {**data, "simulated": simulated, "plan": plan, "assumptions": ASSUMPTIONS,
            "fields": [{**f, "name": names[f["field_id"]]} for f in data["fields"]]}
