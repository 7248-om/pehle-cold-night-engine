"""Owner's nightly work log. Comparisons never update the farm or send alerts."""
import hashlib
import json
from datetime import datetime, timedelta

from pehle_engine.explanations import explain_skipped
from pehle_engine.field_plan import prepare
from pehle_engine.farm_options import budget_plan
from pehle_engine.timing import timestamp
from pehle_engine.triage import TriagePlan, solve_exact, solve_greedy
from .night import evidence, fixture_for, named, night_key, STALE_HOURS

HISTORY = 10  # plans kept per night: the first one and the newest


def pump_hours_given(rows):
    """Whole-hour pump times, as ordered (start, end) hours after 9 PM."""
    from .api import bad, number, only
    if not isinstance(rows, list) or len(rows) > 10:
        bad("Give up to ten pump times.")
    windows, last = [], 0
    for row in rows:
        if not isinstance(row, dict):
            bad("Give up to ten pump times.")
        only(row, ("start", "end"), ("start", "end"))
        a = number(row, "start", last, 9, whole=True)
        last = number(row, "end", a + 1, 10, whole=True)
        windows.append((a, last))
    return windows


def limits(body, farm, done, night, rate):
    from .api import bad, number, only
    only(body, ("crew_hours", "pump_hours", "target", "people", "hours_each", "diesel_l", "cloth_fields", "pump", "outage"))
    values = {**farm["resources"], "people": 1, **body}
    if "hours_each" in body:  # asked as people and hours each; the total always follows from them
        values["crew_hours"] = number(values, "people", 0, 24, whole=True) * number(body, "hours_each", 0, 10, whole=True)
    windows = pump_hours_given(body["pump"]) if "pump" in body else [(0, 10)]
    if "outage" in values:
        outage = values["outage"]
        only(outage, ("start", "end"), ("start", "end"))
        a = number(outage, "start", 0, 9, whole=True)
        b = number(outage, "end", a + 1, 10, whole=True)
        windows = [(lo, hi) for s, e in windows for lo, hi in ((s, min(e, a)), (max(s, b), e)) if lo < hi]
    if "pump" in body:
        values["pump_hours"] = sum(b - a for a, b in windows)
    totals = {k: number(values, k, 0, 24, whole=True) for k in ("crew_hours", "pump_hours")}
    left = {"crew_hours": totals["crew_hours"] - sum(t["crew_h"] for t in done),
            "pump_hours": totals["pump_hours"] - sum(t["pump_h"] for t in done)}
    if min(left.values()) < 0:
        bad("Allow for the hours already used.")
    available = {"people": number(values, "people", 0 if "hours_each" in body else 1, 24, whole=True)}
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
    available["pump"] = [{"from": at(a), "to": at(b)} for a, b in windows]
    off = values.get("outage")
    return values, left, available, goal, off and {"from": at(off["start"]), "to": at(off["end"])}


