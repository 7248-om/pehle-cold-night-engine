"""Versioned farmer inputs and actions for the synthetic night."""
from datetime import timedelta
from .hindi import task_hi
from .fields import integer, load_field_fixture
from .field_plan import build_field_plan
from .timing import timestamp


def resources(body, night):
    required = {"revision", "people", "hours_each", "pump", "cloth_fields", "diesel_l"}
    if set(body) != required:
        raise ValueError("Supply people, hours, pump windows, cloth and diesel.")
    people, hours = body["people"], body["hours_each"]
    integer(people, 0, 24)
    integer(hours, 0, 10)
    integer(people * hours, 0, 24)
    for key, maximum in (("cloth_fields", 3), ("diesel_l", 1000)):
        if body[key] is not None:
            integer(body[key], 0, maximum)
    if not isinstance(body["pump"], list) or len(body["pump"]) > 10:
        raise ValueError("Supply up to ten pump windows.")
    start = timestamp(night + "T21:00:00+05:30")
    stop = start + timedelta(hours=10)
    windows = []
    total = 0
    last = start
    for item in body["pump"]:
        if not isinstance(item, dict) or set(item) != {"from", "to"} or not all(
                isinstance(v, str) for v in item.values()):
            raise ValueError("Invalid pump window.")
        a, b = timestamp(item["from"]), timestamp(item["to"])
        if not last <= a < b <= stop or any(t.second or t.microsecond for t in (a, b)):
            raise ValueError("Use ordered, non-overlapping pump windows between 21:00 and 07:00.")
        if windows and a == last:
            windows[-1]["to"] = b.isoformat()
        else:
            windows.append({"from": a.isoformat(), "to": b.isoformat()})
        total += int((b-a).total_seconds() // 60)
        last = b
    return dict(people=people, hours_each=hours, pump=windows, cloth_fields=body["cloth_fields"],
                diesel_l=body["diesel_l"], crew_minutes=60*people*hours, pump_minutes=total)


def cut(windows, a, b):
    """Pump windows with [a, b) removed."""
    out = []
    for w in windows:
        start, stop = timestamp(w["from"]), timestamp(w["to"])
        for lo, hi in ((start, min(stop, a)), (max(start, b), stop)):
            if lo < hi:
                out.append({"from": lo.isoformat(), "to": hi.isoformat()})
    return out


def outage(body, row, previous, at, capture):
    """The pump stops for a while. Keep completed work and replan the rest without that time."""
    if "tasks" not in previous or set(body) != {"revision", "from", "to"} or not all(
            isinstance(body[k], str) for k in ("from", "to")):
        raise ValueError("Make a plan, then report when the pump is unavailable.")
    a, b = timestamp(body["from"]), timestamp(body["to"])
    night_end = timestamp(row["night"] + "T21:00:00+05:30") + timedelta(hours=10)
    if not timestamp(at) <= a < b <= night_end or any(t.second or t.microsecond for t in (a, b)):
        raise ValueError("Report a pump outage from now until 07:00 at the latest.")
    limits = previous["resources"]
    pump = cut(limits["pump"], a, b)
    lost = limits["pump_minutes"] - sum(
        int((timestamp(w["to"]) - timestamp(w["from"])).total_seconds() // 60) for w in pump)
    reduced = dict(limits, pump=pump, pump_minutes=limits["pump_minutes"] - lost)
    staged = dict(row, work=[*row.get("work", []), dict(previous, resources=reduced)])
    result = change("plan", {"revision": body["revision"], "conservative": previous.get("conservative", False)},
                    staged, at, capture)
    return dict(result, outage={"from": a.isoformat(), "to": b.isoformat(), "pump_minutes_lost": lost})


def change(action, body, row, at, capture):
    previous = row.get("work", [{}])[-1]
    if action == "observations":
        if timestamp(at).hour != 8 or set(body) != {"revision", "observations"}:
            raise ValueError("Use the morning review.")
        values = body["observations"]
        fields = {field.field_id for field in load_field_fixture()["fields"]}
        if (not isinstance(values, dict) or set(values) != fields or
                any(v not in ("unseen", "clear", "changes", "unsure") for v in values.values())):
            raise ValueError("Choose an observation for every field.")
        return dict(previous, observations=values, observed_at=at)
    if action == "done":
        if "tasks" not in previous or set(body) != {"revision", "field_id"}:
            raise ValueError("Choose a scheduled field.")
        task = next((t for t in previous["tasks"] if t["field_id"] == body["field_id"]), None)
        if not task or body["field_id"] in previous["completed"]:
            raise ValueError("Choose an unfinished field.")
        if task["stop"] and timestamp(at) < timestamp(task["stop"]):
            raise ValueError("The pump run has not finished.")
        completed = {**previous["completed"], body["field_id"]: at}
        state = "action_done" if len(completed) == len(previous["tasks"]) else "schedule_generated"
        return dict(previous, completed=completed, state=state)
    if timestamp(at).hour == 8:
        raise ValueError("Planning has ended for this night.")
    if action == "outage":
        return outage(body, row, previous, at, capture)
    if previous.get("completed") and action == "resources":
        raise ValueError("Keep the schedule after work has been recorded.")
    if action == "resources":
        return dict(state="resources_entered", resources=resources(body, row["night"]))
    if action != "plan" or "resources" not in previous or set(body) != {"revision", "conservative"}:
        raise ValueError("Save resources before making a plan.")
    if type(body["conservative"]) is not bool:
        raise ValueError("Choose a margin.")
    limits = previous["resources"]
    completed = previous.get("completed", {})
    fixed = [task for task in previous.get("tasks", []) if task["field_id"] in completed]
    fixture = load_field_fixture()
    fixture["fields"] = [f for f in fixture["fields"] if f.field_id not in completed]
    remaining = dict(limits)
    for task in fixed:
        remaining["crew_minutes"] -= task["crew_minutes"]
        remaining["pump_minutes"] -= task["pump_minutes"]
        if remaining["cloth_fields"] is not None and task["action"] == "cover":
            remaining["cloth_fields"] -= 1
        if remaining["diesel_l"] is not None:
            remaining["diesel_l"] -= task["pump_minutes"] // 60 * fixture["actions"]["irrigate"].rate_l_per_h
    data = build_field_plan(fixture, [capture], at, body["conservative"],
                            {"crew_hours": remaining["crew_minutes"] // 60,
                             "pump_hours": remaining["pump_minutes"] // 60}, remaining)
    plan = data["plan"]
    fields = {f["field_id"]: f for f in data["fields"]}
    tasks = list(fixed)
    carried = sum(task["benefit"] for task in fixed)
    for option in plan["chosen"]:
        field = fields[option["field_id"]]
        run = field["run"] if option["action"] == "irrigate" else None
        by = run["start"] if run else field["cover_by"]
        stop = run["stop"] if run else None
        tasks.append(dict(text_hi=task_hi(field["crop"], by, stop), benefit=option["benefit_inr"], field_id=field["field_id"], crop=field["crop"], action=option["action"],
                          by=by, stop=stop,
                          crew_minutes=option["crew_h"] * 60, pump_minutes=option["pump_h"] * 60))
    return dict(state="action_done" if fixed and len(tasks) == len(fixed) else "schedule_generated", resources=limits, conservative=body["conservative"],
                plan_id=f"P{row['revision']+1}", forecast_fetched_at=data["forecast_fetched_at"],
                tasks=sorted(tasks, key=lambda t: t["by"]), skipped=plan["skipped"],
                benefit=carried + plan["total_benefit_inr"], greedy=carried + plan["greedy"]["total_benefit_inr"],
                completed=completed)
