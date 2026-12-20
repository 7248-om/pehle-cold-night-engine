"""Owner's nightly work log. Comparisons never update the farm or send alerts."""
import hashlib
import json
from datetime import datetime, timedelta

from pehle_engine.field_plan import prepare
from pehle_engine.farm_options import budget_plan
from pehle_engine.timing import timestamp
from pehle_engine.triage import solve_exact, solve_greedy
from .night import fixture_for, night_key, STALE_HOURS


def limits(body, farm, done, night, rate):
    from .api import bad, number, only
    only(body, ("crew_hours", "pump_hours", "target", "people", "diesel_l", "cloth_fields", "outage"))
    values = {**farm["resources"], "people": 1, **body}
    totals = {k: number(values, k, 0, 24, whole=True) for k in ("crew_hours", "pump_hours")}
    left = {"crew_hours": totals["crew_hours"] - sum(t["crew_h"] for t in done),
            "pump_hours": totals["pump_hours"] - sum(t["pump_h"] for t in done)}
    if min(left.values()) < 0:
        bad("Allow for the hours already used.")
    available = {"people": number(values, "people", 1, 24, whole=True)}
    for key, used in (("diesel_l", sum(t["pump_h"] for t in done) * rate),
                      ("cloth_fields", sum(t["action"] == "cover" for t in done))):
        available[key] = None
        if key in values:
            available[key] = number(values, key, 0, 1000, whole=True) - used
            if available[key] < 0:
                bad("Allow for supplies already used.")
    goal = None
    if "target" in values:
        goal = max(0, number(values, "target", 0, len(farm["fields"]), whole=True) - len(done))
    start = datetime.fromisoformat(night + "T21:00:00+05:30")
    def at(offset):
        return (start + timedelta(hours=offset)).isoformat()
    windows = [(0, 10)]
    if "outage" in values:
        outage = values["outage"]
        only(outage, ("start", "end"), ("start", "end"))
        a = number(outage, "start", 0, 9, whole=True)
        b = number(outage, "end", a + 1, 10, whole=True)
        windows = [(0, a), (b, 10)]
    available["pump"] = [{"from": at(a), "to": at(b)} for a, b in windows if a < b]
    return values, left, available, goal


def compare(farm, capture, now, rules, settings, saved):
    fixture = fixture_for(farm, rules)
    rate = fixture["actions"]["irrigate"].rate_l_per_h
    price = fixture["fuel_price_inr_per_l"]
    done = [t for t in saved.get("tasks", []) if t.get("done_at")]
    jobs = {t["field_id"] for t in done}
    values, left, available, goal = limits(settings, farm, done, night_key(now), rate)
    names = {f["field_id"]: f["name"] for f in farm["fields"]}
    if any(names.get(t["field_id"]) != t["name"] for t in done):
        raise ValueError("A completed field changed. Keep the saved record for this night.")
    fields = [f for f in fixture["fields"] if f.field_id not in jobs]
    reserved = [(t["start"], t["stop"]) for t in done if t["pump_h"]]

    def inputs(safe):
        return prepare(fixture, [capture], now.isoformat(), safe, left, available, blocked=reserved)

    def solve(p):
        return solve_exact(fields, p["options"], p["resources"], p["feasible"]).chosen

    def summary(p, choices):
        if choices is None:
            return None
        rows = {r["field_id"]: r for r in p["rows"]}
        tasks = list(done)
        for option in choices:
            key = option.field_id
            row = rows[key]
            timing = ({"start": row["run"]["start"], "stop": row["run"]["stop"]}
                      if option.pump_h else {"by": row["cover_by"]})
            field = next(f for f in fields if f.field_id == key)
            tasks.append({**vars(option), **timing, "name": names[key],
                          "cost_inr": field.action_costs[option.action]["cost_inr"]})
        tasks.sort(key=lambda t: t.get("by") or t["start"])
        pump = sum(t["pump_h"] for t in tasks)
        return {"tasks": tasks, "crew_h": sum(t["crew_h"] for t in tasks), "pump_h": pump,
                "fuel_l": pump * rate, "fuel_inr": pump * rate * price,
                "cost_inr": sum(t["cost_inr"] for t in tasks),
                "benefit_inr": sum(t["benefit_inr"] for t in tasks)}

    normal, safe = inputs(False), inputs(True)
    best = solve(normal)
    if goal is None:
        goal = len(best)
    args = fields, normal["options"], normal["resources"], normal["feasible"]
    plans = {"recommended": summary(normal, best),
             "budget": summary(normal, budget_plan(*args, goal, price, rate)),
             "conservative": summary(safe, solve(safe)),
             "greedy": summary(normal, solve_greedy(*args)["chosen"]),
             "no_more_work": summary(normal, [])}
    result = {"plans": plans, "limits": values, "target": goal + len(done),
              "farm_revision": farm["revision"], "forecast": capture["fetched_at"],
              "revision": saved.get("revision", 0), "source": capture["source"],
              "night": night_key(now), "simulated": capture["source"] != "Open-Meteo"}
    result["preview"] = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result