def compare(farm, capture, now, rules, settings, saved):
    fixture = fixture_for(farm, rules)
    rate = fixture["actions"]["irrigate"].rate_l_per_h
    price = fixture["fuel_price_inr_per_l"]
    done = [t for t in saved.get("tasks", []) if t.get("done_at")]
    jobs = {t["field_id"] for t in done}
    values, left, available, goal, off = limits(settings, farm, done, night_key(now), rate)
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
        chosen = TriagePlan(tuple(choices), (), sum(o.benefit_inr for o in choices), 0)
        why = explain_skipped(fields, p["options"], p["reasons"], p["resources"], p["feasible"], chosen,
                              {k: r["run"] for k, r in rows.items()}, ((off["from"], off["to"]),) if off else ())
        return {"tasks": tasks, "skipped": [named(s, names) for s in why], "crew_h": sum(t["crew_h"] for t in tasks), "pump_h": pump,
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
    models = len(capture["models"])
    result = {"plans": plans, "limits": values, "target": goal + len(done),
              "pump": available["pump"], "outage": off, "evidence": [
                  evidence(r, rules[r["crop"], r["stage"]], models, names[r["field_id"]]) for r in normal["rows"]],
              "farm_revision": farm["revision"], "forecast": capture["fetched_at"],
              "revision": saved.get("revision", 0), "source": capture["source"],
              "night": night_key(now), "simulated": capture["source"] != "Open-Meteo"}
    result["preview"] = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result


def slim(task):
    """One job as the plan history keeps it: when, what, and the figures the report adds up."""
    return {k: task.get(k) for k in ("field_id", "name", "action", "by", "start", "stop", "crew_h", "pump_h", "cost_inr")}


def last_night(api, farm, night, records):
    """The night that just ended, so the morning check also opens for a farmer who saved no plan."""
    before = (datetime.fromisoformat(night) - timedelta(days=1)).date().isoformat()
    row = api.store.get("LIVE#NIGHT#" + before, farm["farm_id"]) or {}
    alert, result = row.get("alert"), row.get("result") or {}
    for record in records:
        if record["night"] == before and alert and not record.get("alert"):
            record["alert"] = alert
    if not alert or result.get("status") != "ok" or any(r["night"] == before for r in records):
        return records
    stub = {"key": farm["farm_id"] + "#" + before + ("#practice" if result["simulated"] else "#live"), "revision": 0,
            "farm_id": farm["farm_id"], "night": before, "strategy": None, "tasks": [], "skipped": [],
            "crew_h": 0, "pump_h": 0, "fuel_l": 0, "fuel_inr": 0, "cost_inr": 0, "benefit_inr": 0,
            "fields": [{k: f.get(k) for k in ("field_id", "name", "crop", "position", "threshold_c", "models_met",
                                              "threshold_is_placeholder", "model_count", "exposure", "source")}
                       for f in result["fields"]],
            "forecast": result["forecast_fetched_at"], "source": result["forecast_source"],
            "simulated": result["simulated"], "limits": {}, "farm_revision": farm["revision"], "alert": alert}
    return [stub, *records]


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
        records = sorted((api.public(r) for r in rows), key=lambda r: r["night"], reverse=True)[:14]
        return 200, {"records": last_night(api, farm, night, records)}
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
        at = api.stamp()
        entry = {"plan_id": f"P{rev + 1}", "at": at, "forecast": result["forecast"], "strategy": strategy,
                 "benefit_inr": plan["benefit_inr"], "outage": result["outage"], "tasks": [slim(t) for t in plan["tasks"]]}
        past = [*saved.get("history", []), entry]
        record = {**plan, "strategy": strategy, "key": key, "farm_id": farm["farm_id"],
                  "saved_at": at, "fields": result["evidence"], "pump": result["pump"], "outage": result["outage"],
                  "greedy_inr": result["plans"]["greedy"]["benefit_inr"],
                  "history": past if len(past) <= HISTORY else [past[0], *past[1 - HISTORY:]],
                  **{k: result[k] for k in ("night", "forecast", "source", "simulated", "limits", "farm_revision")}}
    elif op in ("complete", "observe"):
        only(body, ("key", "revision", "field_id", "field_ids", "observations"), ("key", "revision"))
        key = text(body, "key")
        if not key.startswith(prefix):
            forbid()
        rev = number(body, "revision", 0, 1000000, whole=True)
        if op == "observe" and rev == 0:  # no plan was saved that night
            record = next((r for r in last_night(api, farm, night, [
                api.public(r) for r in api.store.query("LIVE#" + kind, prefix)]) if r["key"] == key and not r["revision"]), None)
            if not record:
                raise LiveProblem(409, "STATE_CHANGED", "Someone changed this record. Reload and try again.")
        else:
            record = api.one(kind, key)
        if op == "complete":
            ids = body.get("field_ids", [body.get("field_id")])
            open_tasks = {t["field_id"]: t for t in record["tasks"] if not t.get("done_at")}
            if not isinstance(ids, list) or not 1 <= len(ids) <= 10 or any(
                    not isinstance(i, str) or i not in open_tasks for i in ids):
                bad("Choose unfinished tasks.")
            for i in ids:
                open_tasks[i]["done_at"] = api.stamp()
        else:
            # Practice weather may skip ahead to the morning. A real night never can.
            if not record["simulated"] and now < datetime.fromisoformat(record["night"] + "T06:00:00+05:30") + timedelta(days=1):
                bad("Morning observations open at 6 AM IST.")
            obs = body.get("observations")
            if not isinstance(obs, dict) or set(obs) != {f["field_id"] for f in record["fields"]} or any(
                    v not in ("clear", "changes", "unsure", "unseen") for v in obs.values()):
                bad("Choose an observation for each field.")
            told = api.store.get("LIVE#NIGHT#" + record["night"], farm["farm_id"]) or {}
            record.update(observations=obs, observed_at=api.stamp(), alert=told.get("alert") or record.get("alert"))
    else:
        bad("Unknown work request.")
    saved = api.save(kind, key, record, rev)
    api.audit(user, "work." + op, farm["farm_id"], {"night": saved["night"]})
    return 200, {"record": api.public(saved)}