def route(api, method, rest, user, farm, body):
    from .api import LiveProblem, bad, forbid, number, only, text
    if farm["owner_id"] != user["user_id"] or farm["status"] != "active":
        forbid()
    kind = "WORK#" + user["user_id"]
    prefix = farm["farm_id"] + "#"
    now = api.now()
    night = night_key(now)
    if not rest and method == "GET":
        rows = api.store.query("LIVE#" + kind, prefix)
        return 200, {"records": [api.public(r) for r in reversed(rows[-14:])]}
    if method != "POST" or len(rest) != 1:
        bad("Unknown work request.")
    op = rest[0]
    if op in ("preview", "save"):
        only(body, ("limits", "strategy", "preview"), ("limits",))
        caps = [c for c in api.captures(farm["zone_id"], night) if timestamp(c["fetched_at"]) <= now]
        cap = max(caps, key=lambda c: timestamp(c["fetched_at"]), default=None)
        if not cap or now - timestamp(cap["fetched_at"]) >= timedelta(hours=STALE_HOURS):
            raise LiveProblem(409, "NO_FORECAST", "Refresh the forecast before planning.")
        key = prefix + night + ("#live" if cap["source"] == "Open-Meteo" else "#practice")
        saved = api.store.get("LIVE#" + kind, key) or {}
        result = compare(farm, cap, now, api.rules(), body["limits"], saved)
        if op == "preview":
            return 200, result
        if body.get("preview") != result["preview"]:
            raise LiveProblem(409, "STALE_PREVIEW", "The plan changed. Compare again before saving.")
        strategy = text(body, "strategy")
        plan = result["plans"].get(strategy)
        if not plan:
            bad("Choose a feasible plan.")
        rev = result["revision"]
        record = {**plan, "strategy": strategy, "key": key, "farm_id": farm["farm_id"],
                  "saved_at": api.stamp(), "fields": [{"field_id": f["field_id"], "name": f["name"]}
                                                     for f in farm["fields"]],
                  **{k: result[k] for k in ("night", "forecast", "source", "simulated", "limits", "farm_revision")}}
    elif op in ("complete", "observe"):
        only(body, ("key", "revision", "field_id", "field_ids", "observations"), ("key", "revision"))
        key = text(body, "key")
        if not key.startswith(prefix):
            forbid()
        record = api.one(kind, key)
        rev = number(body, "revision", 1, 1000000, whole=True)
        if op == "complete":
            ids = body.get("field_ids", [body.get("field_id")])
            open_tasks = {t["field_id"]: t for t in record["tasks"] if not t.get("done_at")}
            if not isinstance(ids, list) or not 1 <= len(ids) <= 10 or any(
                    not isinstance(i, str) or i not in open_tasks for i in ids):
                bad("Choose unfinished tasks.")
            for i in ids:
                open_tasks[i]["done_at"] = api.stamp()
        else:
            if now < datetime.fromisoformat(record["night"] + "T06:00:00+05:30") + timedelta(days=1):
                bad("Morning observations open at 6 AM IST.")
            obs = body.get("observations")
            if not isinstance(obs, dict) or set(obs) != {f["field_id"] for f in record["fields"]} or any(
                    v not in ("clear", "changes", "unsure", "unseen") for v in obs.values()):
                bad("Choose an observation for each field.")
            record.update(observations=obs, observed_at=api.stamp())
    else:
        bad("Unknown work request.")
    saved = api.save(kind, key, record, rev)
    api.audit(user, "work." + op, farm["farm_id"], {"night": saved["night"]})
    return 200, {"record": api.public(saved)}
